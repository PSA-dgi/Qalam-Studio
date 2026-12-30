import type { ArabicForm, FormSlot, GlyphSlot, JoinType, MarkClass } from "../types";

/** Hex key used for both project JSON and glyph names. At least four digits, uppercase. */
export function hex(cp: number, width = 4): string {
  return cp.toString(16).toUpperCase().padStart(width, "0");
}

export function glyphKey(cp: number, form: FormSlot = "base"): string {
  const base = hex(cp);
  return form === "base" ? base : `${base}.${form}`;
}

export function ch(cp: number): string {
  try {
    return String.fromCodePoint(cp);
  } catch {
    return "\uFFFD";
  }
}

const RE_ASSIGNED = /^\p{Assigned}$/u;
const RE_MN = /^\p{Mn}$/u;
const RE_MC = /^\p{Mc}$/u;
const RE_MARK = /^\p{M}$/u;
const RE_LETTER = /^\p{L}$/u;

export function isAssigned(cp: number): boolean {
  return RE_ASSIGNED.test(ch(cp));
}

export function isMn(cp: number): boolean {
  return RE_MN.test(ch(cp));
}

export function isMc(cp: number): boolean {
  return RE_MC.test(ch(cp));
}

export function isMarkCodePoint(cp: number): boolean {
  return RE_MARK.test(ch(cp));
}

export function isLetter(cp: number): boolean {
  return RE_LETTER.test(ch(cp));
}

/** Arabic-script codepoints include Persian, Urdu, Pashto and Arabic Supplement/Extended. */
export function isArabicScript(cp: number): boolean {
  return (
    (cp >= 0x0600 && cp <= 0x06ff) ||
    (cp >= 0x0750 && cp <= 0x077f) ||
    (cp >= 0x0870 && cp <= 0x08ff) ||
    (cp >= 0xfb50 && cp <= 0xfdff) ||
    (cp >= 0xfe70 && cp <= 0xfeff)
  );
}

/**
 * Arabic joining types. This is an explicit, auditable subset of Unicode ArabicShaping.txt.
 * Right-joining letters keep their right connector only (isolated + final forms);
 * dual-joining letters also connect to the following letter (all four forms).
 */
const NON_JOINING = new Set([0x0621, 0x0674, 0x06dd, 0x06de, 0x06e9]);
const RIGHT_JOINING = new Set([
  0x0622, 0x0623, 0x0624, 0x0625, 0x0627, 0x0629, 0x062f, 0x0630, 0x0631, 0x0632, 0x0648, 0x0671,
  0x0672, 0x0673, 0x0675, 0x0676, 0x0677, 0x0688, 0x0689, 0x068a, 0x068b, 0x068c, 0x068d, 0x068e,
  0x068f, 0x0690, 0x0691, 0x0692, 0x0693, 0x0694, 0x0695, 0x0696, 0x0697, 0x0698, 0x0699, 0x06c0,
  0x06c3, 0x06c4, 0x06c5, 0x06c6, 0x06c7, 0x06c8, 0x06c9, 0x06ca, 0x06cb, 0x06cd, 0x06d2, 0x06d5,
  0x06ee, 0x06ef, 0x0710, 0x08b6, 0x08b7, 0x08b8, 0x08b9, 0x08ba, 0x08bb, 0x08bc, 0x08bd, 0x08be,
  0x08bf, 0x08c0, 0x08c1, 0x08c2, 0x08c3, 0x08c4, 0x08c5, 0x08c6, 0x08c7, 0x08c8,
]);

export function joinTypeOf(cp: number): JoinType {
  // Tatweel (0640) is a joining-causing control letter, not a shaped letter.
  if (cp === 0x0640) return "none";
  if (!isArabicScript(cp) || isMarkCodePoint(cp) || !isLetter(cp)) return "none";
  if (NON_JOINING.has(cp)) return "none";
  return RIGHT_JOINING.has(cp) ? "right" : "dual";
}

export function requiredForms(cp: number): FormSlot[] {
  const join = joinTypeOf(cp);
  if (join === "dual") return ["isol", "init", "medi", "fina"];
  if (join === "right") return ["isol", "fina"];
  return ["base"];
}

export function cmapForm(cp: number): FormSlot {
  return joinTypeOf(cp) === "none" ? "base" : "isol";
}

export function isArabicForm(value: unknown): value is ArabicForm {
  return value === "isol" || value === "init" || value === "medi" || value === "fina";
}

export function unicodeNameFallback(cp: number): string {
  if (cp >= 0x4e00 && cp <= 0x9fff) return `CJK Unified Ideograph ${hex(cp)}`;
  if (cp >= 0x3400 && cp <= 0x4dbf) return `CJK Unified Ideograph Extension A ${hex(cp)}`;
  if (cp >= 0xac00 && cp <= 0xd7a3) return `Hangul Syllable ${ch(cp)}`;
  if (cp >= 0x20000 && cp <= 0x2fa1f) return `CJK Unified Ideograph ${hex(cp, 5)}`;
  if (cp >= 0xe000 && cp <= 0xf8ff) return `Private Use ${hex(cp)}`;
  return `Unicode Character ${hex(cp)}`;
}

/** Marks that attach above or below their base for GPOS mark-to-base positioning. */
export function markClassOf(cp: number): MarkClass {
  if (!isArabicScript(cp) && !isMarkCodePoint(cp)) return "none";
  if (isMc(cp)) return "none"; // spacing marks keep their own advance
  if (!isMn(cp)) return "none";
  // Hebrew has both above and below points; Arabic harakat include kasra/tanween below.
  if (cp === 0x064d || cp === 0x064e - 1) return "below";
  if (cp === 0x0650 || cp === 0x064d) return "below";
  if (cp === 0x0651 || cp === 0x0652) return "above";
  if (cp >= 0x0653 && cp <= 0x065f) return "above";
  if (cp === 0x0670) return "above";
  if (cp >= 0x06d6 && cp <= 0x06ed) return "above";
  // Hebrew points below: sheva, hiriq, patah, qamats, qubuts, qamats qatan
  if ([0x05b0, 0x05b1, 0x05b2, 0x05b3, 0x05b5, 0x05b8, 0x05b9, 0x05ba, 0x05bb, 0x05bc, 0x05c1, 0x05c5].includes(cp)) {
    return cp === 0x05c1 ? "above" : "below";
  }
  // Indic and Thai below marks
  if ([0x094d, 0x09cd, 0x0a4d, 0x0acd, 0x0b4d, 0x0bcd, 0x0c4d, 0x0ccd, 0x0d4d, 0x0e3a, 0x0eb8, 0x0ec8].includes(cp)) {
    return "below";
  }
  // Indic nukta and below-vowel signs (ु ू ृ ૃ ୁ ృ ು ൃ …) sit under the consonant.
  if ([0x093c, 0x09bc, 0x0a3c, 0x0abc, 0x0b3c, 0x0c3c, 0x0cbc, 0x0d3c].includes(cp)) return "below";
  if (
    [
      0x0941, 0x0942, 0x0943, 0x0944, 0x0955, 0x09c1, 0x09c2, 0x09c3, 0x09c4, 0x0a41, 0x0a42, 0x0ac1,
      0x0ac2, 0x0ac3, 0x0ac4, 0x0bc1, 0x0bc2, 0x0c41, 0x0c42, 0x0c43, 0x0c44, 0x0cc1, 0x0cc2, 0x0cc3,
      0x0cc4, 0x0d41, 0x0d42, 0x0d43, 0x0d44,
    ].includes(cp)
  ) {
    return "below";
  }
  if ([0x0e34, 0x0e35, 0x0e36, 0x0e37, 0x0e3b, 0x0e3c, 0x0e3d, 0x0e47, 0x0e48, 0x0e49, 0x0e4a, 0x0e4b, 0x0e4c, 0x0e4d, 0x0e4e].includes(cp)) {
    return cp >= 0x0e48 && cp <= 0x0e4c ? "above" : cp === 0x0eb8 || cp === 0x0ec8 ? "below" : "above";
  }
  // Default for combining nonspacing marks.
  return "above";
}

export function buildMarkSlotInfo(cp: number): { mark: MarkClass; spacingMark: boolean } {
  const spacingMark = isMc(cp);
  return { mark: spacingMark ? "none" : markClassOf(cp), spacingMark };
}

/** Shared slot factory used by coverage for every script pack. */
export function makeSlot(
  cp: number,
  form: FormSlot,
  setIds: string[],
  packIds: string[],
  setLabel: string,
): GlyphSlot {
  return {
    key: glyphKey(cp, form),
    codePoint: cp,
    form,
    setIds,
    packIds,
    setLabel,
    ...buildMarkSlotInfo(cp),
    join: joinTypeOf(cp),
    inCmap: form === cmapForm(cp),
  };
}

/** Convert a single grapheme or U+XXXX string to a codepoint. */
export function parseCodePointInput(input: string): number | null {
  const value = input.trim();
  if (!value) return null;
  const valid = (cp: number): number | null =>
    cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? cp : null;

  // Prefixed hexadecimal: U+4F60, 0x4F60, &#x4F60;
  const prefixedHex = value.match(/^(?:U\+|0x|&#x)([0-9a-f]{1,6});?$/i);
  if (prefixedHex) return valid(parseInt(prefixedHex[1], 16));
  // Prefixed decimal HTML entity: &#20320;
  const prefixedDecimal = value.match(/^&#([0-9]{1,7});?$/);
  if (prefixedDecimal) return valid(parseInt(prefixedDecimal[1], 10));
  // Bare padded codepoint written as 4–6 hex digits: 0628, 4F60, 1D49C
  const bareHex = value.match(/^[0-9a-fA-F]{4,6}$/);
  if (bareHex) return valid(parseInt(value, 16));
  // A single character typed or pasted directly
  const chars = [...value];
  if (chars.length === 1) return valid(chars[0].codePointAt(0)!);
  return null;
}

/** Split a string into user-perceived characters when Intl.Segmenter is available. */
export function splitGraphemes(text: string): string[] {
  type SegmenterCtor = new (
    locales: string | undefined,
    options: { granularity: "grapheme" },
  ) => { segment(input: string): Iterable<{ segment: string }> };
  const Ctor = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  if (Ctor) {
    const seg = new Ctor(undefined, { granularity: "grapheme" });
    return [...seg.segment(text)].map((s) => s.segment);
  }
  return [...text];
}
