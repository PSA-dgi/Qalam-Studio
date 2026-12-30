import * as opentype from "opentype.js";
import * as fontkit from "fontkit";
import * as hb from "harfbuzzjs";
import { buildFont } from "../src/lib/fontBuilder";
import { glyphKey } from "../src/lib/unicode";
import { requiredForms } from "../src/lib/unicode";
import type { GlyphData, Project, Stroke } from "../src/types";

const project = (packs: string[], extra: Partial<Project> = {}): Project => ({
  meta: { familyName: "Smoke Hand", styleName: "Regular", version: "1.000", designer: "Tester", license: "MIT", description: "Smoke" },
  metrics: { unitsPerEm: 1000, ascender: 850, descender: -250, xHeight: 500, capHeight: 700 },
  packs,
  customChars: [],
  options: { autoLigatures: true, autoConjuncts: true, autoKerning: true, autoMarks: true, inkWidth: 46, pressure: false },
  ...extra,
});

function boxStrokes(advance: number, mark = false): Stroke[] {
  if (mark) {
    const stroke: Stroke = { id: "m", points: [{ x: 180, y: 60 }, { x: 300, y: 140 }, { x: 420, y: 60 }, { x: 300, y: 100 }, { x: 180, y: 60 }] };
    return [stroke];
  }
  const s1: Stroke = { id: "a", points: [{ x: 70, y: 40 }, { x: 70, y: 660 }, { x: Math.max(120, advance - 70), y: 660 }] };
  const s2: Stroke = { id: "b", points: [{ x: 100, y: 250 }, { x: Math.max(140, advance - 100), y: 250 }, { x: 100, y: 250 }] };
  return [s1, s2];
}

function glyphFor(cp: number, form: any, advance: number, mark = false): GlyphData {
  return { key: glyphKey(cp, form), codePoint: cp, form, strokes: boxStrokes(advance, mark), advanceWidth: form === "isol" && advance ? advance : advance, status: "complete", source: "hand", updatedAt: 0 };
}

function addChars(glyphs: Record<string, GlyphData>, chars: string, adv = 520, mark = false) {
  for (const c of [...chars]) {
    const cp = c.codePointAt(0)!;
    const forms = requiredForms(cp);
    for (const form of forms) {
      const a = form === "init" ? 260 : form === "medi" ? 300 : form === "fina" ? 400 : mark ? 0 : adv;
      glyphs[glyphKey(cp, form)] = glyphFor(cp, form, a, mark || cp === 0x94d || cp === 0x93c);
    }
  }
}

async function shape(fontBytes: Uint8Array, text: string) {
  const hbFont = new hb.Font(new hb.Face(new hb.Blob(fontBytes.buffer as ArrayBuffer)));
  const buffer = new hb.Buffer();
  buffer.addText(text);
  buffer.guessSegmentProperties();
  hb.shape(hbFont, buffer);
  return buffer.getGlyphInfos().map((g, i) => ({ gid: g.codepoint, cluster: g.cluster, pos: buffer.getGlyphPositions()[i] }));
}

async function main() {
  // --- Latin
  {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "office AV", 480);
    const res = buildFont(project(["latin"]), glyphs, { ttf: true, otf: true, woff: true });
    console.log("LATIN formats", res.formats, "glyphs", res.glyphCount, "cmap", res.cmapCount, "errors", res.errors, "features", res.layout.gsubFeatures, res.layout.gposFeatures, "kern", res.layout.kernPairs.length, "missing", res.layout.missingFeatures.map(m => m.feature));
    let ot;
    try { ot = opentype.parse(res.ttf.buffer.slice(res.ttf.byteOffset, res.ttf.byteOffset + res.ttf.byteLength) as ArrayBuffer); console.log("opentype parsed", ot.glyphs.length, "advance A", ot.charToGlyph("A").advanceWidth); } catch (e) { console.log("opentype parse error", String(e)); }
    try { const fk: any = fontkit.create(res.ttf); console.log("fontkit units", fk.unitsPerEm, "glyphs", fk.numGlyphs, "hasGlyphForCodePoint ع", fk.hasGlyphForCodePoint(0x639)); const run = fk.layout("office AV"); console.log("fontkit run", run.glyphs.map((g: any) => g.name).join(" | "), run.positions.map((p: any) => Math.round(p.xAdvance)).join(",")); } catch (e) { console.log("fontkit error", String(e)); }
    const shaped = await shape(res.ttf, "office AV");
    console.log("HB latin", shaped.map(s => `${res.layout.glyphs[s.gid].name}@${s.pos.xAdvance}`).join(" | "));
    if (res.otf) { try { const fk = fontkit.create(res.otf); console.log("OTF fontkit glyphs", fk.numGlyphs, "GSUB?", Boolean(fk.GSUB)); } catch (e) { console.log("OTF parse error", String(e)); } }
    if (res.woff) { try { const fk = fontkit.create(res.woff as any, "woff"); console.log("WOFF parse glyphs", fk.numGlyphs); } catch (e) { console.log("WOFF parse err", String(e)); } }
  }
  // --- Persian
  {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "سلامدنیاکتبخهرانم‌پچژگ‌یک", 460);
    addChars(glyphs, "َُِّْ", 0, true);
    const res = buildFont(project(["arabic"]), glyphs, { ttf: true });
    console.log("ARABIC glyphs", res.glyphCount, "features", res.layout.gsubFeatures, res.layout.gposFeatures, "scripts", res.layout.gsubScripts, "synth", res.layout.stats, "missing", res.layout.missingFeatures.map(m => `${m.table}:${m.feature}`));
    for (const text of ["سلام", "سلام دنیا", "کتابخانه", "سلام دنیا کتابخانه"]) {
      const shaped = await shape(res.ttf, text);
      console.log("HB fa", text, "→", shaped.map(s => `${res.layout.glyphs[s.gid].name}@${Math.round(s.pos.xAdvance)}`).join(" | "));
    }
    let fk: any; try { fk = fontkit.create(res.ttf); const run = fk.layout("سلام دنیا"); console.log("fontkit fa", run.glyphs.map((g: any) => g.name).join(" | "), "dir", run.direction); } catch (e) { console.log("fontkit fa error", String(e)); }
  }
  // --- Devanagari
  {
    const glyphs: Record<string, GlyphData> = {};
    addChars(glyphs, "नमस्तेरक", 520);
    addChars(glyphs, "्", 0, true);
    addChars(glyphs, "े", 0, true);
    const res = buildFont(project(["devanagari"]), glyphs, { ttf: true });
    console.log("DEVA glyphs", res.glyphCount, "features", res.layout.gsubFeatures, res.layout.gposFeatures, "scripts", res.layout.gsubScripts, res.layout.gposScripts, "synth", res.layout.stats, "missing", res.layout.missingFeatures.map(m => `${m.table}:${m.feature}`));
    for (const text of ["नमस्ते", "स्ते", "रक"]) {
      const shaped = await shape(res.ttf, text);
      console.log("HB deva", text, "→", shaped.map(s => `${res.layout.glyphs[s.gid].name}@${Math.round(s.pos.xAdvance)},${Math.round(s.pos.xOffset)},${Math.round(s.pos.yOffset)}`).join(" | "));
    }
  }
}
main().catch((e) => { console.error("SMOKE FAILED", e); process.exit(1); });
