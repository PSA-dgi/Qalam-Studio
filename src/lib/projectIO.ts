import { PACK_IDS, PACK_BY_ID } from "../data/sets";
import type { FormSlot, GlyphData, LayoutOptions, Metrics, Point, Project, ProjectMeta, Stroke } from "../types";
import { glyphKey, isArabicForm } from "./unicode";
import { isDrawableCodePoint, isSpaceCodePoint } from "../data/sets";

export const PROJECT_FILE_APP = "qalam-studio";
export const PROJECT_FILE_SCHEMA = 1;

export interface ProjectFile {
  app: string;
  schemaVersion: number;
  exportedAt: string;
  project: Project;
  glyphs: Record<string, GlyphData>;
}

export function buildProjectFile(project: Project, glyphs: Record<string, GlyphData>): string {
  const file: ProjectFile = {
    app: PROJECT_FILE_APP,
    schemaVersion: PROJECT_FILE_SCHEMA,
    exportedAt: new Date().toISOString(),
    project,
    glyphs,
  };
  return JSON.stringify(file, null, 1);
}

function fail(message: string): never {
  throw new Error(`Invalid project file: ${message}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown, field: string, fallback = ""): string {
  if (value === undefined) return fallback;
  if (typeof value !== "string") fail(`${field} must be a string.`);
  return value;
}

function num(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(`${field} must be a finite number.`);
  return value;
}

function bool(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") fail(`${field} must be a boolean.`);
  return value;
}

export function parseProjectFile(text: string): { project: Project; glyphs: Record<string, GlyphData> } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    fail("the file is not valid JSON.");
  }
  if (!isRecord(raw)) fail("root must be a JSON object.");
  if (raw.app !== PROJECT_FILE_APP) fail(`app must be “${PROJECT_FILE_APP}”.`);
  const schemaVersion = num(raw.schemaVersion, "schemaVersion");
  if (schemaVersion !== PROJECT_FILE_SCHEMA) fail(`unsupported schemaVersion ${schemaVersion} (this app reads version ${PROJECT_FILE_SCHEMA}).`);
  if (!isRecord(raw.project)) fail("project must be an object.");
  const p = raw.project;
  if (!isRecord(p.meta)) fail("project.meta must be an object.");
  const metaIn = p.meta;
  const meta: ProjectMeta = {
    familyName: str(metaIn.familyName, "familyName"),
    styleName: str(metaIn.styleName, "styleName", "Regular"),
    version: str(metaIn.version, "version", "1.000"),
    designer: str(metaIn.designer, "designer"),
    license: str(metaIn.license, "license"),
    description: str(metaIn.description, "description"),
  };
  if (!meta.familyName.trim()) fail("familyName is required.");
  if (meta.familyName.length > 120 || meta.styleName.length > 80 || meta.designer.length > 200 || meta.license.length > 500) fail("metadata field is too long.");

  if (!isRecord(p.metrics)) fail("project.metrics must be an object.");
  const metricsIn = p.metrics;
  const metrics: Metrics = {
    unitsPerEm: num(metricsIn.unitsPerEm, "unitsPerEm"),
    ascender: num(metricsIn.ascender, "ascender"),
    descender: num(metricsIn.descender, "descender"),
    xHeight: num(metricsIn.xHeight, "xHeight"),
    capHeight: num(metricsIn.capHeight, "capHeight"),
  };
  if (metrics.unitsPerEm < 16 || metrics.unitsPerEm > 16384) fail("unitsPerEm is out of range.");
  if (metrics.ascender <= 0 || metrics.descender >= 0) fail("ascender must be positive and descender negative.");

  if (!Array.isArray(p.packs)) fail("project.packs must be an array.");
  const packs: string[] = [];
  for (const item of p.packs) {
    if (typeof item !== "string" || !PACK_BY_ID.has(item)) fail(`unknown script pack “${String(item)}”.`);
    if (item !== "custom" && !packs.includes(item)) packs.push(item);
  }
  if (!packs.length) fail("project.packs must contain at least one script pack.");

  if (p.customChars !== undefined && !Array.isArray(p.customChars)) fail("project.customChars must be an array.");
  const customChars: number[] = [];
  for (const v of (p.customChars as unknown[] | undefined) ?? []) {
    const cp = num(v, "customChars[]");
    if (!Number.isInteger(cp) || cp < 1 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) fail(`invalid custom codepoint ${String(v)}.`);
    if (!customChars.includes(cp)) customChars.push(cp);
  }

  if (!isRecord(p.options)) fail("project.options must be an object.");
  const o = p.options;
  const options: LayoutOptions = {
    autoLigatures: bool(o.autoLigatures, "options.autoLigatures", true),
    autoConjuncts: bool(o.autoConjuncts, "options.autoConjuncts", true),
    autoKerning: bool(o.autoKerning, "options.autoKerning", true),
    autoMarks: bool(o.autoMarks, "options.autoMarks", true),
    inkWidth: o.inkWidth === undefined ? 46 : num(o.inkWidth, "options.inkWidth"),
    pressure: bool(o.pressure, "options.pressure", true),
  };
  if (options.inkWidth < 4 || options.inkWidth > 300) fail("options.inkWidth is out of range (4–300).");

  if (!isRecord(raw.glyphs)) fail("glyphs must be an object keyed by glyph key.");
  const glyphs: Record<string, GlyphData> = {};
  let glyphCount = 0;
  let pointBudget = 0;
  for (const [key, value] of Object.entries(raw.glyphs as Record<string, unknown>)) {
    glyphCount += 1;
    if (glyphCount > 60000) fail("the project contains more than 60,000 glyphs.");
    if (!isRecord(value)) fail(`glyph ${key} must be an object.`);
    const g = value;
    if (g.key !== key) fail(`glyph key mismatch for ${key}.`);
    if (!/^[0-9A-F]{4,6}(\.(isol|init|medi|fina))?$/i.test(key)) fail(`glyph key “${key}” is malformed.`);
    // Canonical key spelling: uppercase hexadecimal base, lowercase positional form.
    const [rawBase, rawForm] = key.split(".");
    const normalizedKey = rawBase.toUpperCase() + (rawForm ? `.${rawForm.toLowerCase()}` : "");
    const cp = num(g.codePoint, `${key}.codePoint`);
    if (!Number.isInteger(cp) || cp < 1 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) fail(`${key} has an invalid codepoint.`);
    if (!isDrawableCodePoint(cp) || isSpaceCodePoint(cp)) fail(`${key} is not a drawable character.`);
    if (typeof g.form !== "string") fail(`${key}.form must be a string.`);
    const form: FormSlot = g.form === "base" || isArabicForm(g.form) ? g.form : fail(`${key}.form is invalid.`);
    if (glyphKey(cp, form) !== normalizedKey) fail(`${key} does not match its codepoint/form.`);
    if (!Array.isArray(g.strokes)) fail(`${key}.strokes must be an array.`);
    if (g.strokes.length > 500) fail(`${key} has too many strokes.`);
    const strokes: Stroke[] = [];
    for (const sRaw of g.strokes) {
      if (!isRecord(sRaw) || !Array.isArray(sRaw.points)) fail(`${key} has a malformed stroke.`);
      const pts: Point[] = [];
      for (const ptRaw of sRaw.points) {
        if (!isRecord(ptRaw)) fail(`${key} has a malformed point.`);
        const x = num(ptRaw.x, `${key}.x`);
        const y = num(ptRaw.y, `${key}.y`);
        if (x < -100000 || x > 100000 || y < -100000 || y > 100000) fail(`${key} has coordinates outside the supported range.`);
        const point: Point = { x, y };
        if (ptRaw.p !== undefined) {
          const pressure = num(ptRaw.p, `${key}.p`);
          if (pressure < 0 || pressure > 1) fail(`${key} has a pressure outside 0..1.`);
          point.p = pressure;
        }
        pts.push(point);
        pointBudget += 1;
        if (pts.length > 8000 || pointBudget > 3000000) fail(`${key} exceeds the point limit.`);
      }
      if (!pts.length) fail(`${key} has an empty stroke.`);
      strokes.push({ id: typeof sRaw.id === "string" && sRaw.id ? sRaw.id : `s${strokes.length}`, points: pts });
    }
    if (g.advanceWidth === undefined) fail(`${key}.advanceWidth is required.`);
    const advanceWidth = num(g.advanceWidth, `${key}.advanceWidth`);
    if (advanceWidth < 0 || advanceWidth > 65535) fail(`${key}.advanceWidth is out of range.`);
    const status = g.status;
    if (status !== "drawn" && status !== "review" && status !== "complete") fail(`${key}.status is invalid.`);
    const source = g.source;
    if (source !== "hand" && source !== "imported" && source !== "synthetic") fail(`${key}.source is invalid.`);
    glyphs[normalizedKey] = {
      key: normalizedKey,
      codePoint: cp,
      form,
      strokes,
      advanceWidth,
      status,
      source: source === "synthetic" && strokes.length === 0 ? "imported" : source,
      updatedAt: typeof g.updatedAt === "number" && Number.isFinite(g.updatedAt) ? g.updatedAt : Date.now(),
    };
  }

  return {
    project: { meta, metrics, packs, customChars, options },
    glyphs,
  };
}

export function validatePacksForCreation(packs: string[]): string[] {
  return packs.filter((p) => PACK_IDS.includes(p) && p !== "custom");
}
