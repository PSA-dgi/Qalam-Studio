import { PACK_BY_ID, getPack, setsForPack, isDrawableCodePoint } from "../data/sets";
import type { FrameGlyph, LayoutOptions, Poly, Project, KerningPair } from "../types";
import { bboxOfPolygons } from "./strokes";
import { transformPolygons } from "./strokes";
import { ByteWriter } from "./sfnt";
import { glyphKey, hex, isArabicScript, joinTypeOf } from "./unicode";
import type { InitialFrame } from "./frame";
import { hasInk } from "./frame";

/* ------------------------------------------------------------------ */
/* Public result types                                                */
/* ------------------------------------------------------------------ */

export interface MissingFeature {
  packId: string;
  scriptTag: string;
  table: "GSUB" | "GPOS";
  feature: string;
  hint: string;
  optional?: boolean;
}

export interface ScriptContract {
  packId: string;
  tags: string[];
  required: Array<{
    table: "GSUB" | "GPOS";
    feature: string;
    hint: string;
    optional?: boolean;
    conditional?: keyof LayoutOptions;
    onlyIf?: (packId: string) => boolean;
  }>;
}

export interface LayoutBuildResult {
  glyphs: FrameGlyph[];
  cmapTargets: Map<number, number>;
  glyphIdByKey: Map<string, number>;
  gsub?: Uint8Array;
  gpos?: Uint8Array;
  gdef: Uint8Array;
  kern?: Uint8Array;
  gsubFeatures: string[];
  gposFeatures: string[];
  gsubScripts: string[];
  gposScripts: string[];
  presentByScript: Record<string, { gsub: string[]; gpos: string[] }>;
  kernPairs: KerningPair[];
  missingFeatures: MissingFeature[];
  syntheticCount: number;
  stats: {
    glyphCount: number;
    cmapCount: number;
    ligatureCount: number;
    halfFormCount: number;
    conjunctCount: number;
    markCount: number;
    baseCount: number;
  };
}

/* ------------------------------------------------------------------ */
/* Layout contracts (also used by the validator and UI)               */
/* ------------------------------------------------------------------ */

const INDIC_META: Record<
  string,
  {
    virama: number;
    nukta: number;
    consonants: [number, number][];
    nuktaMap: Record<number, [number, number]>;
    common: [number, number][];
  }
> = {
  devanagari: {
    virama: 0x094d,
    nukta: 0x093c,
    consonants: [[0x0915, 0x0939]],
    nuktaMap: {
      0x0958: [0x0915, 0x093c],
      0x0959: [0x0916, 0x093c],
      0x095a: [0x0917, 0x093c],
      0x095b: [0x091c, 0x093c],
      0x095c: [0x0921, 0x093c],
      0x095d: [0x0922, 0x093c],
      0x095e: [0x092b, 0x093c],
      0x095f: [0x092f, 0x093c],
    },
    common: [
      [0x0915, 0x0937],
      [0x0924, 0x0930],
      [0x091c, 0x091e],
      [0x0936, 0x0930],
      [0x0926, 0x092f],
      [0x0915, 0x0924],
      [0x0924, 0x0924],
      [0x0928, 0x0928],
      [0x0938, 0x0924],
      [0x0938, 0x0925],
      [0x0938, 0x0928],
      [0x0926, 0x0926],
      [0x0926, 0x0935],
      [0x0939, 0x092e],
      [0x0939, 0x0928],
    ],
  },
  bengali: {
    virama: 0x09cd,
    nukta: 0x09bc,
    consonants: [[0x0995, 0x09b9]],
    nuktaMap: {
      0x09dc: [0x09a1, 0x09bc],
      0x09dd: [0x09a2, 0x09bc],
      0x09df: [0x09af, 0x09bc],
    },
    common: [
      [0x0995, 0x09b7],
      [0x099c, 0x099e],
      [0x09a4, 0x09b0],
      [0x09b6, 0x09b0],
      [0x09a8, 0x09a4],
      [0x0995, 0x09a4],
      [0x0995, 0x0999],
      [0x09b8, 0x09a4],
      [0x09b8, 0x09a5],
      [0x09b9, 0x09ae],
    ],
  },
  gurmukhi: {
    virama: 0x0a4d,
    nukta: 0x0a3c,
    consonants: [[0x0a15, 0x0a39]],
    nuktaMap: {
      0x0a33: [0x0a32, 0x0a3c],
      0x0a36: [0x0a38, 0x0a3c],
      0x0a59: [0x0a16, 0x0a3c],
      0x0a5a: [0x0a17, 0x0a3c],
      0x0a5b: [0x0a1c, 0x0a3c],
      0x0a5e: [0x0a2b, 0x0a3c],
    },
    common: [],
  },
  gujarati: {
    virama: 0x0acd,
    nukta: 0x0abc,
    consonants: [[0x0a95, 0x0ab9]],
    nuktaMap: {},
    common: [],
  },
  tamil: {
    virama: 0x0bcd,
    nukta: 0x0b3c,
    consonants: [[0x0b95, 0x0bb9]],
    nuktaMap: {},
    common: [],
  },
  telugu: {
    virama: 0x0c4d,
    nukta: 0x0c3c,
    consonants: [[0x0c15, 0x0c39]],
    nuktaMap: {},
    common: [],
  },
  kannada: {
    virama: 0x0ccd,
    nukta: 0x0cbc,
    consonants: [[0x0c95, 0x0cb9]],
    nuktaMap: {},
    common: [],
  },
  malayalam: {
    virama: 0x0d4d,
    nukta: 0x0d3c,
    consonants: [[0x0d15, 0x0d3a]],
    nuktaMap: {},
    common: [],
  },
};

const PACK_TAGS_FOR: Record<string, string[]> = {
  latin: ["latn"],
  arabic: ["arab"],
  "urdu-pashto": ["arab"],
  hebrew: ["hebr"],
  devanagari: ["dev2", "deva"],
  bengali: ["bng2", "beng"],
  gurmukhi: ["gur2", "guru"],
  gujarati: ["gjr2", "gujr"],
  tamil: ["taml"],
  telugu: ["tel2", "telu"],
  kannada: ["knd2", "knda"],
  malayalam: ["mlm2", "mlym"],
  thai: ["thai"],
  lao: ["lao "],
};

export function contractForPack(packId: string): ScriptContract | null {
  const tags = PACK_TAGS_FOR[packId];
  if (!tags) return null;
  if (packId === "latin") {
    return {
      packId,
      tags,
      required: [
        { table: "GSUB", feature: "liga", hint: "Draw f, i and l as base glyphs to enable standard fi/fl/ff/ffi/ffl ligatures.", conditional: "autoLigatures" },
        { table: "GSUB", feature: "locl", hint: "Romanian locl needs both cedilla (ş ţ) and comma-below (ș ț) forms drawn.", optional: true },
        { table: "GPOS", feature: "kern", hint: "Draw Latin letters to build optical kerning pairs (A–Z, a–z).", conditional: "autoKerning" },
      ],
    };
  }
  if (packId === "arabic" || packId === "urdu-pashto") {
    return {
      packId,
      tags,
      required: [
        { table: "GSUB", feature: "isol", hint: "Draw isolated forms for joining letters." },
        { table: "GSUB", feature: "fina", hint: "Draw final forms for joining letters." },
        { table: "GSUB", feature: "medi", hint: "Draw medial forms for dual-joining letters." },
        { table: "GSUB", feature: "init", hint: "Draw initial forms for dual-joining letters." },
        { table: "GSUB", feature: "rlig", hint: "Draw ل (lam) initial/medial and ا family final forms for lam-alef." },
        { table: "GSUB", feature: "calt", hint: "Contextual alternates are registered for Arabic-script text." },
        { table: "GPOS", feature: "mark", hint: "Draw harakat marks (fatha, kasra, damma, sukun, shadda…) so mark-to-base anchors can be built." },
      ],
    };
  }
  if (packId === "hebrew") {
    return {
      packId,
      tags,
      required: [{ table: "GPOS", feature: "mark", hint: "Draw at least one niqqud/cantillation mark and its base letter." }],
    };
  }
  if (packId === "thai" || packId === "lao") {
    return {
      packId,
      tags,
      required: [{ table: "GPOS", feature: "mark", hint: "Draw vowels/tone marks and at least one base letter to build mark-to-base anchors." }],
    };
  }
  const meta = INDIC_META[packId];
  if (meta) {
    const req: ScriptContract["required"] = [
      { table: "GSUB", feature: "half", hint: "Draw consonants and the virama so consonant + virama half-form ligatures can be generated.", conditional: "autoConjuncts" },
      { table: "GPOS", feature: "mark", hint: "Draw virama/vowel signs (Mn) and a base consonant for mark positioning.", conditional: "autoMarks" },
    ];
    if (Object.keys(meta.nuktaMap).length) {
      req.push({ table: "GSUB", feature: "nukt", hint: "Draw a consonant, nukta and the precomposed nukta letter so nukt composition can be built.", conditional: "autoConjuncts" });
    }
    if (meta.common.length) {
      req.push({ table: "GSUB", feature: "akhn", hint: "Draw at least one curated consonant pair and the virama to generate an akhn ligature.", conditional: "autoConjuncts" });
    }
    return { packId, tags, required: req };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Low-level OpenType Layout serialization                            */
/* ------------------------------------------------------------------ */

function coverageTable(gids: number[]): Uint8Array {
  const sorted = [...new Set(gids)].sort((a, b) => a - b);
  const w = new ByteWriter();
  w.u16(1);
  w.u16(sorted.length);
  for (const gid of sorted) w.u16(gid);
  return w.toUint8Array();
}

function wrapLookup(lookupType: number, flag: number, subtables: Uint8Array[]): Uint8Array {
  const w = new ByteWriter();
  w.u16(lookupType);
  w.u16(flag);
  w.u16(subtables.length);
  const positions: number[] = [];
  for (let i = 0; i < subtables.length; i += 1) positions.push(w.reserve(2));
  subtables.forEach((sub, i) => {
    w.align(2);
    w.patchU16(positions[i], w.length);
    w.bytes(sub);
  });
  return w.toUint8Array();
}

interface LigatureRule {
  components: number[];
  glyph: number;
}

function buildSingleSubLookup(pairs: Array<[number, number]>): Uint8Array {
  const sorted = [...pairs].sort((a, b) => a[0] - b[0]);
  const coverage = coverageTable(sorted.map((p) => p[0]));
  const w = new ByteWriter();
  w.u16(2);
  w.u16(6 + sorted.length * 2);
  w.u16(sorted.length);
  for (const [, to] of sorted) w.u16(to);
  w.bytes(coverage);
  return wrapLookup(1, 0, [w.toUint8Array()]);
}

/** Build a correct LigatureSubstFormat1 table. Kept separate for clarity and testability. */
function buildLigatureTable(rules: LigatureRule[]): Uint8Array {
  const byFirst = new Map<number, LigatureRule[]>();
  for (const rule of rules) {
    if (rule.components.length < 2) continue;
    const arr = byFirst.get(rule.components[0]) ?? [];
    arr.push(rule);
    byFirst.set(rule.components[0], arr);
  }
  const firsts = [...byFirst.keys()].sort((a, b) => a - b);
  const setBlocks: Uint8Array[] = [];
  for (const first of firsts) {
    const group = [...byFirst.get(first)!].sort((a, b) => b.components.length - a.components.length);
    const ligBlocks = group.map((rule) => {
      const lw = new ByteWriter();
      lw.u16(rule.glyph);
      lw.u16(rule.components.length);
      for (let i = 1; i < rule.components.length; i += 1) lw.u16(rule.components[i]);
      return lw.toUint8Array();
    });
    const sw = new ByteWriter();
    sw.u16(ligBlocks.length);
    const positions: number[] = [];
    for (let i = 0; i < ligBlocks.length; i += 1) positions.push(sw.reserve(2));
    ligBlocks.forEach((block, i) => {
      sw.align(2);
      sw.patchU16(positions[i], sw.length);
      sw.bytes(block);
    });
    setBlocks.push(sw.toUint8Array());
  }
  const headerSize = 6 + firsts.length * 2;
  const cov = coverageTable(firsts);
  const w = new ByteWriter();
  w.u16(1);
  w.u16(headerSize + setBlocks.reduce((sum, b) => sum + b.length, 0));
  w.u16(firsts.length);
  const setOffsets: number[] = [];
  for (let i = 0; i < firsts.length; i += 1) setOffsets.push(w.reserve(2));
  setBlocks.forEach((block, i) => {
    w.align(2);
    w.patchU16(setOffsets[i], w.length);
    w.bytes(block);
  });
  w.bytes(cov);
  return wrapLookup(4, 0, [w.toUint8Array()]);
}

function buildPairPosLookup(pairs: Array<{ left: number; right: number; value: number }>): Uint8Array {
  const byLeft = new Map<number, Array<{ right: number; value: number }>>();
  for (const p of pairs) {
    const arr = byLeft.get(p.left) ?? [];
    arr.push({ right: p.right, value: p.value });
    byLeft.set(p.left, arr);
  }
  const lefts = [...byLeft.keys()].sort((a, b) => a - b);
  const setBlocks = lefts.map((left) => {
    const list = byLeft.get(left)!.sort((a, b) => a.right - b.right);
    const w = new ByteWriter();
    w.u16(list.length);
    for (const item of list) {
      w.u16(item.right);
      w.i16(Math.max(-32768, Math.min(32767, Math.round(item.value))));
    }
    return w.toUint8Array();
  });
  const headerSize = 10 + lefts.length * 2;
  const setTotal = setBlocks.reduce((sum, b) => sum + b.length, 0);
  const cov = coverageTable(lefts);
  const w = new ByteWriter();
  w.u16(1);
  w.u16(headerSize + setTotal);
  w.u16(0x0004); // valueFormat1: XAdvance only
  w.u16(0); // valueFormat2: none
  w.u16(lefts.length);
  const offsets: number[] = [];
  for (let i = 0; i < lefts.length; i += 1) offsets.push(w.reserve(2));
  setBlocks.forEach((block, i) => {
    w.patchU16(offsets[i], w.length);
    w.bytes(block);
  });
  w.bytes(cov);
  return wrapLookup(2, 0, [w.toUint8Array()]);
}

interface MarkRecord {
  glyph: number;
  cls: 0 | 1;
  anchor: [number, number];
}
interface BaseRecord {
  glyph: number;
  above: [number, number];
  below: [number, number];
}

function anchorBytes([x, y]: [number, number]): Uint8Array {
  const w = new ByteWriter();
  w.u16(1);
  w.i16(Math.round(x));
  w.i16(Math.round(y));
  return w.toUint8Array();
}

function buildMarkBaseLookup(marks: MarkRecord[], bases: BaseRecord[]): Uint8Array {
  const sortedMarks = [...marks].sort((a, b) => a.glyph - b.glyph);
  const sortedBases = [...bases].sort((a, b) => a.glyph - b.glyph);
  const markCov = coverageTable(sortedMarks.map((m) => m.glyph));
  const baseCov = coverageTable(sortedBases.map((b) => b.glyph));

  // MarkArray
  const headerM = 2 + sortedMarks.length * 4;
  const markW = new ByteWriter();
  markW.u16(sortedMarks.length);
  for (let i = 0; i < sortedMarks.length; i += 1) {
    markW.u16(sortedMarks[i].cls);
    markW.u16(headerM + i * 6);
  }
  for (const m of sortedMarks) markW.bytes(anchorBytes(m.anchor));

  // BaseArray: classCount = 2 (0 above, 1 below)
  const headerB = 2 + sortedBases.length * 4;
  const baseW = new ByteWriter();
  baseW.u16(sortedBases.length);
  for (let i = 0; i < sortedBases.length; i += 1) {
    const baseOffset = headerB + i * 12;
    baseW.u16(baseOffset);
    baseW.u16(baseOffset + 6);
  }
  for (const b of sortedBases) {
    baseW.bytes(anchorBytes(b.above));
    baseW.bytes(anchorBytes(b.below));
  }

  const markArray = markW.toUint8Array();
  const baseArray = baseW.toUint8Array();
  const headerSize = 12;
  const markCovOffset = headerSize;
  const baseCovOffset = markCovOffset + markCov.length;
  const markArrayOffset = baseCovOffset + baseCov.length;
  const baseArrayOffset = markArrayOffset + markArray.length;
  const w = new ByteWriter();
  w.u16(1);
  w.u16(markCovOffset);
  w.u16(baseCovOffset);
  w.u16(2);
  w.u16(markArrayOffset);
  w.u16(baseArrayOffset);
  w.bytes(markCov);
  w.bytes(baseCov);
  w.bytes(markArray);
  w.bytes(baseArray);
  return wrapLookup(4, 0, [w.toUint8Array()]);
}

interface ResolvedScript {
  tag: string;
  features: number[];
  langs: Array<{ tag: string; features: number[] }>;
}

function serializeScriptList(scripts: ResolvedScript[]): Uint8Array {
  const sorted = [...scripts].sort((a, b) => a.tag.localeCompare(b.tag));
  const scriptBlocks = sorted.map((script) => {
    const langs = [...script.langs].sort((a, b) => a.tag.localeCompare(b.tag));
    const hasDefault = script.features.length > 0;
    const langSysBlocks: Uint8Array[] = [];
    const makeLangSys = (features: number[]): Uint8Array => {
      const unique = [...new Set(features)].sort((a, b) => a - b);
      const lw = new ByteWriter();
      lw.u16(0);
      lw.u16(0xffff);
      lw.u16(unique.length);
      for (const idx of unique) lw.u16(idx);
      return lw.toUint8Array();
    };
    if (hasDefault) langSysBlocks.push(makeLangSys(script.features));
    for (const lang of langs) langSysBlocks.push(makeLangSys(lang.features));

    const sw = new ByteWriter();
    const headerSize = 4 + langs.length * 6;
    sw.u16(hasDefault ? headerSize : 0);
    sw.u16(langs.length);
    const langOffsets: number[] = [];
    for (const lang of langs) {
      sw.tag(lang.tag);
      langOffsets.push(sw.reserve(2));
    }
    let cursor = headerSize;
    if (hasDefault) {
      sw.bytes(langSysBlocks[0]);
      cursor += langSysBlocks[0].length;
    }
    langs.forEach((_, i) => {
      sw.patchU16(langOffsets[i], cursor);
      sw.bytes(langSysBlocks[hasDefault ? i + 1 : i]);
      cursor += langSysBlocks[hasDefault ? i + 1 : i].length;
    });
    return sw.toUint8Array();
  });

  const w = new ByteWriter();
  w.u16(sorted.length);
  const offsets: number[] = [];
  for (const script of sorted) {
    w.tag(script.tag);
    offsets.push(w.reserve(2));
  }
  scriptBlocks.forEach((block, i) => {
    w.patchU16(offsets[i], w.length);
    w.bytes(block);
  });
  return w.toUint8Array();
}

function serializeFeatureList(features: Array<{ tag: string; lookups: number[] }>): Uint8Array {
  const w = new ByteWriter();
  w.u16(features.length);
  const offsets: number[] = [];
  for (const feature of features) {
    w.tag(feature.tag);
    offsets.push(w.reserve(2));
  }
  features.forEach((feature, i) => {
    w.patchU16(offsets[i], w.length);
    const unique = [...new Set(feature.lookups)].sort((a, b) => a - b);
    w.u16(0);
    w.u16(unique.length);
    for (const li of unique) w.u16(li);
  });
  return w.toUint8Array();
}

function serializeLookupList(lookups: Uint8Array[]): Uint8Array {
  const w = new ByteWriter();
  w.u16(lookups.length);
  const offsets: number[] = [];
  for (let i = 0; i < lookups.length; i += 1) offsets.push(w.reserve(2));
  lookups.forEach((lookup, i) => {
    w.align(2);
    w.patchU16(offsets[i], w.length);
    w.bytes(lookup);
  });
  return w.toUint8Array();
}

function compileLayoutTable(
  featureDefs: Array<{ tag: string; lookups: number[] }>,
  lookups: Uint8Array[],
  scriptTags: Map<string, { defaults: Set<string>; langs: Map<string, Set<string>> }>,
): { bytes: Uint8Array; featureTags: string[]; scripts: string[] } | null {
  if (featureDefs.length === 0) return null;
  const order = featureDefs.map((_, i) => i).sort((a, b) => featureDefs[a].tag.localeCompare(featureDefs[b].tag) || a - b);
  const sortedFeatures = order.map((i) => featureDefs[i]);
  const featureIndexByTag = new Map<string, number>();
  sortedFeatures.forEach((f, i) => featureIndexByTag.set(f.tag, i));

  const resolvedScripts: ResolvedScript[] = [];
  for (const [tag, def] of scriptTags) {
    const defaults = [...new Set([...def.defaults].map((t) => featureIndexByTag.get(t)).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
    const langs: Array<{ tag: string; features: number[] }> = [];
    for (const [langTag, extra] of def.langs) {
      const all = [...new Set([...def.defaults, ...extra].map((t) => featureIndexByTag.get(t)).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
      if (all.length) langs.push({ tag: langTag, features: all });
    }
    if (defaults.length || langs.length) resolvedScripts.push({ tag, features: defaults, langs });
  }
  if (!resolvedScripts.some((s) => s.features.length || s.langs.length)) return null;

  const scriptList = serializeScriptList(resolvedScripts);
  const featureList = serializeFeatureList(sortedFeatures);
  const lookupList = serializeLookupList(lookups);
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(10);
  w.u16(10 + scriptList.length);
  w.u16(10 + scriptList.length + featureList.length);
  w.bytes(scriptList);
  w.bytes(featureList);
  w.bytes(lookupList);
  return {
    bytes: w.toUint8Array(),
    featureTags: sortedFeatures.map((f) => f.tag),
    scripts: resolvedScripts.map((s) => s.tag),
  };
}

/* ------------------------------------------------------------------ */
/* Legacy kern and GDEF                                               */
/* ------------------------------------------------------------------ */

function buildLegacyKernTable(pairs: KerningPair[]): Uint8Array | undefined {
  const dedup = new Map<string, KerningPair>();
  for (const p of pairs) {
    if (!p.value) continue;
    dedup.set(`${p.left}:${p.right}`, p);
  }
  const list = [...dedup.values()].sort((a, b) => a.left - b.left || a.right - b.right || 0);
  if (!list.length) return undefined;
  const n = list.length;
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= n) entrySelector += 1;
  const searchRange = 2 ** entrySelector * 6;
  const rangeShift = n * 6 - searchRange;

  const w = new ByteWriter();
  w.u16(0); // version
  w.u16(1); // nTables
  w.u16(0); // subtable version
  w.u16(14 + n * 6);
  w.u16(0x0001); // horizontal, format 0
  w.u16(n);
  w.u16(searchRange);
  w.u16(entrySelector);
  w.u16(rangeShift);
  for (const p of list) {
    w.u32(((p.left & 0xffff) << 16) | (p.right & 0xffff));
    w.i16(Math.max(-32768, Math.min(32767, Math.round(p.value))));
  }
  return w.toUint8Array();
}

function buildGdef(glyphs: FrameGlyph[]): Uint8Array {
  const ranges: Array<{ start: number; end: number; cls: number }> = [];
  for (let gid = 1; gid < glyphs.length; gid += 1) {
    const g = glyphs[gid];
    const cls = g.mark !== "none" ? 3 : g.syntheticKind === "ligature" || g.syntheticKind === "conjunct" ? 2 : 1;
    const last = ranges[ranges.length - 1];
    if (last && last.cls === cls && last.end === gid - 1) last.end = gid;
    else ranges.push({ start: gid, end: gid, cls });
  }
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(12); // GlyphClassDef offset
  w.u16(0);
  w.u16(0);
  w.u16(0);
  if (ranges.length) {
    w.u16(2);
    w.u16(ranges.length);
    for (const r of ranges) {
      w.u16(r.start);
      w.u16(r.end);
      w.u16(r.cls);
    }
  }
  return w.toUint8Array();
}

/* ------------------------------------------------------------------ */
/* Script-group helpers                                               */
/* ------------------------------------------------------------------ */

function scriptGroupForCodePoint(cp: number): string | null {
  if (isArabicScript(cp)) return "arab";
  if (cp >= 0x0590 && cp <= 0x05ff) return "hebr";
  if (cp >= 0x0e00 && cp <= 0x0e7f) return "thai";
  if (cp >= 0x0e80 && cp <= 0x0eff) return "lao";
  if (cp >= 0x0900 && cp <= 0x097f) return "devanagari";
  if (cp >= 0x1cd0 && cp <= 0x1cff) return "devanagari";
  if (cp >= 0xa8e0 && cp <= 0xa8ff) return "devanagari";
  if (cp >= 0x0980 && cp <= 0x09ff) return "bengali";
  if (cp >= 0x0a00 && cp <= 0x0a7f) return "gurmukhi";
  if (cp >= 0x0a80 && cp <= 0x0aff) return "gujarati";
  if (cp >= 0x0b80 && cp <= 0x0bff) return "tamil";
  if (cp >= 0x0c00 && cp <= 0x0c7f) return "telugu";
  if (cp >= 0x0c80 && cp <= 0x0cff) return "kannada";
  if (cp >= 0x0d00 && cp <= 0x0d7f) return "malayalam";
  return null;
}

function gposTagsForGroup(group: string): string[] {
  if (group === "arab") return ["arab"];
  if (group === "hebr") return ["hebr"];
  if (group === "thai") return ["thai"];
  if (group === "lao") return ["lao "];
  return PACK_BY_ID.get(group)?.tags ?? [];
}

/* ------------------------------------------------------------------ */
/* Kerning heuristics                                                 */
/* ------------------------------------------------------------------ */

const KERN_PAIRS: Array<[number, number, number]> = [
  [0x41, 0x56, -60], [0x41, 0x57, -45], [0x41, 0x59, -60], [0x41, 0x54, -50], [0x41, 0x50, -30], [0x41, 0x4a, -20],
  [0x41, 0x76, -25], [0x41, 0x77, -20], [0x41, 0x79, -25],
  [0x46, 0x2e, -45], [0x46, 0x2c, -45], [0x46, 0x41, -30], [0x46, 0x61, -20],
  [0x4c, 0x54, -50], [0x4c, 0x56, -55], [0x4c, 0x57, -40], [0x4c, 0x59, -55],
  [0x50, 0x2e, -70], [0x50, 0x2c, -70], [0x50, 0x41, -40], [0x50, 0x61, -25], [0x50, 0x65, -20], [0x50, 0x6f, -20],
  [0x54, 0x41, -50], [0x54, 0x61, -35], [0x54, 0x65, -35], [0x54, 0x6f, -35], [0x54, 0x72, -15], [0x54, 0x75, -20],
  [0x54, 0x2e, -35], [0x54, 0x2c, -35], [0x54, 0x2d, -30],
  [0x56, 0x41, -55], [0x56, 0x61, -25], [0x56, 0x65, -25], [0x56, 0x6f, -30], [0x56, 0x2e, -55], [0x56, 0x2c, -55],
  [0x57, 0x41, -45], [0x57, 0x61, -20], [0x57, 0x65, -20], [0x57, 0x6f, -20], [0x57, 0x2e, -45], [0x57, 0x2c, -45],
  [0x59, 0x41, -55], [0x59, 0x61, -35], [0x59, 0x65, -35], [0x59, 0x6f, -35], [0x59, 0x75, -20], [0x59, 0x2e, -55],
  [0x59, 0x2c, -55], [0x76, 0x61, -15], [0x76, 0x65, -15], [0x76, 0x6f, -15], [0x77, 0x61, -10], [0x77, 0x65, -10],
  [0x77, 0x6f, -10], [0x79, 0x61, -15], [0x79, 0x65, -15], [0x79, 0x6f, -15], [0x79, 0x2e, -30], [0x79, 0x2c, -30],
  [0x72, 0x2e, -25], [0x72, 0x2c, -25], [0x66, 0x61, -8], [0x66, 0x65, -8], [0x66, 0x6f, -8], [0x6f, 0x76, -12],
  [0x6f, 0x77, -10], [0x6f, 0x79, -12], [0x62, 0x2e, -15], [0x62, 0x2c, -15], [0x4f, 0x2e, -20],
];

/* ------------------------------------------------------------------ */
/* Main layout builder                                                */
/* ------------------------------------------------------------------ */

export function buildLayout(initial: InitialFrame, project: Project): LayoutBuildResult {
  const frame = initial.glyphs;
  const glyphIdByKey = new Map(initial.gidByKey);
  const cmapTargets = new Map(initial.cmapTargets);
  const options = project.options;
  const upm = project.metrics.unitsPerEm || 1000;

  const gidOf = (cp: number, form: Parameters<typeof glyphKey>[1] = "base"): number | undefined => glyphIdByKey.get(glyphKey(cp, form));
  const gidBase = (cp: number): number | undefined => glyphIdByKey.get(glyphKey(cp, "base"));
  const ink = (gid: number | undefined): boolean => gid !== undefined && hasInk(frame[gid]);
  const addGlyph = (g: FrameGlyph): number => {
    const gid = frame.length;
    frame.push(g);
    return gid;
  };

  const packCaptured = new Map<string, boolean>();
  for (const packId of project.packs) {
    let captured = false;
    for (const set of setsForPack(packId)) {
      if (set.cps.some((cp) => initial.capturedCodePoints.has(cp))) {
        captured = true;
        break;
      }
    }
    packCaptured.set(packId, captured);
  }

  // Collectors ------------------------------------------------------------
  const gsubLookups: Uint8Array[] = [];
  const gposLookups: Uint8Array[] = [];
  const gsubFeatureDefs: Array<{ tag: string; lookups: number[] }> = [];
  const gposFeatureDefs: Array<{ tag: string; lookups: number[] }> = [];
  const gsubFeatureIndex = new Map<string, number>();
  const gposFeatureIndex = new Map<string, number>();
  const gsubScripts = new Map<string, { defaults: Set<string>; langs: Map<string, Set<string>> }>();
  const gposScripts = new Map<string, { defaults: Set<string>; langs: Map<string, Set<string>> }>();
  const presentByScript: Record<string, { gsub: Set<string>; gpos: Set<string> }> = {};

  const ensurePresent = (tag: string): { gsub: Set<string>; gpos: Set<string> } => {
    if (!presentByScript[tag]) presentByScript[tag] = { gsub: new Set(), gpos: new Set() };
    return presentByScript[tag];
  };
  const addGsubFeature = (tag: string, lookup: Uint8Array | null): number => {
    let idx = gsubFeatureIndex.get(tag);
    if (idx === undefined) {
      idx = gsubFeatureDefs.length;
      gsubFeatureDefs.push({ tag, lookups: [] });
      gsubFeatureIndex.set(tag, idx);
    }
    if (lookup) {
      const li = gsubLookups.length;
      gsubLookups.push(lookup);
      gsubFeatureDefs[idx].lookups.push(li);
    }
    return idx;
  };
  const addGposFeature = (tag: string, lookups: Uint8Array[]): number => {
    let idx = gposFeatureIndex.get(tag);
    if (idx === undefined) {
      idx = gposFeatureDefs.length;
      gposFeatureDefs.push({ tag, lookups: [] });
      gposFeatureIndex.set(tag, idx);
    }
    for (const lookup of lookups) {
      gposFeatureDefs[idx].lookups.push(gposLookups.length);
      gposLookups.push(lookup);
    }
    return idx;
  };
  const addScriptFeature = (
    map: Map<string, { defaults: Set<string>; langs: Map<string, Set<string>> }>,
    table: "gsub" | "gpos",
    scriptTag: string,
    featureTag: string,
    langTag?: string,
  ): void => {
    let def = map.get(scriptTag);
    if (!def) {
      def = { defaults: new Set(), langs: new Map() };
      map.set(scriptTag, def);
    }
    if (langTag) {
      const set = def.langs.get(langTag) ?? new Set<string>();
      set.add(featureTag);
      def.langs.set(langTag, set);
    } else {
      def.defaults.add(featureTag);
    }
    const pres = ensurePresent(scriptTag);
    if (table === "gsub") pres.gsub.add(featureTag);
    else pres.gpos.add(featureTag);
  };

  const syntheticNames = new Set<string>();
  const uniqueSyntheticName = (base: string): string => {
    let name = base;
    let i = 1;
    while (syntheticNames.has(name) || frame.some((g) => g.name === name)) {
      name = `${base}_${i}`;
      i += 1;
    }
    syntheticNames.add(name);
    return name;
  };

  let ligatureCount = 0;
  let halfFormCount = 0;
  let conjunctCount = 0;

  /* ---------------- Arabic script: joining forms + lam-alef ---------------- */
  {
    const arabLetterCps = new Set<number>();
    for (const g of initial.glyphs) {
      if (g.codePoint === undefined || !g.form) continue;
      if (!isArabicScript(g.codePoint)) continue;
      if (g.form === "isol" || g.form === "init" || g.form === "medi" || g.form === "fina") arabLetterCps.add(g.codePoint);
    }
    const isolPairs: Array<[number, number]> = [];
    const initPairs: Array<[number, number]> = [];
    const mediPairs: Array<[number, number]> = [];
    const finaPairs: Array<[number, number]> = [];
    let anyArabicInk = false;

    for (const cp of [...arabLetterCps].sort((a, b) => a - b)) {
      const isol = gidOf(cp, "isol");
      if (!ink(isol)) continue;
      anyArabicInk = true;
      // cmap points at the isolated form, so joining lookups take isol as input.
      isolPairs.push([isol!, isol!]);
      const join = joinTypeOf(cp);
      if (join === "dual") {
        const init = gidOf(cp, "init");
        const medi = gidOf(cp, "medi");
        if (ink(init)) initPairs.push([isol!, init!]);
        if (ink(medi)) mediPairs.push([isol!, medi!]);
      }
      if (join === "dual" || join === "right") {
        const fina = gidOf(cp, "fina");
        if (ink(fina)) finaPairs.push([isol!, fina!]);
      }
    }

    // Harakat and other Arabic marks still count as Arabic-script coverage.
    for (const g of initial.glyphs) {
      if (g.codePoint !== undefined && g.mark !== "none" && hasInk(g) && scriptGroupForCodePoint(g.codePoint) === "arab") anyArabicInk = true;
    }
    // Captured but empty Arabic glyphs should still get the script registered if
    // there is any ink in the font; otherwise the font would claim script support
    // with no way to display it.
    if (!anyArabicInk) {
      // no-op: no Arabic layout features are generated
    } else {
      const used: string[] = [];
      if (isolPairs.length) {
        addGsubFeature("isol", buildSingleSubLookup(isolPairs));
        used.push("isol");
      }
      if (finaPairs.length) {
        addGsubFeature("fina", buildSingleSubLookup(finaPairs));
        used.push("fina");
      }
      if (mediPairs.length) {
        addGsubFeature("medi", buildSingleSubLookup(mediPairs));
        used.push("medi");
      }
      if (initPairs.length) {
        addGsubFeature("init", buildSingleSubLookup(initPairs));
        used.push("init");
      }

      // rlig: lam-alef ligatures are formed from the already-shaped joining forms.
      const lam = 0x0644;
      const alefCps = [0x0622, 0x0623, 0x0625, 0x0627, 0x0671];
      const rays: LigatureRule[] = [];
      for (const lamForm of ["init", "medi"] as const) {
        const lamGid = gidOf(lam, lamForm);
        if (!ink(lamGid)) continue;
        const lamGlyph = frame[lamGid!];
        for (const alefCp of alefCps) {
          const alefGid = gidOf(alefCp, "fina");
          if (!ink(alefGid)) continue;
          const alefGlyph = frame[alefGid!];
          const ligGid = addGlyph({
            name: uniqueSyntheticName(`rlig_lam_alef_${lamForm}_${hex(alefCp)}`),
            advanceWidth: lamGlyph.advanceWidth + alefGlyph.advanceWidth,
            contours: [
              ...lamGlyph.contours.map((p) => p.map(([x, y]) => [x, y] as [number, number])),
              ...transformPolygons(alefGlyph.contours, { dx: lamGlyph.advanceWidth, dy: 0 }),
            ],
            mark: "none",
            syntheticKind: "ligature",
            scriptGroup: "arab",
          });
          syntheticNames.add(frame[ligGid].name);
          rays.push({ components: [lamGid!, alefGid!], glyph: ligGid });
          ligatureCount += 1;
        }
      }
      if (rays.length) {
        addGsubFeature("rlig", buildLigatureTable(rays));
        used.push("rlig");
      }
      // calt is registered as an explicit feature for the Arabic script. The
      // current studio does not synthesize any optional contextual alternates,
      // so this feature intentionally has zero lookups (documented in the UI).
      addGsubFeature("calt", null);
      used.push("calt");

      for (const tag of ["arab"]) {
        for (const f of used) addScriptFeature(gsubScripts, "gsub", tag, f);
        for (const lang of ["FAR ", "URD ", "PSH "]) {
          for (const f of used) addScriptFeature(gsubScripts, "gsub", tag, f, lang);
        }
      }
    }
  }

  /* ---------------- Latin ligatures (liga) ---------------- */
  {
    const f = gidBase(0x66);
    const i = gidBase(0x69);
    const l = gidBase(0x6c);
    if (options.autoLigatures) {
      const allSequences: Array<{ key: string; gids: number[] }> = [
        { key: "fi", gids: [f!, i!] },
        { key: "fl", gids: [f!, l!] },
        { key: "ff", gids: [f!, f!] },
        { key: "ffi", gids: [f!, f!, i!] },
        { key: "ffl", gids: [f!, f!, l!] },
      ];
      const sequences = allSequences.filter((seq) => seq.gids.every((g) => ink(g)));
      const rules: LigatureRule[] = [];
      for (const seq of sequences) {
        const parts = seq.gids.map((gid, idx) => ({ glyph: frame[gid], shift: seq.gids.slice(0, idx).reduce((s, g) => s + frame[g].advanceWidth, 0) }));
        const contours: Poly[] = [];
        for (const part of parts) contours.push(...transformPolygons(part.glyph.contours, { dx: part.shift, dy: 0 }));
        const gid = addGlyph({
          name: uniqueSyntheticName(`liga_${seq.key}`),
          advanceWidth: seq.gids.reduce((s, g) => s + frame[g].advanceWidth, 0),
          contours,
          mark: "none",
          syntheticKind: "ligature",
        });
        syntheticNames.add(frame[gid].name);
        rules.push({ components: seq.gids, glyph: gid });
        ligatureCount += 1;
      }
      if (rules.length) {
        addGsubFeature("liga", buildLigatureTable(rules));
        addScriptFeature(gsubScripts, "gsub", "latn", "liga");
        addScriptFeature(gsubScripts, "gsub", "DFLT", "liga");
      }
    }
  }

  /* ---------------- Romanian locl alternates ---------------- */
  {
    // Romanian uses comma-below ș/ț; legacy Moldovan/Turkish encodings use cedilla.
    // When both variants are drawn, locl ROM maps the cedilla code points to the
    // comma-below glyphs. Turkish and Serbian rely on Unicode's own variant
    // letters; the studio does not invent localized glyph designs.
    const pairsCedillaToComma: Array<[number, number]> = [
      [0x015e, 0x0218],
      [0x015f, 0x0219],
      [0x0162, 0x021a],
      [0x0163, 0x021b],
    ];
    const rules = pairsCedillaToComma
      .map(([from, to]) => ({ from: gidBase(from), to: gidBase(to) }))
      .filter((p) => ink(p.from) && ink(p.to)) as Array<{ from: number; to: number }>;
    if (rules.length) {
      addGsubFeature("locl", buildSingleSubLookup(rules.map((r) => [r.from, r.to])));
      addScriptFeature(gsubScripts, "gsub", "latn", "locl", "ROM ");
    }
  }

  /* ---------------- Indic: half forms, curated conjuncts, nukta ---------------- */
  {
    const indicHalfRules: LigatureRule[] = [];
    const indicAkhnRules: LigatureRule[] = [];
    const indicNuktRules: LigatureRule[] = [];
    const contributedByPack = new Map<string, Set<string>>();

    if (options.autoConjuncts) {
      for (const packId of project.packs) {
        const meta = INDIC_META[packId];
        if (!meta) continue;
        const pack = getPack(packId);
        if (!pack) continue;
        const startHalf = indicHalfRules.length;
        const startAkhn = indicAkhnRules.length;
        const startNukt = indicNuktRules.length;
        const virama = gidBase(meta.virama);
        const halfByCp = new Map<number, number>();
        const consGids = new Map<number, number>();

        // Half forms and akhn ligatures need the virama; nukta composition does not,
        // so it is handled in its own guarded block below.
        if (!ink(virama)) {
          const nuktaOnly = gidBase(meta.nukta);
          if (ink(nuktaOnly)) {
            for (const [composedCp, [baseCp]] of Object.entries(meta.nuktaMap)) {
              const composed = gidBase(Number(composedCp));
              const base = gidBase(baseCp);
              if (ink(composed) && ink(base)) indicNuktRules.push({ components: [base!, nuktaOnly!], glyph: composed! });
            }
          }
          if (indicNuktRules.length > startNukt) contributedByPack.set(packId, new Set(["nukt"]));
          continue;
        }
        const viramaGid = virama!;

        for (const [a, b] of meta.consonants) {
          for (let cp = a; cp <= b; cp += 1) {
            if (!isDrawableCodePoint(cp)) continue;
            const gid = gidBase(cp);
            if (!ink(gid)) continue;
            const cg = frame[gid!];
            consGids.set(cp, gid!);
            const halfAdvance = Math.max(120, Math.round(cg.advanceWidth * 0.78));
            const halfContours = transformPolygons(cg.contours, { sx: 0.82, sy: 0.6, pivotX: 0, pivotY: 0 });
            const halfGid = addGlyph({
              name: uniqueSyntheticName(`half_${packId}_${hex(cp)}`),
              advanceWidth: halfAdvance,
              contours: halfContours,
              mark: "none",
              syntheticKind: "ligature",
              scriptGroup: packId,
            });
            syntheticNames.add(frame[halfGid].name);
            halfByCp.set(cp, halfGid);
            indicHalfRules.push({ components: [gid!, viramaGid], glyph: halfGid });
            halfFormCount += 1;
          }
        }

        // Curated akhn ligatures: half(C1) placed before the full C2 form.
        for (const [c1, c2] of meta.common) {
          const halfGid = halfByCp.get(c1);
          const secondGid = consGids.get(c2);
          if (halfGid === undefined || secondGid === undefined) continue;
          const halfGlyph = frame[halfGid];
          const secondGlyph = frame[secondGid];
          const ligGid = addGlyph({
            name: uniqueSyntheticName(`akhn_${packId}_${hex(c1)}_${hex(c2)}`),
            advanceWidth: halfGlyph.advanceWidth + secondGlyph.advanceWidth,
            contours: [
              ...halfGlyph.contours.map((p) => p.map(([x, y]) => [x, y] as [number, number])),
              ...transformPolygons(secondGlyph.contours, { dx: halfGlyph.advanceWidth, dy: 0 }),
            ],
            mark: "none",
            syntheticKind: "conjunct",
            scriptGroup: packId,
          });
          syntheticNames.add(frame[ligGid].name);
          indicAkhnRules.push({ components: [consGids.get(c1)!, viramaGid, secondGid], glyph: ligGid });
          conjunctCount += 1;
        }

        // Nukta composition: consonant + nukta -> precomposed letter.
        const nuktaGid = gidBase(meta.nukta);
        if (ink(nuktaGid)) {
          for (const [composedCp, [baseCp]] of Object.entries(meta.nuktaMap)) {
            const composed = gidBase(Number(composedCp));
            const base = gidBase(baseCp);
            if (ink(composed) && ink(base)) {
              indicNuktRules.push({ components: [base!, nuktaGid!], glyph: composed! });
            }
          }
        }

        const added = new Set<string>();
        if (indicHalfRules.length > startHalf) added.add("half");
        if (indicAkhnRules.length > startAkhn) added.add("akhn");
        if (indicNuktRules.length > startNukt) added.add("nukt");
        if (added.size) contributedByPack.set(packId, added);
      }
    }

    const usedTags: string[] = [];
    if (indicNuktRules.length) {
      addGsubFeature("nukt", buildLigatureTable(indicNuktRules));
      usedTags.push("nukt");
    }
    if (indicAkhnRules.length) {
      addGsubFeature("akhn", buildLigatureTable(indicAkhnRules));
      usedTags.push("akhn");
    }
    if (indicHalfRules.length) {
      addGsubFeature("half", buildLigatureTable(indicHalfRules));
      usedTags.push("half");
    }
    for (const [packId, tagSet] of contributedByPack) {
      const pack = getPack(packId);
      if (!pack) continue;
      for (const scriptTag of pack.tags) {
        for (const f of usedTags) {
          if (!tagSet.has(f)) continue;
          // Only feature tags that the pack actually contributed are exposed to
          // its script records. The lookup itself may contain rules from other
          // scripts too, which never match these glyph IDs.
          addScriptFeature(gsubScripts, "gsub", scriptTag, f);
        }
      }
    }
  }

  /* ---------------- GPOS kerning ---------------- */
  const kernPairs: KerningPair[] = [];
  if (options.autoKerning) {
    const seen = new Set<string>();
    for (const [lc, rc, value] of KERN_PAIRS) {
      const left = gidBase(lc);
      const right = gidBase(rc);
      if (!ink(left) || !ink(right)) continue;
      const key = `${left}:${right}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const scaled = Math.round((value * upm) / 1000);
      if (scaled) kernPairs.push({ left: left!, right: right!, value: scaled });
    }
    if (kernPairs.length) {
      const lookup = buildPairPosLookup(kernPairs.map((p) => ({ left: p.left, right: p.right, value: p.value })));
      addGposFeature("kern", [lookup]);
      addScriptFeature(gposScripts, "gpos", "latn", "kern");
      addScriptFeature(gposScripts, "gpos", "DFLT", "kern");
    }
  }

  /* ---------------- GPOS mark-to-base ---------------- */
  let markCount = 0;
  let baseCount = 0;
  {
    interface GroupData {
      marks: MarkRecord[];
      bases: Map<number, BaseRecord>;
    }
    const groups = new Map<string, GroupData>();
    const getGroup = (group: string): GroupData => {
      let g = groups.get(group);
      if (!g) {
        g = { marks: [], bases: new Map() };
        groups.set(group, g);
      }
      return g;
    };

    if (options.autoMarks) {
      for (let gid = 1; gid < frame.length; gid += 1) {
        const g = frame[gid];
        if (!hasInk(g)) continue;
        const group = g.scriptGroup ?? (g.codePoint !== undefined ? scriptGroupForCodePoint(g.codePoint) : null);
        if (!group) continue;
        const bbox = bboxOfPolygons(g.contours);
        if (!bbox) continue;
        if (g.mark !== "none") {
          const centerX = (bbox.xMin + bbox.xMax) / 2;
          const anchor: [number, number] = g.mark === "above" ? [centerX, bbox.yMin] : [centerX, bbox.yMax];
          getGroup(group).marks.push({ glyph: gid, cls: g.mark === "above" ? 0 : 1, anchor });
          markCount += 1;
          continue;
        }
        if (g.spacingMark) continue; // spacing marks behave as bases, but attaching to them is not required
        const advance = g.advanceWidth;
        const base: BaseRecord = {
          glyph: gid,
          above: [advance / 2, bbox.yMax],
          below: [advance / 2, bbox.yMin],
        };
        getGroup(group).bases.set(gid, base);
        void baseCount;
      }
    }

    const markLookups: Uint8Array[] = [];
    const markGroups: Array<{ group: string; lookup: Uint8Array }> = [];
    for (const [group, data] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      const bases = [...data.bases.values()];
      if (!data.marks.length || !bases.length) continue;
      const basesWithAnchors = bases.filter((b) => frame[b.glyph].advanceWidth >= 0);
      const lookup = buildMarkBaseLookup(data.marks, basesWithAnchors);
      markLookups.push(lookup);
      markGroups.push({ group, lookup });
      baseCount += basesWithAnchors.length;
    }
    if (markLookups.length) {
      addGposFeature("mark", markLookups);
      for (const { group } of markGroups) {
        for (const scriptTag of gposTagsForGroup(group)) {
          if (!scriptTag) continue;
          addScriptFeature(gposScripts, "gpos", scriptTag, "mark");
        }
      }
      // Arabic marks are also available to all Arabic-script language systems.
      if (markGroups.some((g) => g.group === "arab")) {
        for (const lang of ["FAR ", "URD ", "PSH "]) addScriptFeature(gposScripts, "gpos", "arab", "mark", lang);
      }
    }
  }

  /* ---------------- GPOS pairing feature is added before mark; compile ---------------- */
  const gsubCompiled = compileLayoutTable(gsubFeatureDefs, gsubLookups, gsubScripts);
  const gposCompiled = compileLayoutTable(gposFeatureDefs, gposLookups, gposScripts);

  /* ---------------- Missing feature evaluation ---------------- */
  const missingFeatures: MissingFeature[] = [];
  const exists = (table: "GSUB" | "GPOS", tag: string, feature: string): boolean => {
    const pres = presentByScript[tag];
    if (!pres) return false;
    return table === "GSUB" ? pres.gsub.has(feature) : pres.gpos.has(feature);
  };
  for (const packId of project.packs) {
    if (!packCaptured.get(packId)) continue;
    const contract = contractForPack(packId);
    if (!contract) continue;
    for (const req of contract.required) {
      if (req.conditional && !options[req.conditional]) continue;
      // Multi-tag scripts must have the feature registered for every tag that
      // belongs to the pack.
      const missingTag = contract.tags.find((tag) => !exists(req.table, tag, req.feature));
      if (missingTag) {
        missingFeatures.push({
          packId,
          scriptTag: missingTag,
          table: req.table,
          feature: req.feature,
          hint: req.hint,
          optional: req.optional,
        });
      }
    }
  }

  const gsubFeatures = gsubCompiled?.featureTags ?? [];
  const gposFeatures = gposCompiled?.featureTags ?? [];
  const presentRecord: Record<string, { gsub: string[]; gpos: string[] }> = {};
  for (const [tag, val] of Object.entries(presentByScript)) {
    presentRecord[tag] = { gsub: [...val.gsub].sort(), gpos: [...val.gpos].sort() };
  }

  return {
    glyphs: frame,
    cmapTargets,
    glyphIdByKey,
    gsub: gsubCompiled?.bytes,
    gpos: gposCompiled?.bytes,
    gdef: buildGdef(frame),
    kern: buildLegacyKernTable(kernPairs),
    gsubFeatures,
    gposFeatures,
    gsubScripts: gsubCompiled?.scripts ?? [],
    gposScripts: gposCompiled?.scripts ?? [],
    presentByScript: presentRecord,
    kernPairs,
    missingFeatures,
    syntheticCount: frame.length - initial.glyphs.length,
    stats: {
      glyphCount: frame.length,
      cmapCount: cmapTargets.size,
      ligatureCount,
      halfFormCount,
      conjunctCount,
      markCount,
      baseCount,
    },
  };
}

