import { describe, expect, it } from "vitest";
import { cmapForm, glyphKey, isArabicScript, joinTypeOf, markClassOf, parseCodePointInput, requiredForms, splitGraphemes } from "../../src/lib/unicode";
import { isDrawableCodePoint, isSpaceCodePoint } from "../../src/data/sets";
import { charName } from "../../src/lib/names";

describe("Unicode helpers and joining types", () => {
  it("derives Persian and Arabic joining types", () => {
    // dual-joining
    for (const cp of [0x0628, 0x062a, 0x067e, 0x0686, 0x06a9, 0x06af, 0x0644, 0x0645, 0x0646, 0x06cc]) {
      expect(joinTypeOf(cp), `U+${cp.toString(16)}`).toBe("dual");
    }
    // right-joining only
    for (const cp of [0x0627, 0x0622, 0x0623, 0x0625, 0x062f, 0x0630, 0x0631, 0x0632, 0x0648, 0x0698]) {
      expect(joinTypeOf(cp), `U+${cp.toString(16)}`).toBe("right");
    }
    // non-joining
    for (const cp of [0x0621, 0x064b, 0x0650, 0x0660, 0x060c, 0x200c, 0x0640]) {
      expect(joinTypeOf(cp), `U+${cp.toString(16)}`).toBe("none");
    }
  });

  it("requires isolated+final for right-joining letters and four forms for dual-joining", () => {
    expect(requiredForms(0x0627)).toEqual(["isol", "fina"]);
    expect(requiredForms(0x0628)).toEqual(["isol", "init", "medi", "fina"]);
    expect(requiredForms(0x0621)).toEqual(["base"]);
    expect(cmapForm(0x0628)).toBe("isol");
    expect(cmapForm(0x0021)).toBe("base");
    expect(glyphKey(0x0628, "medi")).toBe("0628.medi");
    expect(glyphKey(0x0061)).toBe("0061");
  });

  it("classifies Arabic, Hebrew and Indic marks for GPOS", () => {
    expect(markClassOf(0x064e)).toBe("above");
    expect(markClassOf(0x064f)).toBe("above");
    expect(markClassOf(0x0650)).toBe("below");
    expect(markClassOf(0x0651)).toBe("above");
    expect(markClassOf(0x05b0)).toBe("below");
    expect(markClassOf(0x05b8)).toBe("below");
    expect(markClassOf(0x05bc)).toBe("below");
    expect(markClassOf(0x05c1)).toBe("above");
    expect(markClassOf(0x094d)).toBe("below");
    expect(markClassOf(0x093c)).toBe("below");
    expect(markClassOf(0x093e)).toBe("none"); // spacing matra
    expect(markClassOf(0x0e48)).toBe("above");
    expect(markClassOf(0x0e3a)).toBe("below");
  });

  it("recognises drawable versus engine-provided codepoints", () => {
    expect(isDrawableCodePoint(0x0628)).toBe(true);
    expect(isDrawableCodePoint(0x4f60)).toBe(true);
    expect(isDrawableCodePoint(0x1f600)).toBe(true);
    expect(isDrawableCodePoint(0x000a)).toBe(false);
    expect(isDrawableCodePoint(0x0000)).toBe(false);
    expect(isDrawableCodePoint(0x200d)).toBe(false);
    expect(isSpaceCodePoint(0x0020)).toBe(true);
    expect(isSpaceCodePoint(0x3000)).toBe(true);
    expect(isSpaceCodePoint(0x0628)).toBe(false);
  });

  it("parses composer input as characters or codepoints", () => {
    expect(parseCodePointInput("U+4F60")).toBe(0x4f60);
    expect(parseCodePointInput("u+0628")).toBe(0x0628);
    expect(parseCodePointInput("0x1D49C")).toBe(0x1d49c);
    expect(parseCodePointInput("你")).toBe(0x4f60);
    expect(parseCodePointInput("𠀀")).toBe(0x20000);
    expect(parseCodePointInput("")).toBeNull();
    expect(parseCodePointInput("ab")).toBeNull();
    expect(parseCodePointInput("U+110000")).toBeNull();
    expect(parseCodePointInput("U+D800")).toBeNull();
  });

  it("segments graphemes and resolves Unicode names", () => {
    expect(splitGraphemes("a")).toEqual(["a"]);
    expect(splitGraphemes("e\u0301")).toHaveLength(1);
    expect(splitGraphemes("नमस्ते").length).toBeGreaterThan(1);
    expect(charName(0x0628)).toBe("ARABIC LETTER BEH");
    expect(charName(0x4f60)).toBe("CJK Unified Ideograph 4F60");
    expect(isArabicScript(0x0750)).toBe(true);
  });
});
