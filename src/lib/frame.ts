import { getPack, getSet, isDrawableCodePoint, isSpaceCodePoint, defaultAdvance, type CharSet } from "../data/sets";
import type { FormSlot, FrameGlyph, GlyphData, Project } from "../types";
import { cmapForm, glyphKey, hex, isMc, isMn, markClassOf } from "./unicode";
import { ensureClockwise, signedArea, strokesToPolygons } from "./strokes";
import type { Poly } from "../types";

export interface InitialFrame {
  glyphs: FrameGlyph[];
  gidByKey: Map<string, number>;
  keyByGid: Map<number, string>;
  cmapTargets: Map<number, number>;
  capturedCodePoints: Set<number>;
}

export function notdefContours(): Poly[] {
  const outer: Poly = [
    [60, 0],
    [60, 720],
    [540, 720],
    [540, 0],
  ];
  const inner: Poly = [
    [100, 40],
    [500, 40],
    [500, 680],
    [100, 680],
  ];
  return [ensureClockwise(outer), [...inner].reverse() as Poly];
}

const FORM_ORDER: Record<FormSlot, number> = { isol: 0, base: 1, init: 2, medi: 3, fina: 4 };

function compareKeys(a: string, b: string): number {
  const ga = a.split(".")[0];
  const gb = b.split(".")[0];
  if (ga !== gb) return parseInt(ga, 16) - parseInt(gb, 16);
  const fa = (a.split(".")[1] ?? "base") as FormSlot;
  const fb = (b.split(".")[1] ?? "base") as FormSlot;
  return (FORM_ORDER[fa] ?? 9) - (FORM_ORDER[fb] ?? 9) || a.localeCompare(b);
}

export function glyphBaseMetrics(codePoint: number): { mark: "none" | "above" | "below"; spacingMark: boolean } {
  if (isMc(codePoint)) return { mark: "none", spacingMark: true };
  if (isMn(codePoint)) return { mark: markClassOf(codePoint), spacingMark: false };
  return { mark: "none", spacingMark: false };
}

/** Spaces are provided by the font engine, not hand-drawn. */
export function spaceCodePoints(project: Project): number[] {
  const cps = new Set<number>([0x0020]);
  for (const pid of project.packs) {
    const pack = getPack(pid);
    if (!pack) continue;
    for (const sid of pack.setIds) {
      const set = getSet(sid);
      if (!set) continue;
      for (const cp of set.cps) if (isSpaceCodePoint(cp)) cps.add(cp);
    }
  }
  // Common Unicode spaces that users type even when they are not part of a set.
  for (let cp = 0x2000; cp <= 0x200a; cp += 1) cps.add(cp);
  cps.add(0x00a0);
  cps.add(0x202f);
  cps.add(0x205f);
  // Zero-width format characters that Persian and Arabic typing relies on. They
  // are mapped to real, zero-advance glyphs so ZWNJ/ZWJ are honoured in the font.
  cps.add(0x200b);
  cps.add(0x200c);
  cps.add(0x200d);
  if (project.packs.some((p) => p === "japanese" || p === "chinese")) cps.add(0x3000);
  return [...cps].sort((a, b) => a - b);
}

/**
 * Convert captured glyph records into an ordered glyph frame. Glyph 0 is .notdef,
 * then cmap-mapped user glyphs, contextual user glyphs and implicit spaces.
 * Synthetic ligatures are appended later by the layout builder.
 */
export function createInitialFrame(glyphs: Record<string, GlyphData>, project: Project): InitialFrame {
  // Only drawable, non-space characters with a consistent key become user glyphs.
  // Anything else (control or format characters) is provided by the font engine.
  const entries = Object.values(glyphs)
    .filter((g) => isDrawableCodePoint(g.codePoint) && !isSpaceCodePoint(g.codePoint) && glyphKey(g.codePoint, g.form) === g.key)
    .sort((a, b) => compareKeys(a.key, b.key));
  const byCp = new Map<number, GlyphData[]>();
  for (const g of entries) {
    const arr = byCp.get(g.codePoint) ?? [];
    arr.push(g);
    byCp.set(g.codePoint, arr);
  }

  const cmapTargetKey = new Map<number, string>();
  for (const [cp, arr] of byCp) {
    const preferred = arr.find((g) => g.key === glyphKey(cp, cmapForm(cp)));
    const fallback = arr.find((g) => g.form === "base");
    if (preferred) cmapTargetKey.set(cp, preferred.key);
    else if (fallback) cmapTargetKey.set(cp, fallback.key);
  }

  const frame: FrameGlyph[] = [
    {
      name: ".notdef",
      advanceWidth: 600,
      contours: notdefContours(),
      mark: "none",
      syntheticKind: "notdef",
    },
  ];
  const gidByKey = new Map<string, number>();
  const keyByGid = new Map<number, string>();
  const cmapTargets = new Map<number, number>();
  const usedUnicodes = new Set<number>();

  for (const g of entries) {
    const contours = strokesToPolygons(g.strokes, project.options.inkWidth, project.options.pressure);
    const info = glyphBaseMetrics(g.codePoint);
    const isTarget = cmapTargetKey.get(g.codePoint) === g.key;
    const frameGlyph: FrameGlyph = {
      name: g.form === "base" ? `uni${hex(g.codePoint)}` : `uni${hex(g.codePoint)}.${g.form}`,
      advanceWidth: Math.max(0, Math.round(g.advanceWidth)),
      contours,
      codePoint: g.codePoint,
      form: g.form,
      mark: info.mark,
      spacingMark: info.spacingMark,
    };
    if (isTarget && !usedUnicodes.has(g.codePoint)) {
      frameGlyph.unicode = g.codePoint;
      usedUnicodes.add(g.codePoint);
    }
    const gid = frame.length;
    frame.push(frameGlyph);
    gidByKey.set(g.key, gid);
    keyByGid.set(gid, g.key);
    if (frameGlyph.unicode !== undefined) cmapTargets.set(g.codePoint, gid);
  }

  // Implicit space glyphs. They are real, loadable glyphs with an advance and no ink.
  for (const cp of spaceCodePoints(project)) {
    if (usedUnicodes.has(cp)) continue;
    const adv = cp >= 0x200b && cp <= 0x200d ? 0 : defaultAdvance(cp, "base", project.packs);
    const gid = frame.length;
    frame.push({
      name: `space${hex(cp)}`,
      unicode: cp,
      advanceWidth: adv,
      contours: [],
      codePoint: cp,
      form: "base",
      mark: "none",
      syntheticKind: "space",
    });
    cmapTargets.set(cp, gid);
    usedUnicodes.add(cp);
    void gid;
  }

  return {
    glyphs: frame,
    gidByKey,
    keyByGid,
    cmapTargets,
    capturedCodePoints: new Set(byCp.keys()),
  };
}

export function contoursArea(polys: Poly[]): number {
  return polys.reduce((sum, p) => sum + Math.abs(signedArea(p)), 0);
}

export function hasInk(glyph: FrameGlyph | undefined): boolean {
  return Boolean(glyph && glyph.contours.length > 0 && contoursArea(glyph.contours) > 20);
}

export function slotsInPackForDisplay(packId: string): CharSet[] {
  const pack = getPack(packId);
  if (!pack) return [];
  return pack.setIds.map((id) => getSet(id)).filter((s): s is CharSet => Boolean(s));
}

