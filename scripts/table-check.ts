import { buildFont } from "../src/lib/fontBuilder";
import { parseSfnt, readU16, readU32 } from "../src/lib/sfnt";
import { glyphKey } from "../src/lib/unicode";
import type { GlyphData, Project } from "../src/types";

const project: Project = {
  meta: { familyName: "Table Check", styleName: "Regular", version: "1.0", designer: "", license: "", description: "" },
  metrics: { unitsPerEm: 1000, ascender: 800, descender: -200, xHeight: 500, capHeight: 700 },
  packs: ["latin"],
  customChars: [],
  options: { autoLigatures: true, autoConjuncts: true, autoKerning: true, autoMarks: true, inkWidth: 46, pressure: false },
};
const glyphs: Record<string, GlyphData> = {};
for (const cp of [65, 66]) {
  glyphs[glyphKey(cp)] = { key: glyphKey(cp), codePoint: cp, form: "base", strokes: [{ id: "s", points: [{ x: 100, y: 0 }, { x: 100, y: 600 }, { x: 400, y: 600 }, { x: 400, y: 0 }] }], advanceWidth: 600, status: "complete", source: "hand", updatedAt: 0 };
}
const res = buildFont(project, glyphs, { ttf: true, otf: true, woff: true });
const parsed = parseSfnt(res.ttf);
const expect: Record<string, number | undefined> = { head: 54, hhea: 36, maxp: 32, "OS/2": 96, post: 32 };
for (const [tag, len] of Object.entries(expect)) {
  const data = parsed.tables.get(tag)!;
  console.log(tag, "len", data.length, len !== undefined && data.length !== len ? `EXPECTED ${len}` : "ok");
}
const head = parsed.tables.get("head")!;
console.log("head magic", readU32(head, 12).toString(16), "upem", readU16(head, 18), "locaFormat", readU16(head, 50));
const maxp = parsed.tables.get("maxp")!;
console.log("numGlyphs", readU16(maxp, 4));
const hhea = parsed.tables.get("hhea")!;
console.log("numberOfHMetrics", readU16(hhea, 34), "table len", hhea.length);
const cmap = parsed.tables.get("cmap")!;
console.log("cmap numTables", readU16(cmap, 2), "len", cmap.length);
console.log("tables", res.tables.join(", "));
console.log("otf tables", res.otf ? [...parseSfnt(res.otf).tables.keys()].sort().join(", ") : "none");
