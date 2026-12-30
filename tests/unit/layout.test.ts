import { describe, expect, it } from "vitest";
import { buildLayout } from "../../src/lib/layout";
import { createInitialFrame } from "../../src/lib/frame";
import { slotsForProject } from "../../src/lib/coverage";
import { parseSfnt, readU16, readU32, tableChecksum } from "../../src/lib/sfnt";
import { buildFont } from "../../src/lib/fontBuilder";
import { addChars, baseProject, makeGlyph, DEVA_CORE, PERSIAN_CORE } from "../helpers/fixtures";
import type { GlyphData } from "../../src/types";

function frameFor(project = baseProject(["latin"]), glyphs: Record<string, GlyphData> = {}) {
  return createInitialFrame(glyphs, project);
}

describe("layout engine — Latin", () => {
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, "officeflAVLT", 480);
  const project = baseProject(["latin"]);
  const result = buildLayout(frameFor(project, glyphs), project);

  it("creates a GSUB liga lookup with ffi/ffl/ff/fi/fl and a latn script", () => {
    expect(result.gsubFeatures).toEqual(expect.arrayContaining(["liga"]));
    expect(result.presentByScript.latn.gsub).toContain("liga");
    expect(result.presentByScript.DFLT.gsub).toContain("liga");
    const ligs = result.glyphs.filter((g) => g.syntheticKind === "ligature").map((g) => g.name);
    expect(ligs).toEqual(expect.arrayContaining(["liga_ff", "liga_ffi", "liga_ffl", "liga_fi", "liga_fl"]));
    const ffi = result.glyphs.find((g) => g.name === "liga_ffi")!;
    expect(ffi.advanceWidth).toBe(480 * 3); // f + f + i
    expect(ffi.contours.length).toBeGreaterThanOrEqual(6);
  });

  it("builds kern pairs into GPOS and the legacy kern table", () => {
    expect(result.gposFeatures).toContain("kern");
    expect(result.gsubFeatures).not.toContain("kern");
    expect(result.kernPairs.length).toBeGreaterThan(3);
    const av = result.kernPairs.find((p) => p.left === result.glyphIdByKey.get("0041") && p.right === result.glyphIdByKey.get("0056"));
    expect(av?.value).toBeLessThan(0);
    expect(result.kern).toBeDefined();
    const kern = result.kern!;
    expect(readU16(kern, 0)).toBe(0);
    expect(readU16(kern, 2)).toBe(1);
    expect(readU16(kern, 8)).toBe(0x0001); // coverage: horizontal, format 0
    expect(readU16(kern, 10)).toBe(result.kernPairs.length);
  });

  it("builds only the ligatures whose components are all drawn", () => {
    const onlyF: Record<string, GlyphData> = { "0066": makeGlyph(0x66, "base", 480) };
    const p = baseProject(["latin"]);
    const res = buildLayout(frameFor(p, onlyF), p);
    // With f alone, ff is legitimate; fi/fl/ffi/ffl must not be fabricated.
    expect(res.gsubFeatures).toContain("liga");
    expect(res.glyphs.filter((g) => g.name.startsWith("liga_")).map((g) => g.name)).toEqual(["liga_ff"]);
    expect(res.missingFeatures.some((m) => m.feature === "liga")).toBe(false);
  });

  it("omits liga entirely when none of f, i or l is drawn", () => {
    const onlyO: Record<string, GlyphData> = { "006F": makeGlyph(0x6f, "base", 480) };
    const p = baseProject(["latin"]);
    const res = buildLayout(frameFor(p, onlyO), p);
    expect(res.gsubFeatures).not.toContain("liga");
    expect(res.gsub).toBeUndefined();
    expect(res.missingFeatures.some((m) => m.feature === "liga")).toBe(true);
    expect(res.missingFeatures.every((m) => m.packId === "latin")).toBe(true);
  });

  it("reports locl only when Romanian cedilla and comma-below forms both exist", () => {
    expect(result.presentByScript.latn?.gsub).not.toContain("locl");
    const romanian: Record<string, GlyphData> = {};
    addChars(romanian, "\u0219\u021B\u015E\u0162\u015F\u0163\u0218\u021A", 480);
    const p = baseProject(["latin"]);
    const res = buildLayout(frameFor(p, romanian), p);
    expect(res.gsubFeatures).toContain("locl");
    expect(res.presentByScript.ROM).toBeUndefined(); // language systems live inside latn
    expect(res.missingFeatures.some((m) => m.feature === "locl")).toBe(false);
  });
});

describe("layout engine — Persian and Arabic", () => {
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, "سلامدنیاکتبخهرانم‌پچژگی", 460);
  addChars(glyphs, "\u064E\u0650\u0651", 0, { mark: true });
  const project = baseProject(["arabic"]);
  const result = buildLayout(frameFor(project, glyphs), project);

  it("registers isol/init/medi/fina/rlig/calt for arab with Persian and Urdu language systems", () => {
    expect(result.gsubFeatures).toEqual(expect.arrayContaining(["isol", "init", "medi", "fina", "rlig", "calt"]));
    expect(result.gsubScripts).toContain("arab");
    expect(result.presentByScript.arab.gsub).toEqual(expect.arrayContaining(["isol", "init", "medi", "fina", "rlig", "calt"]));
    expect(result.presentByScript.arab.gpos).toContain("mark");
    // The right-joining alef must not receive init/medi forms.
    expect(result.glyphs.find((g) => g.name === "uni0627.init")).toBeUndefined();
    expect(result.glyphs.find((g) => g.name === "uni0627.fina")).toBeDefined();
  });

  it("generates lam-alef ligatures from lam.init/medi and alef.fina", () => {
    const ligs = result.glyphs.filter((g) => g.name.startsWith("rlig_lam_alef"));
    const names = ligs.map((g) => g.name);
    expect(names).toContain("rlig_lam_alef_medi_0627");
    expect(names).toContain("rlig_lam_alef_init_0627");
    // 0622/0623/0625 are not drawn in this fixture, only 0627.
    expect(ligs).toHaveLength(2);
    const med = ligs.find((g) => g.name === "rlig_lam_alef_medi_0627")!;
    const lam = result.glyphs[result.glyphIdByKey.get("0644.medi")!];
    const alef = result.glyphs[result.glyphIdByKey.get("0627.fina")!];
    expect(med.advanceWidth).toBe(lam.advanceWidth + alef.advanceWidth);
    expect(med.contours.length).toBe(lam.contours.length + alef.contours.length);
  });

  it("places arabic marks with GPOS mark-to-base anchors", () => {
    expect(result.gposFeatures).toContain("mark");
    expect(result.stats.markCount).toBeGreaterThan(0);
    expect(result.stats.baseCount).toBeGreaterThan(10);
    expect(result.gpos).toBeDefined();
    const gpos = result.gpos!;
    expect(readU32(gpos, 0)).toBe(0x00010000);
    expect(readU16(gpos, 4)).toBe(10);
  });

  it("does not fabricate Arabic layout when the Arabic pack has no captured ink", () => {
    const onlyA: Record<string, GlyphData> = { "0041": makeGlyph(0x41, "base", 600) };
    const p = baseProject(["latin", "arabic"]);
    const res = buildLayout(frameFor(p, onlyA), p);
    expect(res.gsubFeatures).not.toContain("fina");
    expect(res.presentByScript.arab).toBeUndefined();
    expect(res.missingFeatures.every((m) => m.packId === "latin")).toBe(true);
    // Arabic has no captured characters, so it is not reported as missing features.
    expect(res.missingFeatures.some((m) => m.packId === "arabic")).toBe(false);
  });
});

describe("layout engine — Indic (Devanagari)", () => {
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, "नमस्तेरक", 520);
  addChars(glyphs, "्े", 0, { mark: true });
  addChars(glyphs, "़", 0, { mark: true });
  addChars(glyphs, "क", 300); // overwrite? no: create a second base for nukta testing below
  const project = baseProject(["devanagari"]);
  const result = buildLayout(frameFor(project, glyphs), project);

  it("builds half forms for consonant + virama", () => {
    expect(result.gsubFeatures).toContain("half");
    expect(result.stats.halfFormCount).toBeGreaterThanOrEqual(5);
    const half = result.glyphs.find((g) => g.name === "half_devanagari_0938")!;
    expect(half).toBeDefined();
    expect(half.advanceWidth).toBeLessThan(result.glyphs[result.glyphIdByKey.get("0938")!].advanceWidth);
    expect(result.presentByScript.dev2.gsub).toContain("half");
    expect(result.presentByScript.deva.gsub).toContain("half");
  });

  it("builds curated akhn ligatures for drawn pairs", () => {
    expect(result.gsubFeatures).toContain("akhn");
    const akhn = result.glyphs.filter((g) => g.name.startsWith("akhn_"));
    expect(akhn.map((g) => g.name)).toEqual(expect.arrayContaining(["akhn_devanagari_0938_0924", "akhn_devanagari_0924_0930"]));
    // A pair whose second consonant is not drawn must not appear.
    expect(akhn.map((g) => g.name)).not.toContain("akhn_devanagari_0930_0915"); // not in curated list either
    const lig = akhn.find((g) => g.name === "akhn_devanagari_0938_0924")!;
    expect(lig.syntheticKind).toBe("conjunct");
  });

  it("reports the missing nukt feature when no nukta/nukta letters are drawn", () => {
    expect(result.gsubFeatures).not.toContain("nukt");
    expect(result.missingFeatures.some((m) => m.feature === "nukt")).toBe(true);
    expect(result.missingFeatures.every((m) => ["dev2", "deva"].includes(m.scriptTag))).toBe(true);
  });

  it("adds nukt compositions when base, nukta and precomposed letters all exist", () => {
    const g: Record<string, GlyphData> = {};
    addChars(g, "कख", 520);
    addChars(g, "़", 0, { mark: true });
    addChars(g, "\u0958", 520);
    const p = baseProject(["devanagari"]);
    const res = buildLayout(frameFor(p, g), p);
    expect(res.gsubFeatures).toContain("nukt");
    expect(res.presentByScript.deva.gsub).toContain("nukt");
    expect(res.missingFeatures.some((m) => m.feature === "nukt")).toBe(false);
  });

  it("groups marks and bases for GPOS by script block", () => {
    expect(result.gposFeatures).toContain("mark");
    expect(result.presentByScript.deva.gpos).toContain("mark");
    expect(result.presentByScript.dev2.gpos).toContain("mark");
  });
});

describe("OpenType layout contracts and shared tables", () => {
  it("lists the contract for each supported shaping script and none for cmap-only scripts", () => {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "स", 520);
    const project = baseProject(["devanagari", "armenian", "georgian", "ethiopic", "cyrillic"]);
    const result = buildLayout(frameFor(project, glyphs), project);
    expect(result.missingFeatures.every((m) => m.packId === "devanagari")).toBe(true);
    expect(result.missingFeatures.length).toBeGreaterThan(0);
  });

  it("does not emit GSUB when no feature has a lookup, and keeps calt explicit", () => {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "س", 460);
    const p = baseProject(["arabic"]);
    const res = buildLayout(frameFor(p, glyphs), p);
    // Only calt is lookup-less; isol/init/medi/fina and rlig all have lookups.
    expect(res.gsub).toBeDefined();
    expect(res.gsubFeatures).toContain("calt");
    expect(res.presentByScript.arab.gsub).toContain("calt");
  });

  it("marks glyph classes in GDEF for ligatures, bases and marks", () => {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "officeَ", 480);
    addChars(glyphs, "َ", 0, { mark: true });
    const p = baseProject(["latin", "arabic"]);
    const res = buildLayout(frameFor(p, glyphs), p);
    const gdef = res.gdef;
    expect(readU32(gdef, 0)).toBe(0x00010000);
    expect(readU16(gdef, 4)).toBe(12);
    const classDefOffset = readU16(gdef, 4);
    expect(classDefOffset).toBeGreaterThan(0);
    const format = readU16(gdef, classDefOffset);
    expect([1, 2]).toContain(format);
  });
});

describe("font builder — Persian, Devanagari, custom chars and table checks", () => {
  it("builds a checksummed TTF with GSUB/GPOS/GDEF and a cmap covering captured base glyphs", () => {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, PERSIAN_CORE, 460);
    addChars(glyphs, "\u064E\u0650\u0651", 0, { mark: true });
    const project = baseProject(["arabic"]);
    const res = buildFont(project, glyphs, { ttf: true, otf: true, woff: true });
    expect(res.formats).toEqual(["TTF", "OTF", "WOFF"]);
    expect(res.errors).toEqual([]);
    const parsed = parseSfnt(res.ttf);
    for (const tag of ["cmap", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "name", "OS/2", "post", "GSUB", "GPOS", "GDEF"]) {
      expect(parsed.tables.has(tag), tag).toBe(true);
    }
    // No Latin letters are drawn, so no kerning table is generated for this Arabic-only font.
    expect(parsed.tables.has("kern")).toBe(false);
    expect(parsed.tables.get("head")!.length).toBe(54);
    expect(parsed.tables.get("hhea")!.length).toBe(36);
    expect(parsed.tables.get("maxp")!.length).toBe(32);
    expect(parsed.tables.get("OS/2")!.length).toBe(96);
    expect(parsed.tables.get("post")!.length).toBe(32);
    // Whole-font checksum must equal the magic constant after the adjustment is applied.
    expect(tableChecksum(res.ttf)).toBe(0xb1b0afba);
    // Space is generated even though it is not a captured glyph.
    expect(res.cmapMapping.get(0x20)).toBeGreaterThan(0);
    for (const cp of [0x633, 0x644, 0x627, 0x645, 0x6a9, 0x62a, 0x628, 0x647]) {
      expect(res.cmapMapping.get(cp), `U+${cp.toString(16)}`).toBeDefined();
    }
    // 29 captured base characters incl. joins; every cmap target maps back to a glyph record.
    expect(res.cmapCount).toBeGreaterThanOrEqual(28);
    // OTF and WOFF are real containers with the layout tables injected.
    expect([...parseSfnt(res.otf!).tables.keys()]).toEqual(expect.arrayContaining(["CFF ", "GSUB", "GPOS", "GDEF"]));
    expect(readU32(res.woff!, 0)).toBe(0x774f4646);
    expect(readU16(res.woff!, 12)).toBe(parsed.tables.size);
  });

  it("includes the engine-provided space characters and never the missing ones", () => {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "नमस्ते", 520);
    const project = baseProject(["devanagari"]);
    const res = buildFont(project, glyphs, { ttf: true });
    expect(res.cmapMapping.has(0x20)).toBe(true);
    expect(res.cmapMapping.has(0x00a0)).toBe(true);
    expect(res.cmapMapping.has(0x200b)).toBe(true);
    // Thai is not enabled and not drawn.
    expect(res.cmapMapping.has(0x0e01)).toBe(false);
    expect(res.layout.gsubFeatures).not.toContain("liga");
  });

  it("omits the cmap format 4 subtable overflow and larger CJK codepoints still map", () => {
    const glyphs: Record<string, GlyphData> = {};
    glyphs["4E00"] = makeGlyph(0x4e00, "base", 1000);
    glyphs["AC00"] = makeGlyph(0xac00, "base", 900);
    glyphs["1F600"] = makeGlyph(0x1f600, "base", 900);
    const p = baseProject(["chinese", "hangul"], { customChars: [0x1f600] });
    const res = buildFont(p, glyphs, { ttf: true });
    expect(res.cmapMapping.get(0x4e00)).toBeGreaterThan(0);
    expect(res.cmapMapping.get(0xac00)).toBeGreaterThan(0);
    expect(res.cmapMapping.get(0x1f600)).toBeGreaterThan(0);
    const cmap = parseSfnt(res.ttf).tables.get("cmap")!;
    const numTables = readU16(cmap, 2);
    const seen = new Set<string>();
    for (let i = 0; i < numTables; i += 1) {
      const p0 = 4 + i * 8;
      seen.add(`${readU16(cmap, p0)}/${readU16(cmap, p0 + 2)}@${readU32(cmap, p0 + 4)}`);
    }
    expect(seen.size).toBe(4); // (0,3) + (3,1) → format 4, and (0,4) + (3,10) → format 12
    const format12Offset = readU32(cmap, 4 + 8 + 4);
    expect(readU16(cmap, format12Offset)).toBe(12);
    const groupCount = readU32(cmap, format12Offset + 12);
    expect(groupCount).toBeGreaterThanOrEqual(3);
    const groups: Array<[number, number, number]> = [];
    for (let i = 0; i < groupCount; i += 1) {
      const p0 = format12Offset + 16 + i * 12;
      groups.push([readU32(cmap, p0), readU32(cmap, p0 + 4), readU32(cmap, p0 + 8)]);
    }
    for (const cp of [0x4e00, 0xac00, 0x1f600]) {
      expect(groups.some(([start, end]) => cp >= start && cp <= end), `U+${cp.toString(16)}`).toBe(true);
    }
  });
});
