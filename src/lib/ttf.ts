import type { FrameGlyph, KerningPair, Poly, Project } from "../types";
import type { LayoutBuildResult } from "./layout";
import { ByteWriter, SFNT_TRUE_TYPE, buildSfnt, concatBytes, pad4, tagBytes } from "./sfnt";

export interface GlyphInfo {
  gid: number;
  name: string;
  advanceWidth: number;
  lsb: number;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  pointCount: number;
  contourCount: number;
  glyphBytes: Uint8Array;
}

export interface CoreFontBuild {
  bytes: Uint8Array;
  tables: string[];
  glyphCount: number;
  cmapCount: number;
  mapping: Map<number, number>;
  infos: GlyphInfo[];
}

function cleanContour(poly: Poly, glyphName: string): [number, number][] {
  const pts: [number, number][] = [];
  for (const [x, y] of poly) {
    const rx = Math.round(x);
    const ry = Math.round(y);
    if (!Number.isFinite(rx) || !Number.isFinite(ry)) throw new Error(`Glyph ${glyphName}: non-finite coordinate`);
    if (rx < -32768 || rx > 32767 || ry < -32768 || ry > 32767) {
      throw new Error(`Glyph ${glyphName}: coordinate outside TrueType int16 range (${rx}, ${ry})`);
    }
    const last = pts[pts.length - 1];
    if (!last || last[0] !== rx || last[1] !== ry) pts.push([rx, ry]);
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) pts.pop();
  }
  return pts;
}

function encodeSimpleGlyph(glyph: FrameGlyph, gid: number): GlyphInfo {
  const cleaned = glyph.contours
    .map((c) => cleanContour(c, glyph.name || `gid${gid}`))
    .filter((c) => c.length >= 3);
  const points: [number, number][] = [];
  const endPts: number[] = [];
  for (const c of cleaned) {
    points.push(...c);
    endPts.push(points.length - 1);
  }
  let advanceWidth = Math.round(glyph.advanceWidth);
  if (!Number.isFinite(advanceWidth) || advanceWidth < 0 || advanceWidth > 65535) {
    throw new Error(`Glyph ${glyph.name}: invalid advance width ${glyph.advanceWidth}`);
  }
  advanceWidth = Math.max(0, advanceWidth);

  if (!points.length) {
    return {
      gid,
      name: glyph.name,
      advanceWidth,
      lsb: 0,
      xMin: 0,
      yMin: 0,
      xMax: 0,
      yMax: 0,
      pointCount: 0,
      contourCount: 0,
      glyphBytes: new Uint8Array(0),
    };
  }

  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const [x, y] of points) {
    xMin = Math.min(xMin, x);
    yMin = Math.min(yMin, y);
    xMax = Math.max(xMax, x);
    yMax = Math.max(yMax, y);
  }
  if (xMin < -32768 || xMax > 32767 || yMin < -32768 || yMax > 32767) {
    throw new Error(`Glyph ${glyph.name}: bounding box outside int16 range`);
  }
  if (points.length > 65535) throw new Error(`Glyph ${glyph.name}: too many points`);

  const w = new ByteWriter();
  w.i16(cleaned.length);
  w.i16(xMin);
  w.i16(yMin);
  w.i16(xMax);
  w.i16(yMax);
  for (const e of endPts) w.u16(e);
  w.u16(0); // no instructions

  const flags: number[] = [];
  const xBytes: number[] = [];
  const yBytes: number[] = [];
  let prevX = 0;
  let prevY = 0;
  for (const [x, y] of points) {
    let flag = 0x01; // on curve
    const dx = x - prevX;
    const dy = y - prevY;
    prevX = x;
    prevY = y;
    if (dx === 0) flag |= 0x10;
    else if (dx >= -255 && dx <= 255) {
      flag |= 0x02;
      if (dx > 0) flag |= 0x10;
      xBytes.push(Math.abs(dx));
    } else {
      xBytes.push((dx >> 8) & 0xff, dx & 0xff);
    }
    if (dy === 0) flag |= 0x20;
    else if (dy >= -255 && dy <= 255) {
      flag |= 0x04;
      if (dy > 0) flag |= 0x20;
      yBytes.push(Math.abs(dy));
    } else {
      yBytes.push((dy >> 8) & 0xff, dy & 0xff);
    }
    flags.push(flag);
  }
  for (const f of flags) w.u8(f);
  for (const b of xBytes) w.u8(b);
  for (const b of yBytes) w.u8(b);
  const raw = w.toUint8Array();
  const padded = pad4(raw);

  return {
    gid,
    name: glyph.name,
    advanceWidth,
    lsb: xMin,
    xMin,
    yMin,
    xMax,
    yMax,
    pointCount: points.length,
    contourCount: cleaned.length,
    glyphBytes: padded,
  };
}

export function buildCmapTable(mapping: Map<number, number>): Uint8Array {
  const entries = [...mapping.entries()].filter(([cp]) => cp >= 0 && cp <= 0x10ffff && cp !== 0xffff).sort((a, b) => a[0] - b[0]);
  const bmp = entries.filter(([cp]) => cp <= 0xfffe);

  // Segments for format 4: contiguous codepoint runs, each with its own glyphIdArray slice.
  interface Seg { start: number; end: number; gids: number[] }
  const segs: Seg[] = [];
  for (const [cp, gid] of bmp) {
    const last = segs[segs.length - 1];
    if (last && cp === last.end + 1) {
      last.end = cp;
      last.gids.push(gid);
    } else {
      segs.push({ start: cp, end: cp, gids: [gid] });
    }
  }
  const segCount = segs.length + 1;
  const segCountX2 = segCount * 2;
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= segCount) entrySelector += 1;
  const searchRange = 2 ** entrySelector * 2;
  const rangeShift = segCountX2 - searchRange;
  let glyphIdCount = 0;
  const gidStart: number[] = [];
  for (const seg of segs) {
    gidStart.push(glyphIdCount);
    glyphIdCount += seg.gids.length;
  }
  const fmt4Length = 16 + segCount * 8 + glyphIdCount * 2;
  if (fmt4Length > 65535) throw new Error("cmap format 4 subtable exceeds 65535 bytes");
  const f4 = new ByteWriter();
  f4.u16(4);
  f4.u16(fmt4Length);
  f4.u16(0);
  f4.u16(segCountX2);
  f4.u16(searchRange);
  f4.u16(entrySelector);
  f4.u16(rangeShift);
  for (const seg of segs) f4.u16(seg.end);
  f4.u16(0xffff);
  f4.u16(0); // reservedPad
  for (const seg of segs) f4.u16(seg.start);
  f4.u16(0xffff);
  for (let i = 0; i < segs.length; i += 1) f4.u16(0);
  f4.u16(1); // terminator delta maps 0xFFFF -> glyph 0
  for (let i = 0; i < segs.length; i += 1) {
    f4.u16(2 * (segCount - i + gidStart[i]));
  }
  f4.u16(0); // terminator idRangeOffset
  for (const seg of segs) for (const gid of seg.gids) f4.u16(gid);
  const fmt4 = f4.toUint8Array();

  interface Group { startCp: number; endCp: number; startGid: number }
  const groups: Group[] = [];
  for (const [cp, gid] of entries) {
    const last = groups[groups.length - 1];
    if (last && cp === last.endCp + 1 && gid === last.startGid + (cp - last.startCp)) {
      last.endCp = cp;
    } else {
      groups.push({ startCp: cp, endCp: cp, startGid: gid });
    }
  }
  const fmt12Length = 16 + groups.length * 12;
  const f12 = new ByteWriter();
  f12.u16(12);
  f12.u16(0);
  f12.u32(fmt12Length);
  f12.u32(0);
  f12.u32(groups.length);
  for (const g of groups) {
    f12.u32(g.startCp);
    f12.u32(g.endCp);
    f12.u32(g.startGid);
  }
  const fmt12 = f12.toUint8Array();
  pad4(fmt4);
  const f4Offset = 4 + 8 * 4;
  const f12Offset = f4Offset + pad4(fmt4).length;

  const w = new ByteWriter();
  w.u16(0);
  w.u16(4);
  w.u16(0);
  w.u16(3);
  w.u32(f4Offset);
  w.u16(0);
  w.u16(4);
  w.u32(f12Offset);
  w.u16(3);
  w.u16(1);
  w.u32(f4Offset);
  w.u16(3);
  w.u16(10);
  w.u32(f12Offset);
  w.bytes(fmt4);
  w.zeros(pad4(fmt4).length - fmt4.length);
  w.bytes(fmt12);
  return w.toUint8Array();
}

function unicodeRangeBits(cps: number[]): [number, number, number, number] {
  const bits = [0, 0, 0, 0];
  const set = (bit: number): void => {
    bits[bit >> 5] = (bits[bit >> 5] | (1 << (bit & 31))) >>> 0;
  };
  for (const cp of cps) {
    if (cp <= 0x007f) set(0);
    else if (cp <= 0x00ff) set(1);
    else if (cp >= 0x0100 && cp <= 0x017f) set(2);
    else if (cp >= 0x0180 && cp <= 0x024f) set(3);
    else if (cp >= 0x0250 && cp <= 0x02af) set(4);
    else if (cp >= 0x02b0 && cp <= 0x02ff) set(5);
    else if (cp >= 0x0300 && cp <= 0x036f) set(6);
    else if (cp >= 0x0370 && cp <= 0x03ff) set(7);
    else if (cp >= 0x0400 && cp <= 0x052f) set(9);
    else if (cp >= 0x0530 && cp <= 0x058f) set(10);
    else if (cp >= 0x0590 && cp <= 0x05ff) set(11);
    else if (cp >= 0x0600 && cp <= 0x06ff) set(13);
    else if (cp >= 0x0750 && cp <= 0x077f) set(13);
    else if (cp >= 0x08a0 && cp <= 0x08ff) set(13);
    else if (cp >= 0x0900 && cp <= 0x097f) set(15);
    else if (cp >= 0x0980 && cp <= 0x09ff) set(16);
    else if (cp >= 0x0a00 && cp <= 0x0a7f) set(17);
    else if (cp >= 0x0a80 && cp <= 0x0aff) set(18);
    else if (cp >= 0x0b80 && cp <= 0x0bff) set(20);
    else if (cp >= 0x0c00 && cp <= 0x0c7f) set(21);
    else if (cp >= 0x0c80 && cp <= 0x0cff) set(22);
    else if (cp >= 0x0d00 && cp <= 0x0d7f) set(23);
    else if (cp >= 0x0e00 && cp <= 0x0e7f) set(24);
    else if (cp >= 0x0e80 && cp <= 0x0eff) set(25);
    else if (cp >= 0x10a0 && cp <= 0x10ff) set(26);
    else if (cp >= 0x1100 && cp <= 0x11ff) set(28);
    else if (cp >= 0x1e00 && cp <= 0x1eff) set(29);
    else if (cp >= 0x1f00 && cp <= 0x1fff) set(30);
    else if (cp >= 0x2000 && cp <= 0x206f) set(31);
    else if (cp >= 0x2070 && cp <= 0x209f) set(32);
    else if (cp >= 0x20a0 && cp <= 0x20cf) set(33);
    else if (cp >= 0x2100 && cp <= 0x214f) set(35);
    else if (cp >= 0x2150 && cp <= 0x218f) set(36);
    else if (cp >= 0x2190 && cp <= 0x21ff) set(37);
    else if (cp >= 0x2200 && cp <= 0x22ff) set(38);
    else if (cp >= 0x2300 && cp <= 0x23ff) set(39);
    else if (cp >= 0x3000 && cp <= 0x303f) set(48);
    else if (cp >= 0x3040 && cp <= 0x309f) set(49);
    else if (cp >= 0x30a0 && cp <= 0x30ff) set(50);
    else if (cp >= 0x3130 && cp <= 0x318f) set(52);
    else if (cp >= 0x3200 && cp <= 0x32ff) set(54);
    else if (cp >= 0x3300 && cp <= 0x33ff) set(55);
    else if (cp >= 0xac00 && cp <= 0xd7a3) set(56);
    else if (cp >= 0x4e00 && cp <= 0x9fff) set(59);
    else if (cp >= 0xe000 && cp <= 0xf8ff) set(60);
    else if (cp >= 0xff00 && cp <= 0xffef) set(68);
    else if (cp >= 0x13000 && cp <= 0x1342f) set(59);
    else if (cp >= 0x20000 && cp <= 0x2fa1f) set(59);
    if (cp > 0xffff) set(57);
  }
  return bits as [number, number, number, number];
}

function weightFromStyle(style: string): number {
  const s = style.toLowerCase();
  if (/thin|hairline/.test(s)) return 100;
  if (/extralight|ultralight/.test(s)) return 200;
  if (/semibold|demibold/.test(s)) return 600;
  if (/extrabold|ultrabold|heavy/.test(s)) return 800;
  if (/black/.test(s)) return 900;
  if (/light/.test(s)) return 300;
  if (/medium/.test(s)) return 500;
  if (/bold/.test(s)) return 700;
  return 400;
}

export function postScriptName(family: string, style: string): string {
  const raw = `${family}-${style}`.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/[^A-Za-z0-9-]/g, "");
  const cleaned = raw.replace(/^-+|-+$/g, "") || "QalamHandwritten";
  const prefixed = /^[0-9]/.test(cleaned) ? `Q${cleaned}` : cleaned;
  return prefixed.slice(0, 63);
}

export function sanitizeVersion(version: string): string {
  const m = version.match(/\d+(?:\.\d+){0,3}/);
  const parsed = m ? m[0] : "1.0";
  const parts = parsed.split(".");
  while (parts.length < 2) parts.push("0");
  return parts.slice(0, 3).join(".");
}

function buildHead(project: Project, infos: GlyphInfo[], mapping: Map<number, number>): Uint8Array {
  const m = project.metrics;
  const meta = project.meta;
  const style = meta.styleName.toLowerCase();
  const bold = weightFromStyle(meta.styleName) >= 700 || /bold/.test(style);
  const italic = /italic|oblique/.test(style);
  const macStyle = (bold ? 1 : 0) | (italic ? 2 : 0);
  let xMin = 0;
  let yMin = 0;
  let xMax = 0;
  let yMax = 0;
  let first = true;
  for (const info of infos) {
    if (info.contourCount === 0) continue;
    if (first) {
      xMin = info.xMin;
      yMin = info.yMin;
      xMax = info.xMax;
      yMax = info.yMax;
      first = false;
    } else {
      xMin = Math.min(xMin, info.xMin);
      yMin = Math.min(yMin, info.yMin);
      xMax = Math.max(xMax, info.xMax);
      yMax = Math.max(yMax, info.yMax);
    }
  }
  const epoch = Date.UTC(1904, 0, 1, 0, 0, 0) / 1000;
  const now = Math.floor(Date.now() / 1000 - epoch);
  const revision = parseFloat(sanitizeVersion(meta.version)) || 1;
  const w = new ByteWriter();
  w.u16(1);
  w.u16(0);
  w.u32(Math.round(revision * 65536) >>> 0);
  w.u32(0); // checksum adjustment (patched by buildSfnt)
  w.u32(0x5f0f3cf5);
  w.u16(0x000b);
  w.u16(m.unitsPerEm);
  w.u32(Math.floor(now / 4294967296));
  w.u32(now >>> 0);
  w.u32(Math.floor(now / 4294967296));
  w.u32(now >>> 0);
  w.i16(Math.max(-32768, Math.min(32767, xMin)));
  w.i16(Math.max(-32768, Math.min(32767, yMin)));
  w.i16(Math.max(-32768, Math.min(32767, xMax)));
  w.i16(Math.max(-32768, Math.min(32767, yMax)));
  w.u16(macStyle);
  w.u16(8);
  w.i16(2);
  w.i16(1); // long loca offsets
  w.i16(0);
  void mapping;
  return w.toUint8Array();
}

function buildHhea(project: Project, infos: GlyphInfo[]): Uint8Array {
  const m = project.metrics;
  let advanceWidthMax = 0;
  let minLsb = 0;
  let minRsb = 0;
  let xMaxExtent = 0;
  let first = true;
  for (const info of infos) {
    advanceWidthMax = Math.max(advanceWidthMax, info.advanceWidth);
    if (info.contourCount === 0) continue;
    const rsb = info.advanceWidth - info.xMax;
    if (first) {
      minLsb = info.lsb;
      minRsb = rsb;
      xMaxExtent = info.xMax;
      first = false;
    } else {
      minLsb = Math.min(minLsb, info.lsb);
      minRsb = Math.min(minRsb, rsb);
      xMaxExtent = Math.max(xMaxExtent, info.xMax);
    }
  }
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.i16(m.ascender);
  w.i16(m.descender);
  w.i16(0);
  w.u16(advanceWidthMax);
  w.i16(Math.max(-32768, Math.min(32767, minLsb)));
  w.i16(Math.max(-32768, Math.min(32767, minRsb)));
  w.i16(Math.max(-32768, Math.min(32767, xMaxExtent)));
  w.i16(1);
  w.i16(0);
  w.i16(0);
  w.i16(0);
  w.i16(0);
  w.i16(0);
  w.i16(0);
  w.i16(0);
  w.u16(infos.length);
  return w.toUint8Array();
}

function buildMaxp(infos: GlyphInfo[]): Uint8Array {
  let maxPoints = 0;
  let maxContours = 0;
  for (const info of infos) {
    maxPoints = Math.max(maxPoints, info.pointCount);
    maxContours = Math.max(maxContours, info.contourCount);
  }
  const w = new ByteWriter();
  w.u32(0x00010000);
  w.u16(infos.length); // numGlyphs
  w.u16(maxPoints);
  w.u16(maxContours);
  w.u16(0); // maxCompositePoints
  w.u16(0); // maxCompositeContours
  w.u16(2); // maxZones
  w.u16(0); // maxTwilightPoints
  w.u16(0); // maxStorage
  w.u16(0); // maxFunctionDefs
  w.u16(0); // maxInstructionDefs
  w.u16(0); // maxStackElements
  w.u16(0); // maxSizeOfInstructions
  w.u16(0); // maxComponentElements
  w.u16(0); // maxComponentDepth
  return w.toUint8Array();
}

function buildHmtx(infos: GlyphInfo[]): Uint8Array {
  const w = new ByteWriter();
  for (const info of infos) {
    w.u16(info.advanceWidth);
    w.i16(Math.max(-32768, Math.min(32767, info.lsb)));
  }
  return w.toUint8Array();
}

function buildOs2(project: Project, infos: GlyphInfo[], cps: number[]): Uint8Array {
  const meta = project.meta;
  const m = project.metrics;
  const weight = weightFromStyle(meta.styleName);
  const style = meta.styleName.toLowerCase();
  const bold = weight >= 700 || /bold/.test(style);
  const italic = /italic|oblique/.test(style);
  const fsSelection = (bold ? 0x20 : 0) | (italic ? 0x01 : 0) | (!bold && !italic ? 0x40 : 0);
  const mapped = cps.filter((cp) => cp <= 0xffff);
  const firstChar = mapped.length ? Math.min(...mapped) : 0;
  const lastChar = mapped.length ? Math.max(...mapped) : 0;
  let avg = 0;
  let count = 0;
  for (const info of infos) {
    if (info.advanceWidth > 0) {
      avg += info.advanceWidth;
      count += 1;
    }
  }
  const avgWidth = count ? Math.round(avg / count) : m.unitsPerEm / 2;
  let yMax = 0;
  let yMin = 0;
  let first = true;
  for (const info of infos) {
    if (info.contourCount === 0) continue;
    if (first) {
      yMax = info.yMax;
      yMin = info.yMin;
      first = false;
    } else {
      yMax = Math.max(yMax, info.yMax);
      yMin = Math.min(yMin, info.yMin);
    }
  }
  const winAscent = Math.max(0, Math.min(65535, Math.round(Math.max(m.ascender, yMax))));
  const winDescent = Math.max(0, Math.min(65535, Math.round(Math.max(-m.descender, -yMin))));
  const ranges = unicodeRangeBits(cps);
  const w = new ByteWriter();
  w.u16(4);
  w.i16(avgWidth);
  w.u16(weight);
  w.u16(5);
  w.u16(0);
  w.i16(650);
  w.i16(600);
  w.i16(0);
  w.i16(75);
  w.i16(650);
  w.i16(600);
  w.i16(0);
  w.i16(350);
  w.i16(50);
  w.i16(300);
  w.i16(0);
  w.bytes([2, 0, 6, 3, 0, 0, 0, 0, 0, 0]);
  for (const r of ranges) w.u32(r);
  w.bytes(tagBytes("QALM"));
  w.u16(fsSelection);
  w.u16(firstChar);
  w.u16(lastChar);
  w.i16(Math.round(m.ascender));
  w.i16(Math.round(m.descender));
  w.i16(0);
  w.u16(winAscent);
  w.u16(winDescent);
  const cpBits = mapped.some((cp) => cp >= 0x00c0 && cp <= 0x00ff) ? 0xc0000000 : 0;
  w.u32((0x00000001 | cpBits) >>> 0);
  w.u32(0);
  w.i16(Math.round(m.xHeight));
  w.i16(Math.round(m.capHeight));
  w.u16(0);
  w.u16(32);
  w.u16(3);
  return w.toUint8Array();
}

function buildPost(project: Project): Uint8Array {
  const italic = /italic|oblique/i.test(project.meta.styleName);
  const w = new ByteWriter();
  w.u32(0x00030000);
  w.i32(italic ? Math.round((-12 * 65536) as number) : 0);
  w.i16(-100);
  w.i16(50);
  w.u32(0); // isFixedPitch
  w.u32(0); // minMemType42
  w.u32(0); // maxMemType42
  w.u32(0); // minMemType1
  w.u32(0); // maxMemType1
  return w.toUint8Array();
}

function buildNameTable(project: Project): Uint8Array {
  const meta = project.meta;
  const fullName = `${meta.familyName} ${meta.styleName}`.trim();
  const version = sanitizeVersion(meta.version);
  const license = meta.license.trim();
  const records: Array<{ nameId: number; value: string }> = [
    { nameId: 1, value: meta.familyName },
    { nameId: 2, value: meta.styleName || "Regular" },
    { nameId: 3, value: `${version};QALM;${postScriptName(meta.familyName, meta.styleName)}` },
    { nameId: 4, value: fullName },
    { nameId: 5, value: `Version ${version}; ${meta.designer ? `designed by ${meta.designer}` : "generated with Qalam Studio"}` },
    { nameId: 6, value: postScriptName(meta.familyName, meta.styleName) },
  ];
  if (meta.designer.trim()) records.push({ nameId: 9, value: meta.designer.trim() });
  if (meta.description.trim()) records.push({ nameId: 10, value: meta.description.trim() });
  if (license) {
    records.push({ nameId: 13, value: license });
    if (/open font license|ofl/i.test(license)) records.push({ nameId: 14, value: "https://openfontlicense.org" });
    else {
      const url = license.match(/https?:\/\/\S+/);
      if (url) records.push({ nameId: 14, value: url[0] });
    }
  }
  records.push({ nameId: 16, value: meta.familyName });
  records.push({ nameId: 17, value: meta.styleName || "Regular" });

  records.sort((a, b) => a.nameId - b.nameId);
  const encoded = records.map((r) => {
    const bytes: number[] = [];
    for (const ch of r.value) {
      const code = ch.codePointAt(0)!;
      if (code <= 0xffff) bytes.push((code >> 8) & 0xff, code & 0xff);
      else {
        const v = code - 0x10000;
        const hi = 0xd800 + (v >> 10);
        const lo = 0xdc00 + (v & 0x3ff);
        bytes.push((hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff);
      }
    }
    return new Uint8Array(bytes);
  });
  const stringOffset = 6 + records.length * 12;
  const w = new ByteWriter();
  w.u16(0);
  w.u16(records.length);
  w.u16(stringOffset);
  let cursor = 0;
  const lengths = encoded.map((e) => e.length);
  records.forEach((rec, i) => {
    w.u16(3);
    w.u16(1);
    w.u16(0x0409);
    w.u16(rec.nameId);
    w.u16(lengths[i]);
    w.u16(cursor);
    cursor += lengths[i];
  });
  for (const e of encoded) w.bytes(e);
  return w.toUint8Array();
}

function buildLoca(infos: GlyphInfo[]): { loca: Uint8Array; glyf: Uint8Array } {
  const w = new ByteWriter();
  let offset = 0;
  for (const info of infos) {
    w.u32(offset);
    offset += info.glyphBytes.length;
  }
  w.u32(offset);
  return { loca: w.toUint8Array(), glyf: concatBytes(infos.map((i) => i.glyphBytes)) };
}

export interface TtfTableBuild {
  tables: Map<string, Uint8Array>;
  mapping: Map<number, number>;
  infos: GlyphInfo[];
}

/** Build every core TrueType table. Contextual tables are attached by the orchestrator. */
export function buildTtfTables(layout: LayoutBuildResult, project: Project): TtfTableBuild {
  const infos: GlyphInfo[] = layout.glyphs.map((g, gid) => encodeSimpleGlyph(g, gid));
  const mapping = new Map<number, number>();
  layout.glyphs.forEach((g, gid) => {
    if (g.unicode !== undefined && !mapping.has(g.unicode)) mapping.set(g.unicode, gid);
  });
  const { loca, glyf } = buildLoca(infos);
  const cps = [...mapping.keys()];
  const tables = new Map<string, Uint8Array>();
  tables.set("cmap", buildCmapTable(mapping));
  tables.set("glyf", glyf);
  tables.set("head", buildHead(project, infos, mapping));
  tables.set("hhea", buildHhea(project, infos));
  tables.set("hmtx", buildHmtx(infos));
  tables.set("loca", loca);
  tables.set("maxp", buildMaxp(infos));
  tables.set("name", buildNameTable(project));
  tables.set("OS/2", buildOs2(project, infos, cps));
  tables.set("post", buildPost(project));
  if (layout.gsub) tables.set("GSUB", layout.gsub);
  if (layout.gpos) tables.set("GPOS", layout.gpos);
  tables.set("GDEF", layout.gdef);
  if (layout.kern) tables.set("kern", layout.kern);
  return { tables, mapping, infos };
}

export function buildTtf(layout: LayoutBuildResult, project: Project): CoreFontBuild {
  const built = buildTtfTables(layout, project);
  const bytes = buildSfnt(SFNT_TRUE_TYPE, built.tables);
  return {
    bytes,
    tables: [...built.tables.keys()].sort(),
    glyphCount: layout.glyphs.length,
    cmapCount: built.mapping.size,
    mapping: built.mapping,
    infos: built.infos,
  };
}

export function kernPairsToTable(pairs: KerningPair[]): Uint8Array | undefined {
  if (!pairs.length) return undefined;
  const w = new ByteWriter();
  const sorted = [...pairs].sort((a, b) => a.left - b.left || a.right - b.right);
  let entrySelector = 0;
  while (2 ** (entrySelector + 1) <= sorted.length) entrySelector += 1;
  const searchRange = 2 ** entrySelector * 6;
  const rangeShift = sorted.length * 6 - searchRange;
  w.u16(0);
  w.u16(1);
  w.u16(0);
  w.u16(14 + sorted.length * 6);
  w.u16(0x0001);
  w.u16(sorted.length);
  w.u16(searchRange);
  w.u16(entrySelector);
  w.u16(rangeShift);
  for (const p of sorted) {
    w.u32(((p.left & 0xffff) << 16) | (p.right & 0xffff));
    w.i16(Math.max(-32768, Math.min(32767, Math.round(p.value))));
  }
  return w.toUint8Array();
}
