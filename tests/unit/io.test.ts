import { describe, expect, it } from "vitest";
import { buildProjectFile, parseProjectFile, PROJECT_FILE_APP } from "../../src/lib/projectIO";
import { addChars, baseProject, PERSIAN_CORE } from "../helpers/fixtures";
import type { GlyphData } from "../../src/types";

function sample() {
  const project = baseProject(["latin", "arabic", "devanagari"], {
    meta: { familyName: "Rumi Hand", styleName: "Book", version: "2.001", designer: "A Designer", license: "SIL OFL 1.1", description: "Round trip" },
    customChars: [0x4f60, 0x1f600],
  });
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, "Abcoffice", 520); // no space: whitespace is engine-provided, not drawable
  addChars(glyphs, PERSIAN_CORE, 460);
  addChars(glyphs, "नमस्ते", 520);
  glyphs["0041"].strokes[0].points[0].p = 0.42;
  glyphs["0041"].status = "review";
  glyphs["0062"].status = "drawn";
  glyphs["0063"].advanceWidth = 0;
  glyphs["4F60"] = { key: "4F60", codePoint: 0x4f60, form: "base", strokes: [{ id: "c1", points: [{ x: 10, y: 20 }, { x: 60, y: 80 }, { x: 90, y: 10 }] }], advanceWidth: 1000, status: "complete", source: "hand", updatedAt: 123 };
  return { project, glyphs };
}

describe("project JSON save / resume", () => {
  it("round-trips a full multi-script project with strokes, pressure and statuses", () => {
    const { project, glyphs } = sample();
    const text = buildProjectFile(project, glyphs);
    const parsed = parseProjectFile(text);
    expect(parsed.project).toEqual(project);
    expect(parsed.glyphs).toEqual(glyphs);
    expect(Object.keys(parsed.glyphs)).toHaveLength(Object.keys(glyphs).length);
    expect(parsed.glyphs["0041"].strokes[0].points[0].p).toBeCloseTo(0.42, 6);
  });

  it("writes self-describing metadata and stable formatting", () => {
    const { project, glyphs } = sample();
    const file = JSON.parse(buildProjectFile(project, glyphs));
    expect(file.app).toBe(PROJECT_FILE_APP);
    expect(file.schemaVersion).toBe(1);
    expect(typeof file.exportedAt).toBe("string");
    expect(Number.isNaN(Date.parse(file.exportedAt))).toBe(false);
    expect(file.project.meta.familyName).toBe("Rumi Hand");
    expect(buildProjectFile(project, glyphs)).toBe(buildProjectFile(project, glyphs));
  });

  it("handles an empty glyph set and large em sizes", () => {
    const project = baseProject(["latin"], { metrics: { unitsPerEm: 2048, ascender: 1800, descender: -500, xHeight: 1000, capHeight: 1400 } });
    const parsed = parseProjectFile(buildProjectFile(project, {}));
    expect(parsed.glyphs).toEqual({});
    expect(parsed.project.metrics.unitsPerEm).toBe(2048);
  });

  it("rejects malformed or hostile files with a clear error", () => {
    const { project, glyphs } = sample();
    const base = JSON.parse(buildProjectFile(project, glyphs));
    const clone = (): any => JSON.parse(JSON.stringify(base));
    const cases: Array<[string, () => any]> = [
      ["not json", () => null],
      ["wrong app", () => ({ ...clone(), app: "someone-else" })],
      ["future schema", () => ({ ...clone(), schemaVersion: 2 })],
      ["missing family", () => { const f = clone(); f.project.meta.familyName = "   "; return f; }],
      ["family not string", () => { const f = clone(); f.project.meta.familyName = 12; return f; }],
      ["tiny upem", () => { const f = clone(); f.project.metrics.unitsPerEm = 8; return f; }],
      ["nan metric", () => { const f = clone(); f.project.metrics.ascender = null; return f; }],
      ["positive descender", () => { const f = clone(); f.project.metrics.descender = 10; return f; }],
      ["unknown pack", () => { const f = clone(); f.project.packs = ["latin", "klingon"]; return f; }],
      ["empty packs", () => { const f = clone(); f.project.packs = []; return f; }],
      ["custom code false", () => { const f = clone(); f.project.customChars = [true]; return f; }],
      ["surrogate", () => { const f = clone(); f.project.customChars = [0xd800]; return f; }],
      ["bad glyph key", () => { const f = clone(); f.glyphs["0041"].key = "zzz"; return f; }],
      ["key mismatch", () => { const f = clone(); f.glyphs["0041"].key = "0042"; return f; }],
      ["space glyph", () => { const f = clone(); f.glyphs["0020"] = { key: "0020", codePoint: 32, form: "base", strokes: [{ id: "s", points: [{ x: 0, y: 0 }] }], advanceWidth: 300, status: "drawn", source: "hand", updatedAt: 0 }; return f; }],
      ["bad form", () => { const f = clone(); f.glyphs["0041"].form = "middle"; return f; }],
      ["negative advance", () => { const f = clone(); f.glyphs["0041"].advanceWidth = -5; return f; }],
      ["huge advance", () => { const f = clone(); f.glyphs["0041"].advanceWidth = 70000; return f; }],
      ["bad status", () => { const f = clone(); f.glyphs["0041"].status = "missing"; return f; }],
      ["bad source", () => { const f = clone(); f.glyphs["0041"].source = "guess"; return f; }],
      ["pressure out of range", () => { const f = clone(); f.glyphs["0041"].strokes[0].points[0].p = 1.4; return f; }],
      ["empty stroke", () => { const f = clone(); f.glyphs["0041"].strokes[0].points = []; return f; }],
      ["huge coordinates", () => { const f = clone(); f.glyphs["0041"].strokes[0].points[0].x = 500000; return f; }],
      ["glyphs array", () => { const f = clone(); f.glyphs = []; return f; }],
      ["proto glyph key", () => { const f = clone(); Object.defineProperty(f.glyphs, "__proto__", { value: { key: "__proto__", codePoint: 66, form: "base", strokes: [], advanceWidth: 1, status: "drawn", source: "hand", updatedAt: 0 }, enumerable: true, configurable: true, writable: true }); return f; }],
    ];
    for (const [name, make] of cases) {
      const mutated = make();
      const text = name === "not json" ? "{ nope" : JSON.stringify(mutated);
      expect(() => parseProjectFile(text), name).toThrow(/Invalid project file/);
    }
  });
});
