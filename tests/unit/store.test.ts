import { beforeEach, describe, expect, it } from "vitest";
import { defaultMeta, useStudio } from "../../src/store/studio";
import { glyphKey } from "../../src/lib/unicode";

const st = () => useStudio.getState();

function reset(packs: string[] = ["latin"]): void {
  st().createProject({ meta: defaultMeta(), packs });
}

describe("in-memory project store", () => {
  beforeEach(() => reset());

  it("creates a project with metadata, packs, empty glyphs and no history", () => {
    const s = st();
    expect(s.project?.meta.familyName).toBe("My Hand");
    expect(s.project?.packs).toEqual(["latin"]);
    expect(s.project?.metrics.unitsPerEm).toBe(1000);
    expect(s.glyphs).toEqual({});
    expect(s.history).toEqual([]);
    expect(s.activeSetId).toBe("latin-basic");
    expect(s.tab).toBe("glyphs");
  });

  it("normalises metadata and ignores an empty pack selection by falling back to recommended packs", () => {
    st().createProject({ meta: { ...defaultMeta(), familyName: "  ", styleName: "", version: "" }, packs: [] });
    expect(st().project?.meta.familyName).toBe("My Hand");
    expect(st().project?.meta.styleName).toBe("Regular");
    expect(st().project?.meta.version).toBe("1.000");
    expect(st().project?.packs).toContain("arabic");
  });

  it("adds strokes into a new glyph and keeps subsequent strokes in one record", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    let g = st().glyphs["0061"];
    expect(g.source).toBe("hand");
    expect(g.status).toBe("drawn");
    expect(g.advanceWidth).toBe(600);
    expect(g.strokes).toHaveLength(1);
    expect(st().history).toHaveLength(1);
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s2", points: [{ x: 80, y: 100 }, { x: 260, y: 500 }] });
    g = st().glyphs["0061"];
    expect(g.strokes).toHaveLength(2);
    expect(st().history).toHaveLength(2);
    expect(st().history[1].label).toBe("Add stroke");
  });

  it("moves a drawn glyph with the mouse delta, recalculating advance and preserving the right sidebearing", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    const before = st().glyphs["0061"];
    st().moveGlyphs(["0061"], 50, 20);
    const moved = st().glyphs["0061"];
    expect(moved.strokes[0].points[0]).toEqual({ x: 100, y: 20 });
    expect(moved.strokes[0].points[2]).toEqual({ x: 350, y: 120 });
    // old RSB = 600 - 300 = 300; new xMax = 350 → advance 650
    expect(moved.advanceWidth).toBe(650);
    expect(before.advanceWidth).toBe(600); // snapshot is immutable
    expect(st().history[st().history.length - 1].label).toBe("Move glyph");
  });

  it("ignores sub-unit moves and unknown glyph keys", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    const historyBefore = st().history.length;
    st().moveGlyphs(["0061"], 0.004, 0);
    st().moveGlyphs(["ffff"], 40, 40);
    expect(st().history).toHaveLength(historyBefore);
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 50, y: 0 });
  });

  it("keeps zero advance for combining marks when they are moved", () => {
    st().addStroke("064E", { codePoint: 0x064e, form: "base", advanceWidth: 0 }, { id: "m1", points: [{ x: 150, y: 620 }, { x: 250, y: 700 }, { x: 350, y: 620 }] });
    st().moveGlyphs(["064E"], 30, -10);
    expect(st().glyphs["064E"].advanceWidth).toBe(0);
    expect(st().glyphs["064E"].strokes[0].points[0]).toEqual({ x: 180, y: 610 });
  });

  it("moves several glyphs together as one undo step", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "a1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    st().addStroke("0062", { codePoint: 0x62, form: "base", advanceWidth: 600 }, { id: "b1", points: [{ x: 60, y: 0 }, { x: 210, y: 420 }, { x: 320, y: 90 }] });
    const historyBefore = st().history.length;
    st().moveGlyphs(["0061", "0062", "0061"], 25, -15, "Arrange 2 glyphs");
    expect(st().history).toHaveLength(historyBefore + 1);
    expect(st().history[st().history.length - 1].label).toBe("Arrange 2 glyphs");
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 75, y: -15 });
    expect(st().glyphs["0062"].strokes[0].points[0]).toEqual({ x: 85, y: -15 });
    expect(st().glyphs["0061"].advanceWidth).toBe(625);
    expect(st().glyphs["0062"].advanceWidth).toBe(625);
  });

  it("undoes and redoes moves and every other edit in order", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    st().moveGlyphs(["0061"], 50, 20);
    st().setStatus("0061", "complete");
    expect(st().glyphs["0061"].status).toBe("complete");
    st().undo();
    expect(st().glyphs["0061"].status).toBe("drawn");
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 100, y: 20 });
    st().undo();
    expect(st().glyphs["0061"].advanceWidth).toBe(600);
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 50, y: 0 });
    st().redo();
    expect(st().glyphs["0061"].advanceWidth).toBe(650);
    expect(st().redoStack).toHaveLength(1);
    st().undo();
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s2", points: [{ x: 80, y: 100 }, { x: 260, y: 500 }] });
    expect(st().redoStack).toEqual([]);
    st().undo();
    st().undo();
    st().undo();
    expect(st().glyphs["0061"]).toBeUndefined();
    st().undo();
    expect(st().glyphs["0061"]).toBeUndefined();
    expect(st().history).toEqual([]);
    st().redo();
    expect(st().glyphs["0061"]).toBeDefined();
  });

  it("flips, rotates and scales glyphs; horizontal transforms update the advance", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 70, y: 40 }, { x: 300, y: 700 }, { x: 530, y: 40 }] });
    st().transformGlyphs(["0061"], { sx: -1, sy: 1 });
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 530, y: 40 });
    expect(st().glyphs["0061"].advanceWidth).toBe(600); // mirrored bbox keeps xMax
    st().transformGlyphs(["0061"], { sx: 1.05, sy: 1 });
    // pivot x = 300, xMax 530 → 541.5, old RSB 70 → round(611.5) = 612
    expect(st().glyphs["0061"].advanceWidth).toBe(612);
    st().transformGlyphs(["0061"], { rotate: 5 });
    expect(st().history[st().history.length - 1].label).toBe("Transform glyph");
    st().undo(); // rotation
    st().undo(); // scale
    expect(st().glyphs["0061"].advanceWidth).toBe(600);
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 530, y: 40 });
    st().undo(); // flip
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 70, y: 40 });
  });

  it("does not mark a missing glyph complete and validates advance values", () => {
    st().setStatus("0061", "complete");
    st().setAdvance("0061", 500);
    expect(st().glyphs["0061"]).toBeUndefined();
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }, { x: 300, y: 100 }] });
    st().setAdvance("0061", -20);
    expect(st().glyphs["0061"].advanceWidth).toBe(0);
    st().setAdvance("0061", 99999);
    expect(st().glyphs["0061"].advanceWidth).toBe(65535);
    st().setAdvance("0061", 612.6);
    expect(st().glyphs["0061"].advanceWidth).toBe(613);
    st().setAdvance("0061", Number.NaN);
    expect(st().glyphs["0061"].advanceWidth).toBe(613);
  });

  it("erases single strokes, removes the glyph when the last stroke goes, and restores via undo", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }] });
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s2", points: [{ x: 80, y: 100 }, { x: 260, y: 500 }] });
    st().removeStrokes("0061", ["s1"]);
    expect(st().glyphs["0061"].strokes.map((s) => s.id)).toEqual(["s2"]);
    st().removeStrokes("0061", ["s2"]);
    expect(st().glyphs["0061"]).toBeUndefined();
    st().undo();
    expect(st().glyphs["0061"].strokes).toHaveLength(1);
  });

  it("records contour edits, deletes glyphs and supports status cycles", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }] });
    st().setStrokes("0061", [{ id: "s1", points: [{ x: 10, y: 10 }, { x: 20, y: 20 }, { x: 30, y: 10 }] }], "Move contour");
    expect(st().glyphs["0061"].strokes[0].points[0]).toEqual({ x: 10, y: 10 });
    st().setStatus("0061", "review");
    st().setStatus(["0061"], "complete");
    expect(st().glyphs["0061"].status).toBe("complete");
    st().deleteGlyph("0061");
    expect(st().glyphs["0061"]).toBeUndefined();
    st().undo();
    expect(st().glyphs["0061"].status).toBe("complete");
  });

  it("adds custom Unicode characters once and rejects invalid or engine-owned codepoints", () => {
    expect(st().addCustomChar(0x4f60).ok).toBe(true);
    expect(st().addCustomChar(0x4f60).ok).toBe(true);
    expect(st().project?.customChars).toEqual([0x4f60]);
    expect(st().addCustomChar(0x0020).ok).toBe(false);
    expect(st().addCustomChar(0x000a).ok).toBe(false);
    expect(st().addCustomChar(0xd800).ok).toBe(false);
    expect(st().addCustomChar(0x110000).ok).toBe(false);
    expect(st().addCustomChar(0x0628).ok).toBe(true); // already in the enabled Arabic pack
    reset(["latin"]);
    expect(st().addCustomChar(0x0628).ok).toBe(true);
    expect(st().project?.customChars).toEqual([0x0628]);
  });

  it("loads a project file and clears the editing history", () => {
    st().addStroke("0061", { codePoint: 0x61, form: "base", advanceWidth: 600 }, { id: "s1", points: [{ x: 50, y: 0 }, { x: 200, y: 400 }] });
    const project = { ...st().project! };
    const glyphs = st().glyphs;
    st().createProject({ meta: defaultMeta(), packs: ["latin"] });
    expect(st().glyphs).toEqual({});
    st().loadProject(project, glyphs);
    expect(Object.keys(st().glyphs)).toEqual(["0061"]);
    expect(st().history).toEqual([]);
    expect(st().glyphs["0061"].key).toBe(glyphKey(0x61));
  });

  it("keeps locale, tab and multi-selection UI state independent of glyph data", () => {
    st().setLocale("fa");
    st().setTab("validate");
    st().toggleMulti("0061");
    st().toggleMulti("0062");
    st().toggleMulti("0061");
    expect(st().locale).toBe("fa");
    expect(st().multiSelect).toEqual(["0062"]);
    st().setOption("autoKerning", false);
    expect(st().project?.options.autoKerning).toBe(false);
    st().closeProject();
    expect(st().project).toBeNull();
    expect(st().locale).toBe("fa");
    reset();
    expect(st().project?.options.autoKerning).toBe(true);
  });
});
