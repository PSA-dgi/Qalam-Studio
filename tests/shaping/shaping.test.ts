import * as hb from "harfbuzzjs";
import { describe, expect, it } from "vitest";
import { buildFont } from "../../src/lib/fontBuilder";
import { addChars, baseProject, PERSIAN_CORE } from "../helpers/fixtures";
import type { GlyphData } from "../../src/types";

interface ShapedGlyph {
  name: string;
  advance: number;
  x: number;
  y: number;
}

/** Shape text with HarfBuzz.js against the real compiled TTF (script/direction guessed by HarfBuzz). */
async function shape(fontBytes: Uint8Array, glyphNames: string[], text: string): Promise<ShapedGlyph[]> {
  const buffer = fontBytes.buffer.slice(fontBytes.byteOffset, fontBytes.byteOffset + fontBytes.byteLength) as ArrayBuffer;
  const blob = new hb.Blob(buffer);
  const face = new hb.Face(blob);
  const font = new hb.Font(face);
  const buf = new hb.Buffer();
  buf.addText(text);
  buf.guessSegmentProperties();
  hb.shape(font, buf);
  const infos = buf.getGlyphInfos();
  const positions = buf.getGlyphPositions();
  return infos.map((info, i) => ({
    name: glyphNames[info.codepoint] ?? `gid${info.codepoint}`,
    advance: positions[i].xAdvance,
    x: positions[i].xOffset,
    y: positions[i].yOffset,
  }));
}

function built(packs: string[], letters: string, marks = "", extra: Record<string, GlyphData> = {}) {
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, letters, 520);
  if (marks) addChars(glyphs, marks, 0, { mark: true });
  Object.assign(glyphs, extra);
  const project = baseProject(packs);
  const result = buildFont(project, glyphs, { ttf: true });
  return { result, names: result.layout.glyphs.map((g) => g.name) };
}

describe("HarfBuzz shaping — Latin", () => {
  it("applies liga (ffi, fl) and kern pairs from the generated GSUB/GPOS", async () => {
    const fonts: Record<string, GlyphData> = {};
    addChars(fonts, "officeflAV", 480);
    const project = baseProject(["latin"]);
    const result = buildFont(project, fonts, { ttf: true });
    expect(result.layout.gsubFeatures).toEqual(expect.arrayContaining(["liga"]));
    const names = result.layout.glyphs.map((g) => g.name);

    const office = await shape(result.ttf, names, "office");
    expect(office.map((g) => g.name)).toEqual(["uni006F", "liga_ffi", "uni0063", "uni0065"]);
    expect(office[1].advance).toBe(1440);

    const fl = await shape(result.ttf, names, "fl");
    expect(fl[0].name).toBe("liga_fl");
    expect(fl).toHaveLength(1);

    const av = await shape(result.ttf, names, "AV");
    expect(av.map((g) => g.name)).toEqual(["uni0041", "uni0056"]);
    expect(av[0].advance).toBe(420); // 480 − 60 kern
    expect(av[1].advance).toBe(480);
  });
});

describe("HarfBuzz shaping — Persian", () => {
  it("joins Persian letters right-to-left with isol/init/medi/fina and lam-alef", async () => {
    const { result, names } = built(["arabic"], PERSIAN_CORE);
    const salaam = await shape(result.ttf, names, "سلام");
    expect(salaam.map((g) => g.name)).toEqual(["uni0645.isol", "rlig_lam_alef_medi_0627", "uni0633.init"]);

    const salaamDonya = await shape(result.ttf, names, "سلام دنیا");
    expect(salaamDonya.map((g) => g.name)).toEqual([
      "uni0627.fina",
      "uni06CC.medi",
      "uni0646.init",
      "uni062F.isol",
      "space0020",
      "uni0645.isol",
      "rlig_lam_alef_medi_0627",
      "uni0633.init",
    ]);
    expect(salaamDonya.find((g) => g.name === "space0020")?.advance).toBeGreaterThan(0);

    const ketabkhaneh = await shape(result.ttf, names, "کتابخانه");
    expect(ketabkhaneh.map((g) => g.name)).toEqual([
      "uni0647.fina",
      "uni0646.init",
      "uni0627.fina",
      "uni062E.medi",
      "uni0628.init",
      "uni0627.fina",
      "uni062A.medi",
      "uni06A9.init",
    ]);
    // Right-joining alef and dal never become initial or medial.
    expect(ketabkhaneh.some((g) => /uni0627\.(init|medi)/.test(g.name))).toBe(false);
    expect(salaamDonya.some((g) => /uni062F\.(init|medi|fina)/.test(g.name))).toBe(false);
  });

  it("attaches drawn harakat with GPOS mark-to-base offsets", async () => {
    const { result, names } = built(["arabic"], PERSIAN_CORE, "\u064E\u0650\u0651");
    expect(result.layout.gposFeatures).toContain("mark");
    const out = await shape(result.ttf, names, "\u0633\u064E\u0644\u0650\u0645\u0651");
    const marks = out.filter((g) => /uni064[Ee]|uni0650|uni0651/.test(g.name));
    expect(marks).toHaveLength(3);
    for (const mark of marks) {
      expect(mark.advance).toBe(0);
      expect(mark.y).not.toBe(0); // anchor moved it above or below the base
      expect(mark.x).not.toBe(0); // centred on the base advance
    }
  });
});

describe("HarfBuzz shaping — Devanagari", () => {
  const { result, names } = built(["devanagari"], "नमस्तेरकद", "्े");

  it("forms the curated akhn conjunct in नमस्ते and positions the matra", async () => {
    expect(result.layout.gsubFeatures).toEqual(expect.arrayContaining(["akhn", "half"]));
    const out = await shape(result.ttf, names, "नमस्ते");
    expect(out.map((g) => g.name)).toEqual(["uni0928", "uni092E", "akhn_devanagari_0938_0924", "uni0947"]);
    const ligature = out[2];
    expect(ligature.advance).toBeGreaterThan(520);
    const matra = out[3];
    expect(matra.advance).toBe(0);
    expect(matra.y).not.toBe(0);
    expect(matra.x).not.toBe(0);
  });

  it("builds half forms for consonant + virama pairs outside the curated list", async () => {
    expect(result.layout.glyphs.some((g) => g.name === "half_devanagari_0928")).toBe(true);
    expect(result.layout.glyphs.some((g) => g.name === "half_devanagari_0926")).toBe(true);
    // The half-form lookup must be reachable from dev2/deva in GSUB.
    expect(result.layout.presentByScript.dev2.gsub).toContain("half");
    expect(result.layout.presentByScript.deva.gsub).toContain("half");
  });
});

describe("HarfBuzz shaping — Hebrew", () => {
  it("positions niqqud and the shin dot above/below their base with GPOS mark", async () => {
    const { result, names } = built(["hebrew"], "שלום", "\u05B8\u05B9\u05BC\u05C1");
    expect(result.layout.gposScripts).toContain("hebr");
    const out = await shape(result.ttf, names, "שָׁלוֹם");
    expect(out.map((g) => g.name)).toEqual(["uni05DD", "uni05B9", "uni05D5", "uni05DC", "uni05B8", "uni05C1", "uni05E9"]);
    for (const markName of ["uni05B9", "uni05B8", "uni05C1"]) {
      const mark = out.find((g) => g.name === markName)!;
      expect(mark.advance, markName).toBe(0);
      expect(mark.y, markName).not.toBe(0);
      expect(mark.x, markName).not.toBe(0);
    }
    for (const base of ["uni05E9", "uni05DC", "uni05D5", "uni05DD"]) {
      expect(out.find((g) => g.name === base)?.advance, base).toBe(520);
    }
  });
});

describe("HarfBuzz shaping — Thai", () => {
  it("positions Thai vowels and tone marks with GPOS mark", async () => {
    const { result, names } = built(["thai"], "สวัสดี", "\u0E31\u0E35\u0E48");
    expect(result.layout.gposScripts).toContain("thai");
    const out = await shape(result.ttf, names, "สวัสดี");
    expect(out.map((g) => g.name)).toEqual(["uni0E2A", "uni0E27", "uni0E31", "uni0E2A", "uni0E14", "uni0E35"]);
    for (const markName of ["uni0E31", "uni0E35"]) {
      const mark = out.find((g) => g.name === markName)!;
      expect(mark.advance, markName).toBe(0);
      expect(mark.y, markName).not.toBe(0);
    }
    expect(out.find((g) => g.name === "uni0E2A")?.advance).toBe(520);
  });
});

describe("HarfBuzz shaping — math and physics notation", () => {
  it("renders E = mc², the Gaussian integral and Gauss's law entirely with real glyphs", async () => {
    const letters = "E=mc²∫₀∞e^()−xd√π/2∇·ρε";
    const { result, names } = built(["latin", "math"], letters);
    const formulas = ["E = mc²", "∫₀∞ e^(−x²) dx = √π/2", "∇·E = ρ/ε₀"];
    for (const formula of formulas) {
      const out = await shape(result.ttf, names, formula);
      expect(out.length, formula).toBeGreaterThan(0);
      expect(out.some((g) => g.name === ".notdef"), `${formula} → ${out.map((g) => g.name).join(" ")}`).toBe(false);
      for (const g of out) expect(g.advance, `${formula}: ${g.name}`).toBeGreaterThan(0);
    }
    const e = await shape(result.ttf, names, "E = mc²");
    expect(e.map((g) => g.name)).toEqual(["uni0045", "space0020", "uni003D", "space0020", "uni006D", "uni0063", "uni00B2"]);
    const gauss = await shape(result.ttf, names, "∇·E = ρ/ε₀");
    for (const name of ["uni2207", "uni00B7", "uni0045", "uni03C1", "uni03B5", "uni2080"]) {
      expect(gauss.some((g) => g.name === name), name).toBe(true);
    }
    const integral = await shape(result.ttf, names, "∫₀∞ e^(−x²) dx = √π/2");
    for (const name of ["uni222B", "uni2080", "uni221E", "uni2212", "uni221A", "uni03C0", "uni00B2"]) {
      expect(integral.some((g) => g.name === name), name).toBe(true);
    }
    // Every math codepoint used by the formulas exists in the exported cmap.
    for (const ch of "∫₀∞−√π²∇·ρε") {
      expect(result.cmapMapping.has(ch.codePointAt(0)!), ch).toBe(true);
    }
  });
});
