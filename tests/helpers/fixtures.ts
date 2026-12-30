import type { GlyphData, Project, Stroke } from "../../src/types";
import { glyphKey, requiredForms } from "../../src/lib/unicode";

export function baseProject(packs: string[], extra: Partial<Project> = {}): Project {
  return {
    meta: {
      familyName: "Test Hand",
      styleName: "Regular",
      version: "1.000",
      designer: "Tester",
      license: "MIT",
      description: "Fixture",
    },
    metrics: { unitsPerEm: 1000, ascender: 850, descender: -250, xHeight: 500, capHeight: 700 },
    packs,
    customChars: [],
    options: { autoLigatures: true, autoConjuncts: true, autoKerning: true, autoMarks: true, inkWidth: 46, pressure: false },
    ...extra,
  };
}

export function boxStrokes(advance: number, mark = false): Stroke[] {
  if (mark) {
    // A small caret mark that sits above or below the base depending on the mark class.
    return [
      {
        id: "m",
        points: [
          { x: 180, y: 60 },
          { x: 300, y: 150 },
          { x: 420, y: 60 },
          { x: 300, y: 110 },
          { x: 180, y: 60 },
        ],
      },
    ];
  }
  return [
    { id: "a", points: [{ x: 70, y: 40 }, { x: 70, y: 660 }, { x: Math.max(140, advance - 70), y: 660 }] },
    { id: "b", points: [{ x: 100, y: 250 }, { x: Math.max(150, advance - 100), y: 250 }, { x: 100, y: 250 }] },
  ];
}

export function makeGlyph(cp: number, form: GlyphData["form"], advance: number, mark = false): GlyphData {
  return {
    key: glyphKey(cp, form),
    codePoint: cp,
    form,
    strokes: boxStrokes(advance, mark),
    advanceWidth: advance,
    status: "complete",
    source: "hand",
    updatedAt: 0,
  };
}

/** Add a string of characters with every required form, using rectangular fixture strokes. */
export function addChars(glyphs: Record<string, GlyphData>, chars: string, advance = 520, options: { mark?: boolean; markAdvance?: number } = {}): void {
  for (const c of [...chars]) {
    const cp = c.codePointAt(0)!;
    if (options.mark) {
      for (const form of requiredForms(cp)) {
        glyphs[glyphKey(cp, form)] = makeGlyph(cp, form, options.markAdvance ?? 0, true);
      }
      continue;
    }
    for (const form of requiredForms(cp)) {
      const adv = form === "init" ? 280 : form === "medi" ? 320 : form === "fina" ? 420 : advance;
      glyphs[glyphKey(cp, form)] = makeGlyph(cp, form, adv);
    }
  }
}

export const PERSIAN_CORE = "سلامدنیاکتبخهرانمپچژگی";
export const DEVA_CORE = "नमस्तेरकमलवसह";
