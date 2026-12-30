import type { Metrics } from "../types";
import { isAssigned, isMc, isMn, isArabicScript, joinTypeOf, ch } from "../lib/unicode";
import { HANGUL_SYLLABLES, HANZI_COMMON, KANJI_COMMON } from "./curated";

/** A drawable, assigned character that is not a control, format or whitespace codepoint. */
const NOT_DRAWABLE = /^[\p{Cc}\p{Cf}\p{Zs}\p{Zl}\p{Zp}]$/u;

export function isDrawableCodePoint(cp: number): boolean {
  if (!cp || cp > 0x10ffff) return false;
  const c = ch(cp);
  return isAssigned(cp) && !NOT_DRAWABLE.test(c);
}

export function isSpaceCodePoint(cp: number): boolean {
  const c = ch(cp);
  return /^[\p{Zs}\t\n\r\f]$/u.test(c) || cp === 0x200b;
}

function fromString(raw: string): number[] {
  return [...raw].map((c) => c.codePointAt(0)!);
}

function fromRanges(ranges: [number, number][], filter: (cp: number) => boolean = () => true): number[] {
  const out: number[] = [];
  for (const [a, b] of ranges) {
    for (let cp = a; cp <= b; cp += 1) {
      if (isAssigned(cp) && isDrawableCodePoint(cp) && filter(cp)) out.push(cp);
    }
  }
  return out;
}

function uniq(cps: number[]): number[] {
  return [...new Set(cps)];
}

/** Arabic contextual forms are only required for letters, never for marks, digits or punctuation. */
function requiresArabicForms(cp: number): boolean {
  return isArabicScript(cp) && joinTypeOf(cp) !== "none";
}

export interface CharSet {
  id: string;
  label: string;
  labelFa: string;
  packIds: string[];
  cps: number[];
  formMode: "arabic" | "base";
  description: string;
}

export type PackGroup = "core" | "middle-east" | "south-asia" | "east-asia" | "technical" | "custom";

export interface ScriptPack {
  id: string;
  label: string;
  labelFa: string;
  group: PackGroup;
  tags: string[];
  direction: "ltr" | "rtl";
  sample: string;
  sampleLabel: string;
  description: string;
  recommended?: boolean;
  /** Custom and math packs are resolved dynamically. */
  setIds: string[];
}

const setList: CharSet[] = [];
const knownSets = new Map<string, CharSet>();

function addSet(input: Omit<CharSet, "formMode"> & { formMode?: "arabic" | "base" }): void {
  const formMode = input.formMode ?? (input.cps.some(requiresArabicForms) ? "arabic" : "base");
  const set: CharSet = { ...input, formMode };
  const existing = knownSets.get(set.id);
  if (existing) {
    existing.packIds = uniqStrings([...existing.packIds, ...set.packIds]);
    return;
  }
  set.cps = uniq(set.cps.filter((cp) => isDrawableCodePoint(cp)));
  knownSets.set(set.id, set);
  setList.push(set);
}

function uniqStrings(xs: string[]): string[] {
  return [...new Set(xs)];
}

/* ------------------------------------------------------------------ */
/* Latin                                                              */
/* ------------------------------------------------------------------ */

const latinBasic = fromRanges([[0x0020, 0x007e]]);
// Latin-1 Supplement: letters, punctuation and currency. Excludes controls, NBSP and soft hyphen.
const latin1 = fromRanges([[0x00a1, 0x00ff]]);
const latinExtA = fromRanges([[0x0100, 0x017f]], (cp) => /\p{Script=Latin}/u.test(ch(cp)));
const latinExtB = fromRanges([[0x0180, 0x024f]], (cp) => /\p{Script=Latin}/u.test(ch(cp)));
const latinExtAdditional = fromRanges([[0x1e00, 0x1eff]], (cp) => /\p{Script=Latin}/u.test(ch(cp)));
// Typographic punctuation, currency, superscripts and subscripts.
const typographic = fromRanges(
  [
    [0x2000, 0x206f],
    [0x20a0, 0x20bf],
    [0x2070, 0x209f],
    [0x2100, 0x214f],
    [0x2150, 0x218f],
  ],
  (cp) => !isSpaceCodePoint(cp) && cp !== 0x200b && cp !== 0x200c && cp !== 0x200d && cp !== 0x2060 && cp !== 0xfeff,
);

addSet({
  id: "latin-basic",
  label: "Basic Latin",
  labelFa: "لاتین پایه",
  packIds: ["latin"],
  cps: latinBasic,
  description: "ASCII letters, digits, punctuation and space (U+0020–U+007E).",
});
addSet({
  id: "latin-1-supplement",
  label: "Latin-1 Supplement",
  labelFa: "مکمل لاتین ۱",
  packIds: ["latin"],
  cps: latin1,
  description: "Western European letters, punctuation and currency (U+00A1–U+00FF).",
});
addSet({
  id: "latin-ext-a",
  label: "Latin Extended-A",
  labelFa: "لاتین گسترده A",
  packIds: ["latin"],
  cps: latinExtA,
  description: "Central and Eastern European Latin letters (U+0100–U+017F).",
});
addSet({
  id: "latin-ext-b",
  label: "Latin Extended-B",
  labelFa: "لاتین گسترده B",
  packIds: ["latin"],
  cps: latinExtB,
  description: "Additional Latin letters used across Europe and Africa (U+0180–U+024F).",
});
addSet({
  id: "latin-ext-additional",
  label: "Latin Extended Additional",
  labelFa: "لاتین افزوده",
  packIds: ["latin"],
  cps: latinExtAdditional,
  description: "Vietnamese and precomposed Latin letters (U+1E00–U+1EFF).",
});
addSet({
  id: "typographic",
  label: "Typographic punctuation, currency & super/subscripts",
  labelFa: "نگارشی، ارزی و بالا/زیرنویس",
  packIds: ["latin", "math"],
  cps: typographic,
  description: "General Punctuation, Currency Symbols, Superscripts and Subscripts, Letterlike and Number Forms.",
});

/* ------------------------------------------------------------------ */
/* Cyrillic, Greek                                                    */
/* ------------------------------------------------------------------ */

addSet({
  id: "cyrillic",
  label: "Cyrillic & Supplement",
  labelFa: "سیریلیک",
  packIds: ["cyrillic"],
  cps: fromRanges(
    [
      [0x0400, 0x052f],
      [0x1c80, 0x1c8f],
      [0x2de0, 0x2dff],
      [0xa640, 0xa69f],
    ],
    (cp) => /\p{Script=Cyrillic}/u.test(ch(cp)) || isMn(cp) || isMc(cp),
  ),
  description: "Slavic and Turkic Cyrillic, including supplement and Historic/Extended variants.",
});

addSet({
  id: "greek",
  label: "Greek & Coptic",
  labelFa: "یونانی و قبطی",
  packIds: ["greek"],
  cps: fromRanges([[0x0370, 0x03ff]], (cp) => /\p{Script=Greek}/u.test(ch(cp)) || isMn(cp)),
  description: "Modern Greek letters, punctuation and archaic letters.",
});
addSet({
  id: "greek-extended",
  label: "Greek Extended (polytonic)",
  labelFa: "یونانی گسترده",
  packIds: ["greek"],
  cps: fromRanges([[0x1f00, 0x1fff]], (cp) => /\p{Script=Greek}/u.test(ch(cp))),
  description: "Polytonic Greek with breathing marks and accents.",
});

/* ------------------------------------------------------------------ */
/* Arabic script family                                               */
/* ------------------------------------------------------------------ */

const arabicCoreCps = uniq([
  ...fromString("ءآأؤإئابةتثجحخدذرزسشصضطظعغفقكلمنهوىي"),
  ...fromRanges([[0x0621, 0x063a]], (cp) => /\p{Script=Arabic}/u.test(ch(cp)) && joinTypeOf(cp) !== "none"),
  ...fromRanges([[0x0641, 0x064a]], (cp) => /\p{Script=Arabic}/u.test(ch(cp)) && joinTypeOf(cp) !== "none"),
  0x0640,
  ...fromRanges([[0x0660, 0x0669]]),
  ...fromString("،؛؟٪٫٬٭"),
  0x060c, 0x061b, 0x061f, 0x06d4,
  // Harakat and Quranic marks, including marks whose Script property is Inherited.
  ...fromRanges([[0x064b, 0x065f], [0x0670, 0x0670], [0x06d6, 0x06ed]]),
]);

addSet({
  id: "arabic-core",
  label: "Arabic (letters, digits, harakat)",
  labelFa: "عربی (حروف، ارقام، حرکات)",
  packIds: ["arabic"],
  cps: arabicCoreCps,
  description: "Arabic letters with isolated/initial/medial/final forms, Arabic-Indic digits, punctuation and harakat.",
});

const persianLetters = fromString("پچژکگی");
addSet({
  id: "persian",
  label: "Persian (Farsi)",
  labelFa: "فارسی",
  packIds: ["arabic"],
  cps: uniq([
    ...persianLetters,
    0x067e, 0x0686, 0x0698, 0x06a9, 0x06af, 0x06cc, 0x06c0,
    ...fromRanges([[0x06f0, 0x06f9]]),
    ...fromString("آأإؤئء"),
  ]),
  description: "Persian-specific letters پ چ ژ ک گ ی and Persian digits ۰–۹ with all positional forms.",
});

addSet({
  id: "urdu",
  label: "Urdu",
  labelFa: "اردو",
  packIds: ["urdu-pashto"],
  cps: uniq([...fromString("ٹڈڑںھہۂۃےۓ۔")].concat([0x0679, 0x0688, 0x0691, 0x06ba, 0x06be, 0x06c1, 0x06c2, 0x06c3, 0x06d2, 0x06d3, 0x06d4])),
  description: "Urdu retroflex letters, do-chashmi heh, bari yeh and full stop.",
});

addSet({
  id: "pashto",
  label: "Pashto",
  labelFa: "پښتو",
  packIds: ["urdu-pashto"],
  cps: uniq(
    [
      ...fromString("ټځڅډړږښګۍېۑ"),
      0x067c, 0x0681, 0x0685, 0x0689, 0x0693, 0x0696, 0x069a, 0x06ab, 0x06cd, 0x06d0, 0x06d1,
    ].filter(isDrawableCodePoint),
  ),
  description: "Pashto-specific letters and yeh variants.",
});

addSet({
  id: "arabic-extended",
  label: "Arabic Supplement, Extended-A/B",
  labelFa: "عربی افزوده",
  packIds: ["urdu-pashto"],
  cps: fromRanges([[0x0750, 0x077f], [0x0870, 0x08ff]], (cp) => /\p{Script=Arabic}/u.test(ch(cp)) || isMn(cp)),
  description: "Quranic and African Arabic letters in Arabic Supplement (0750–077F), Extended-B (0870–089F) and Extended-A (08A0–08FF).",
});

/* ------------------------------------------------------------------ */
/* Hebrew                                                             */
/* ------------------------------------------------------------------ */

addSet({
  id: "hebrew",
  label: "Hebrew letters & punctuation",
  labelFa: "عبری (حروف و نشانه‌ها)",
  packIds: ["hebrew"],
  cps: uniq([
    ...fromRanges([[0x05d0, 0x05ea]], (cp) => /\p{Script=Hebrew}/u.test(ch(cp))),
    ...fromString("אבגדהוזחטיךכלםמןנסעףפץצקרשת"),
    0x05be, 0x05c0, 0x05c3, 0x05c6, 0x05f0, 0x05f1, 0x05f2, 0x05f3, 0x05f4,
  ]),
  description: "Hebrew consonants, final letters and punctuation (U+05D0–U+05EA, U+05F0–U+05F4).",
});
addSet({
  id: "hebrew-marks",
  label: "Hebrew niqqud & cantillation",
  labelFa: "نقطه‌گذاری و نغمات عبری",
  packIds: ["hebrew"],
  cps: uniq([...fromRanges([[0x0591, 0x05bd]]), 0x05bf, 0x05c1, 0x05c2, 0x05c4, 0x05c5, 0x05c7]),
  description: "Vowel points (niqqud), dagesh and cantillation accents (U+0591–U+05C7). Marks use GPOS mark-to-base positioning.",
});

/* ------------------------------------------------------------------ */
/* Indic                                                              */
/* ------------------------------------------------------------------ */

const indicSpecs: Array<{
  pack: string;
  set: string;
  label: string;
  labelFa: string;
  ranges: [number, number][];
  sample: string;
}> = [
  { pack: "devanagari", set: "devanagari", label: "Devanagari", labelFa: "دواناگری", ranges: [[0x0900, 0x097f]], sample: "नमस्ते" },
  { pack: "bengali", set: "bengali", label: "Bengali & Assamese", labelFa: "بنگالی و آسامی", ranges: [[0x0980, 0x09ff]], sample: "নমস্কার" },
  { pack: "gurmukhi", set: "gurmukhi", label: "Gurmukhi", labelFa: "گورموکهی", ranges: [[0x0a00, 0x0a7f]], sample: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ" },
  { pack: "gujarati", set: "gujarati", label: "Gujarati", labelFa: "گجراتی", ranges: [[0x0a80, 0x0aff]], sample: "નમસ્તે" },
  { pack: "tamil", set: "tamil", label: "Tamil", labelFa: "تامیل", ranges: [[0x0b80, 0x0bff]], sample: "வணக்கம்" },
  { pack: "telugu", set: "telugu", label: "Telugu", labelFa: "تلوگو", ranges: [[0x0c00, 0x0c7f]], sample: "నమస్తే" },
  { pack: "kannada", set: "kannada", label: "Kannada", labelFa: "کانادا", ranges: [[0x0c80, 0x0cff]], sample: "ನಮಸ್ಕಾರ" },
  { pack: "malayalam", set: "malayalam", label: "Malayalam", labelFa: "مالایالم", ranges: [[0x0d00, 0x0d7f], [0x0d7a, 0x0d7f]], sample: "നമസ്കാരം" },
];

for (const spec of indicSpecs) {
  addSet({
    id: spec.set,
    label: spec.label,
    labelFa: spec.labelFa,
    packIds: [spec.pack],
    cps: fromRanges(spec.ranges),
    description: `Full ${spec.label} block, including independent vowels, consonants, matras, virama, nukta, numerals and punctuation.`,
  });
}
addSet({
  id: "devanagari-ext",
  label: "Devanagari Extended & Vedic",
  labelFa: "دواناگری افزوده و ودایی",
  packIds: ["devanagari"],
  cps: fromRanges([[0x1cd0, 0x1cff], [0xa8e0, 0xa8ff]]),
  description: "Vedic extensions and Devanagari Extended (U+1CD0–U+1CFF, U+A8E0–U+A8FF).",
});

/* ------------------------------------------------------------------ */
/* South-East Asian & other major scripts                             */
/* ------------------------------------------------------------------ */

addSet({
  id: "thai",
  label: "Thai",
  labelFa: "تایلندی",
  packIds: ["thai"],
  cps: fromRanges([[0x0e00, 0x0e7f]]),
  description: "Thai consonants, vowels, tone marks, signs and digits. Above/below marks use GPOS mark-to-base positioning.",
});
addSet({
  id: "lao",
  label: "Lao",
  labelFa: "لائو",
  packIds: ["lao"],
  cps: fromRanges([[0x0e80, 0x0eff]]),
  description: "Lao consonants, vowels, tone marks and digits.",
});
addSet({
  id: "armenian",
  label: "Armenian",
  labelFa: "ارمنی",
  packIds: ["armenian"],
  cps: fromRanges([[0x0530, 0x058f]]),
  description: "Armenian letters, ligatures (և), punctuation and numerals.",
});
addSet({
  id: "georgian",
  label: "Georgian",
  labelFa: "گرجی",
  packIds: ["georgian"],
  cps: fromRanges([[0x10a0, 0x10ff], [0x1c90, 0x1cbf], [0x2d00, 0x2d2f]]),
  description: "Georgian Asomtavruli, Nuskhuri and Mkhedruli including Mtavruli.",
});
addSet({
  id: "ethiopic",
  label: "Ethiopic (Amharic)",
  labelFa: "اتیوپیایی (امهاری)",
  packIds: ["ethiopic"],
  cps: fromRanges([[0x1200, 0x139f], [0x2d80, 0x2ddf], [0xab00, 0xab2f]]),
  description: "Ethiopic syllabary, punctuation and numerals used by Amharic and related languages.",
});

/* ------------------------------------------------------------------ */
/* East Asian                                                         */
/* ------------------------------------------------------------------ */

addSet({
  id: "hangul-jamo",
  label: "Hangul jamo",
  labelFa: "جامو هانگول",
  packIds: ["hangul"],
  cps: fromRanges([[0x1100, 0x11ff], [0x3130, 0x318f], [0xa960, 0xa97f], [0xd7b0, 0xd7ff]]),
  description: "Modern Hangul Jamo (choseong, jungseong, jongseong), compatibility jamo and extended jamo.",
});
addSet({
  id: "hangul-syllables",
  label: "Hangul syllables · frequent starters",
  labelFa: "هجاهای هانگول",
  packIds: ["hangul"],
  cps: fromString(HANGUL_SYLLABLES),
  description: `Curated ${[...HANGUL_SYLLABLES].length} most frequent precomposed Hangul syllables. Add any other syllable with the composer.`,
});

addSet({
  id: "hiragana",
  label: "Hiragana",
  labelFa: "هیراگانا",
  packIds: ["japanese"],
  cps: fromRanges([[0x3041, 0x309f]]),
  description: "Full Hiragana block including voiced sound marks, small kana and iteration marks.",
});
addSet({
  id: "katakana",
  label: "Katakana",
  labelFa: "کاتاکانا",
  packIds: ["japanese"],
  cps: fromRanges([[0x30a0, 0x30ff], [0x31f0, 0x31ff]]),
  description: "Full Katakana block, phonetic extensions, voiced marks, iteration marks and ・/ー.",
});
addSet({
  id: "cjk-punctuation",
  label: "CJK symbols & punctuation",
  labelFa: "نشانه‌گذاری CJK",
  packIds: ["japanese", "chinese"],
  cps: fromRanges([[0x3001, 0x303f], [0xff01, 0xff5e]]),
  description: "Chinese/Japanese punctuation and fullwidth ASCII forms (、。「」〜！？ etc.).",
});
addSet({
  id: "kanji-common",
  label: "Kanji · common starters",
  labelFa: "کانجی",
  packIds: ["japanese"],
  cps: fromString(KANJI_COMMON),
  description: `Curated ${[...KANJI_COMMON].length} high-frequency Kanji from Japanese word-frequency data. Add any Kanji with the composer.`,
});
addSet({
  id: "hanzi-common",
  label: "Hanzi · common starters",
  labelFa: "هانزی",
  packIds: ["chinese"],
  cps: fromString(HANZI_COMMON),
  description: `Curated ${[...HANZI_COMMON].length} high-frequency Hanzi from Chinese word-frequency data. Add any Hanzi with the composer.`,
});

/* ------------------------------------------------------------------ */
/* Math, physics & technical notation                                  */
/* ------------------------------------------------------------------ */

const mathGreekCps = uniq([
  ...fromRanges([[0x0391, 0x03a9], [0x03b1, 0x03c9]], (cp) => /\p{Script=Greek}/u.test(ch(cp))),
  0x03d1, 0x03d5, 0x03d6, 0x03f0, 0x03f1, 0x03f5, 0x03f4, 0x2202, 0x2207, 0x210f,
]);

addSet({
  id: "math-greek",
  label: "Greek for math & physics",
  labelFa: "یونانی برای ریاضی و فیزیک",
  packIds: ["math"],
  cps: mathGreekCps,
  description: "Uppercase/lowercase Greek letters used in formulas, including ϑ ϕ ϖ ϱ ϵ, ∂, ∇ and ℏ.",
});
addSet({
  id: "math-arrows",
  label: "Arrows",
  labelFa: "پیکان‌ها",
  packIds: ["math"],
  cps: fromRanges([[0x2190, 0x21ff], [0x2900, 0x297f]]),
  description: "Arrows block and Supplemental Arrows-B (→ ⇒ ↔ ↦ ⟶ etc.).",
});
addSet({
  id: "math-operators",
  label: "Mathematical operators",
  labelFa: "عملگرهای ریاضی",
  packIds: ["math"],
  cps: fromRanges([[0x2200, 0x22ff]]),
  description: "For all, sum, product, integrals, del, root, infinity, relations, set theory and logic (U+2200–U+22FF).",
});
addSet({
  id: "math-extra",
  label: "Mathematical symbols A/B",
  labelFa: "نمادهای ریاضی A/B",
  packIds: ["math"],
  cps: fromRanges([[0x27c0, 0x27ef], [0x2980, 0x29ff]]),
  description: "Miscellaneous Mathematical Symbols-A/B: floor/ceiling, angle, triangle, vectors and large operators.",
});
addSet({
  id: "math-letterlike",
  label: "Letterlike symbols & constants",
  labelFa: "نمادهای حرف‌گونه و ثابت‌ها",
  packIds: ["math"],
  cps: fromRanges([[0x2100, 0x214f]]),
  description: "Planck ℎ/ℏ, ℓ, Å, ℧, ℝ ℂ ℕ ℚ ℤ, ℵ, ℵ etc.",
});
addSet({
  id: "math-number-forms",
  label: "Number forms & fractions",
  labelFa: "صورت‌های عددی و کسرها",
  packIds: ["math"],
  cps: fromRanges([[0x2150, 0x218f]]),
  description: "Vulgar fractions and Roman numerals.",
});
addSet({
  id: "math-super-sub",
  label: "Superscripts & subscripts",
  labelFa: "بالانویس و زیرنویس",
  packIds: ["math"],
  cps: fromRanges([[0x2070, 0x209f]]),
  description: "Superscript and subscript digits, operators, parentheses and Latin letters (², ₀, ⁱ, ₙ …).",
});
addSet({
  id: "math-technical",
  label: "Technical & geometric symbols",
  labelFa: "نمادهای فنی و هندسی",
  packIds: ["math"],
  cps: fromRanges([[0x2300, 0x23ff]]),
  description: "Miscellaneous Technical: ⌈ ⌉ ⌊ ⌋, ⌀, ⌂, power and control symbols.",
});

/* ------------------------------------------------------------------ */
/* Packs                                                              */
/* ------------------------------------------------------------------ */

const packDefs: Omit<ScriptPack, "setIds">[] = [
  {
    id: "latin",
    label: "Latin (Extended)",
    labelFa: "لاتین (گسترده)",
    group: "core",
    tags: ["latn"],
    direction: "ltr",
    sample: "The quick brown fox jumps over the lazy dog. 0123456789 — «VOILÀ» — ĄĆĘŁŃÓŚŹŻ — ș ț İ ı",
    sampleLabel: "English, French, Polish, Romanian, Turkish",
    description: "Basic Latin, Latin-1, Extended-A/B, Extended Additional and typographic symbols. Includes fi/fl/ff/ffi/ffl, kerning and Romanian locl alternates.",
    recommended: true,
  },
  {
    id: "arabic",
    label: "Persian & Arabic",
    labelFa: "فارسی و عربی",
    group: "middle-east",
    tags: ["arab"],
    direction: "rtl",
    sample: "سلام دنیا — کتابخانه — اطلاعات بیشتر دربارهٔ زبان فارسی",
    sampleLabel: "Persian / Arabic",
    description: "Persian and Arabic letters with isolated, initial, medial and final forms, Persian digits, harakat, tatweel, ZWNJ and lam-alef ligature.",
    recommended: true,
  },
  {
    id: "urdu-pashto",
    label: "Urdu, Pashto & Arabic Extended",
    labelFa: "اردو، پشتو و عربی افزوده",
    group: "middle-east",
    tags: ["arab"],
    direction: "rtl",
    sample: "اردو پښتو عبث عبداللہ",
    sampleLabel: "Urdu / Pashto",
    description: "Urdu and Pashto extended letters plus Arabic Supplement and Extended-A/B.",
  },
  {
    id: "cyrillic",
    label: "Cyrillic",
    labelFa: "سیریلیک",
    group: "core",
    tags: ["cyrl"],
    direction: "ltr",
    sample: "Съешь ещё этих мягких французских булок, да выпей чаю. Привіт, світе!",
    sampleLabel: "Russian / Ukrainian",
    description: "Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian, Kazakh, Kyrgyz, Tajik and Mongolian Cyrillic.",
  },
  {
    id: "greek",
    label: "Greek",
    labelFa: "یونانی",
    group: "core",
    tags: ["grek"],
    direction: "ltr",
    sample: "Ξεσκεπάζω την ψυχοφθόρα βδελυγμία. Ἀρχὴ ἦν ὁ λόγος.",
    sampleLabel: "Modern / polytonic Greek",
    description: "Greek and Coptic plus Greek Extended for modern and polytonic Greek.",
  },
  {
    id: "hebrew",
    label: "Hebrew",
    labelFa: "عبری",
    group: "middle-east",
    tags: ["hebr"],
    direction: "rtl",
    sample: "שָׁלוֹם עוֹלָם — בְּרֵאשִׁית בָּרָא אֱלֹהִים",
    sampleLabel: "Hebrew with niqqud",
    description: "Hebrew block with niqqud, cantillation marks and final letters. Marks are positioned with GPOS mark-to-base.",
  },
  ...indicPackDefs(),
  {
    id: "thai",
    label: "Thai",
    labelFa: "تایلندی",
    group: "south-asia",
    tags: ["thai"],
    direction: "ltr",
    sample: "สวัสดีครับ ภาษาไทยเป็นภาษาที่สวยงาม",
    sampleLabel: "Thai",
    description: "Thai block with vowels and tone marks positioned by GPOS mark-to-base.",
  },
  {
    id: "lao",
    label: "Lao",
    labelFa: "لائو",
    group: "south-asia",
    tags: ["lao "],
    direction: "ltr",
    sample: "ສະບາຍດີ ພາສາລາວ",
    sampleLabel: "Lao",
    description: "Lao block with vowels and tone marks positioned by GPOS mark-to-base.",
  },
  {
    id: "armenian",
    label: "Armenian",
    labelFa: "ارمنی",
    group: "core",
    tags: ["armn"],
    direction: "ltr",
    sample: "Բարև աշխարհ! Հայերենը գեղեցիկ լեզու է։",
    sampleLabel: "Armenian",
    description: "Armenian block, including ligature և and punctuation.",
  },
  {
    id: "georgian",
    label: "Georgian",
    labelFa: "گرجی",
    group: "core",
    tags: ["geor"],
    direction: "ltr",
    sample: "გამარჯობა მსოფლიო! ქართული ენა ლამაზია.",
    sampleLabel: "Georgian",
    description: "Georgian Mkhedruli, Asomtavruli, Nuskhuri and Mtavruli.",
  },
  {
    id: "ethiopic",
    label: "Ethiopic (Amharic)",
    labelFa: "اتیوپیایی (امهاری)",
    group: "core",
    tags: ["ethi"],
    direction: "ltr",
    sample: "ሰላም ዓለም! አማርኛ ውብ ቋንቋ ነው።",
    sampleLabel: "Amharic",
    description: "Ethiopic syllabary and punctuation for Amharic and other Ethiopic-script languages.",
  },
  {
    id: "hangul",
    label: "Korean (Hangul)",
    labelFa: "کره‌ای (هانگول)",
    group: "east-asia",
    tags: ["hang"],
    direction: "ltr",
    sample: "안녕하세요. 손으로 쓴 글씨로 만든 나만의 글꼴입니다.",
    sampleLabel: "Korean",
    description: "Full Hangul jamo and compatibility jamo plus 360 high-frequency precomposed syllables. Add any syllable with the composer.",
  },
  {
    id: "japanese",
    label: "Japanese (Kana + Kanji)",
    labelFa: "ژاپنی (کانا و کانجی)",
    group: "east-asia",
    tags: ["hira", "kana", "hani"],
    direction: "ltr",
    sample: "こんにちは世界。ひらがなとカタカナ、それに漢字も書けます。",
    sampleLabel: "Japanese",
    description: "Full Hiragana and Katakana plus 420 high-frequency Kanji and CJK punctuation. Add any Kanji with the composer.",
  },
  {
    id: "chinese",
    label: "Chinese (Hanzi)",
    labelFa: "چینی (هانزی)",
    group: "east-asia",
    tags: ["hani"],
    direction: "ltr",
    sample: "你好，世界。这是我手写的字体，包括常用的汉字和标点。",
    sampleLabel: "Mandarin Chinese",
    description: "420 high-frequency Hanzi and CJK punctuation/fullwidth forms. Add any Hanzi with the composer.",
  },
  {
    id: "math",
    label: "Math, physics & technical",
    labelFa: "ریاضی، فیزیک و فنی",
    group: "technical",
    tags: [],
    direction: "ltr",
    sample: "E = mc²   ∫₀∞ e^(−x²) dx = √π/2   ∇·E = ρ/ε₀   Schrödinger: iℏ ∂ψ/∂t = Ĥψ",
    sampleLabel: "Math & physics",
    description: "Greek, operators, arrows, set theory, calculus, geometry, number forms, letterlike symbols, super/subscripts and technical symbols. Formulas are plain text with real glyphs; no OpenType MATH layout table is generated.",
    recommended: true,
  },
  {
    id: "custom",
    label: "Custom characters",
    labelFa: "نویسه‌های سفارشی",
    group: "custom",
    tags: [],
    direction: "ltr",
    sample: "★ ☆ ♥ ♦ ♠ ♣ → Add any Unicode codepoint from the composer.",
    sampleLabel: "Custom",
    description: "Anything you add with the Unicode composer, including CJK not in the curated set and symbols outside the standard packs.",
  },
];

function indicPackDefs(): Omit<ScriptPack, "setIds">[] {
  const meta: Record<string, { tags: string[]; sample: string; label: string; labelFa: string; desc: string }> = {
    devanagari: { tags: ["dev2", "deva"], sample: "नमस्ते दुनिया। यह मेरी हस्तलिखित लिपि है।", label: "Devanagari (Hindi, Marathi, Sanskrit, Nepali)", labelFa: "دواناگری (هندی، مراتی، سانسکریت، نپالی)", desc: "Hindi, Marathi, Sanskrit and Nepali. Generates akhn conjunct ligatures and half forms for drawn consonant pairs, nukta composition, mark positioning and Indic shaping features for dev2/deva." },
    bengali: { tags: ["bng2", "beng"], sample: "নমস্কার বিশ্ব। এটি আমার হাতের লেখা।", label: "Bengali (Bengali, Assamese)", labelFa: "بنگالی (بنگالی، آسامی)", desc: "Bengali and Assamese with conjunct ligatures, nukta composition and Bengali shaping features for bng2/beng." },
    gurmukhi: { tags: ["gur2", "guru"], sample: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ। ਇਹ ਮੇਰੀ ਹੱਥ-ਲਿਖਤ ਹੈ।", label: "Gurmukhi (Punjabi)", labelFa: "گورموکهی (پنجابی)", desc: "Punjabi Gurmukhi with conjunct ligatures, nukta composition and gur2/guru shaping features." },
    gujarati: { tags: ["gjr2", "gujr"], sample: "નમસ્તે દુનિયા. આ મારી હસ્તલિપિ છે.", label: "Gujarati", labelFa: "گجراتی", desc: "Gujarati with conjunct ligatures, nukta composition and gjr2/gujr shaping features." },
    tamil: { tags: ["taml"], sample: "வணக்கம் உலகம். இது என் கையெழுத்து.", label: "Tamil", labelFa: "تامیل", desc: "Tamil with virama conjunct ligatures and mark positioning (taml)." },
    telugu: { tags: ["tel2", "telu"], sample: "నమస్తే ప్రపంచం. ఇది నా చేతిరాత.", label: "Telugu", labelFa: "تلوگو", desc: "Telugu with conjunct ligatures and mark positioning (tel2/telu)." },
    kannada: { tags: ["knd2", "knda"], sample: "ನಮಸ್ಕಾರ ಜಗತ್ತು. ಇದು ನನ್ನ ಕೈಬರಹ.", label: "Kannada", labelFa: "کانادا", desc: "Kannada with conjunct ligatures and mark positioning (knd2/knda)." },
    malayalam: { tags: ["mlm2", "mlym"], sample: "നമസ്കാരം ലോകം. ഇത് എന്റെ കൈയെഴുത്താണ്.", label: "Malayalam", labelFa: "مالایالم", desc: "Malayalam with conjunct ligatures and mark positioning (mlm2/mlym)." },
  };
  return Object.entries(meta).map(([id, m]) => ({
    id,
    label: m.label,
    labelFa: m.labelFa,
    group: "south-asia" as const,
    tags: m.tags,
    direction: "ltr" as const,
    sample: m.sample,
    sampleLabel: m.label,
    description: m.desc,
    recommended: false,
  }));
}

const packToSets = new Map<string, string[]>();
for (const s of setList) {
  for (const pid of s.packIds) {
    const arr = packToSets.get(pid) ?? [];
    arr.push(s.id);
    packToSets.set(pid, arr);
  }
}

export const PACKS: ScriptPack[] = packDefs.map((p) => ({ ...p, recommended: p.recommended ?? false, setIds: packToSets.get(p.id) ?? [] }));
export const PACK_IDS = PACKS.map((p) => p.id);
export const PACK_BY_ID = new Map(PACKS.map((p) => [p.id, p]));
export const SET_BY_ID = knownSets;
export const SETS: CharSet[] = setList;

export const RECOMMENDED_PACKS = PACKS.filter((p) => p.recommended).map((p) => p.id);

export function getPack(id: string): ScriptPack | undefined {
  return PACK_BY_ID.get(id);
}

export function getSet(id: string): CharSet | undefined {
  return SET_BY_ID.get(id);
}

export function setsForPack(id: string): CharSet[] {
  return (packToSets.get(id) ?? []).map((sid) => SET_BY_ID.get(sid)!).filter(Boolean);
}

export function packsForSets(packIds: string[]): ScriptPack[] {
  return packIds.map((id) => PACK_BY_ID.get(id)).filter((p): p is ScriptPack => Boolean(p));
}

export function sampleCharactersForPack(id: string): number[] {
  return [...new Set(setsForPack(id).flatMap((s) => s.cps))];
}

/* ------------------------------------------------------------------ */
/* Metrics presets                                                    */
/* ------------------------------------------------------------------ */

export const METRIC_PRESETS: Array<{ id: string; label: string; labelFa: string; metrics: Metrics; hint: string }> = [
  {
    id: "latin",
    label: "Latin / Cyrillic / Greek",
    labelFa: "لاتین / سیریلیک / یونانی",
    metrics: { unitsPerEm: 1000, ascender: 800, descender: -200, xHeight: 500, capHeight: 700 },
    hint: "Baseline 0, x-height 500, cap height 700, ascender 800, descender −200.",
  },
  {
    id: "arabic",
    label: "Persian / Arabic",
    labelFa: "فارسی / عربی",
    metrics: { unitsPerEm: 1000, ascender: 880, descender: -260, xHeight: 480, capHeight: 640 },
    hint: "Taller ascender and deeper descender for Persian/Arabic joins and harakat.",
  },
  {
    id: "indic",
    label: "Indic & Thai",
    labelFa: "هندی و تایلندی",
    metrics: { unitsPerEm: 1000, ascender: 920, descender: -260, xHeight: 500, capHeight: 640 },
    hint: "Headroom for matras, reph and tone marks; descender −260 for subjoined forms.",
  },
  {
    id: "cjk",
    label: "East Asian",
    labelFa: "شرق آسیا",
    metrics: { unitsPerEm: 1000, ascender: 880, descender: -120, xHeight: 500, capHeight: 700 },
    hint: "Square em body with shallow descender for Hangul, Kana and Han ideographs.",
  },
  {
    id: "math",
    label: "Math & technical",
    labelFa: "ریاضی و فنی",
    metrics: { unitsPerEm: 1000, ascender: 850, descender: -250, xHeight: 500, capHeight: 700 },
    hint: "Extra room for superscripts, subscripts and large operators.",
  },
];

export const DEFAULT_METRICS: Metrics = METRIC_PRESETS[0].metrics;

/** Recommended advance widths (font units) used when a glyph slot is first opened. */
export function defaultAdvance(codePoint: number, form: string, packIdList: string[]): number {
  const s = ch(codePoint);
  const isWide = (cp: number) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0xac00 && cp <= 0xd7a3);
  if (form === "isol") {
    if (joinTypeOf(codePoint) === "dual") return 500;
    return 440;
  }
  if (form === "init") return 260;
  if (form === "medi") return 300;
  if (form === "fina") return 380;
  if (isMn(codePoint)) return 0;
  // Spacing combining marks (category Mc: Devanagariा, Bengali ো, Thai ๆ …) keep their own advance.
  if (isMc(codePoint)) return 380;
  if (isSpaceCodePoint(codePoint)) return codePoint === 0x3000 ? 1000 : 280;
  if (codePoint === 0x0627 || codePoint === 0x0622 || codePoint === 0x0623 || codePoint === 0x0625 || codePoint === 0x0648) return 0;
  if (packIdList.includes("hangul") && isWide(codePoint)) return 900;
  if (packIdList.includes("japanese") && (isWide(codePoint) || codePoint === 0x3000)) return 900;
  if (packIdList.includes("chinese") && isWide(codePoint)) return 1000;
  if (packIdList.includes("math") && codePoint >= 0x2190) return 760;
  if (codePoint > 0x2e80 && isWide(codePoint)) return 1000;
  if (/[.,;:'’‘،؛]/.test(s)) return 300;
  return 600;
}
