import * as opentypeModule from "opentype.js";
import type { GlyphData, Project } from "../types";
import { createInitialFrame } from "./frame";
import { buildLayout, type LayoutBuildResult } from "./layout";
import { buildTtf, buildTtfTables, postScriptName, sanitizeVersion } from "./ttf";
import { injectTables } from "./sfnt";
import { sfntToWoff } from "./woff";

export interface FontFormats {
  ttf?: boolean;
  otf?: boolean;
  woff?: boolean;
}

export interface FontBuildResult {
  layout: LayoutBuildResult;
  ttf: Uint8Array;
  otf?: Uint8Array;
  woff?: Uint8Array;
  tables: string[];
  glyphCount: number;
  cmapCount: number;
  cmapMapping: Map<number, number>;
  fileStem: string;
  fontFamily: string;
  styleName: string;
  version: string;
  buildTimeMs: number;
  formats: string[];
  errors: string[];
}

export function fileStemFor(project: Project): string {
  const clean = (s: string): string => s.trim().replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "");
  const family = clean(project.meta.familyName) || "QalamHand";
  const style = clean(project.meta.styleName) || "Regular";
  return `${family}-${style}`.replace(/\.-?/g, "-").replace(/--+/g, "-");
}

type OpenTypeModule = { Font: typeof opentypeModule.Font; Glyph: typeof opentypeModule.Glyph; Path: typeof opentypeModule.Path };
const opentypeNamespace = opentypeModule as unknown as OpenTypeModule & { default?: OpenTypeModule };
const OT: OpenTypeModule = opentypeNamespace.default ?? opentypeNamespace;

function buildOtf(layout: LayoutBuildResult, project: Project): Uint8Array {
  const glyphObjects = layout.glyphs.map((g) => {
    const path = new OT.Path();
    for (const poly of g.contours) {
      if (poly.length < 3) continue;
      path.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i += 1) path.lineTo(poly[i][0], poly[i][1]);
      const closeFn = path.close ?? path.closePath;
      if (closeFn) closeFn.call(path);
    }
    const options: { name: string; unicode?: number; advanceWidth: number; path: unknown } = {
      name: g.name,
      advanceWidth: g.advanceWidth,
      path,
    };
    if (g.unicode !== undefined) options.unicode = g.unicode;
    return new OT.Glyph(options);
  });

  const font = new OT.Font({
    familyName: project.meta.familyName,
    styleName: project.meta.styleName || "Regular",
    unitsPerEm: project.metrics.unitsPerEm,
    ascender: project.metrics.ascender,
    descender: project.metrics.descender,
    glyphs: glyphObjects,
  });

  const raw = new Uint8Array(font.toArrayBuffer());
  const normalized = font.glyphs;
  if (normalized && normalized.length !== layout.glyphs.length) {
    throw new Error(`OTF glyph order mismatch (expected ${layout.glyphs.length}, got ${normalized.length})`);
  }
  return injectTables(
    raw,
    new Map<string, Uint8Array | null>([
      ["GSUB", layout.gsub ?? null],
      ["GPOS", layout.gpos ?? null],
      ["GDEF", layout.gdef],
      ["kern", layout.kern ?? null],
    ]),
  );
}

/**
 * Compile the current project into real font binaries, entirely in the browser.
 * TTF is always produced as the primary format; OTF and WOFF are optional.
 */
export function buildFont(project: Project, glyphs: Record<string, GlyphData>, formats: FontFormats = { ttf: true }): FontBuildResult {
  const start = typeof performance !== "undefined" ? performance.now() : Date.now();
  const errors: string[] = [];
  const initial = createInitialFrame(glyphs, project);
  const layout = buildLayout(initial, project);
  const ttfBuild = buildTtf(layout, project);
  const tt = buildTtfTables(layout, project); // deterministic second pass for the table manifest
  void tt;
  const out: FontBuildResult = {
    layout,
    ttf: ttfBuild.bytes,
    tables: ttfBuild.tables,
    glyphCount: ttfBuild.glyphCount,
    cmapCount: ttfBuild.cmapCount,
    cmapMapping: ttfBuild.mapping,
    fileStem: fileStemFor(project),
    fontFamily: project.meta.familyName,
    styleName: project.meta.styleName,
    version: sanitizeVersion(project.meta.version),
    buildTimeMs: 0,
    formats: ["TTF"],
    errors,
  };

  if (formats.otf) {
    try {
      out.otf = buildOtf(layout, project);
      out.formats.push("OTF");
      out.tables = [...new Set([...out.tables, "CFF "])].sort();
    } catch (err) {
      errors.push(`OTF build failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (formats.woff) {
    try {
      out.woff = sfntToWoff(out.ttf);
      out.formats.push("WOFF");
    } catch (err) {
      errors.push(`WOFF build failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  out.buildTimeMs = Math.max(1, Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - start));
  return out;
}

export function buildCssSnippet(project: Project, result: FontBuildResult): string {
  const ps = postScriptName(project.meta.familyName, project.meta.styleName);
  const sources: string[] = [];
  if (result.woff) sources.push(`url("./${result.fileStem}.woff") format("woff")`);
  sources.push(`url("./${result.fileStem}.ttf") format("truetype")`);
  if (result.otf) sources.push(`url("./${result.fileStem}.otf") format("opentype")`);
  return `/* ${project.meta.familyName} — ${project.meta.styleName} — generated by Qalam Studio */
@font-face {
  font-family: "${project.meta.familyName}";
  src: ${sources.join(",\n       ")};
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}

.${ps.replace(/[^A-Za-z0-9]/g, "-").toLowerCase()} {
  font-family: "${project.meta.familyName}", sans-serif;
  font-feature-settings: "liga" 1, "kern" 1;
}
`;
}
