import { zlibSync } from "fflate";
import { ByteWriter, SFNT_WOFF, pad4, parseSfnt, tableChecksum } from "./sfnt";

/** Convert a TTF/OTF SFNT into a WOFF 1.0 file with per-table zlib compression. */
export function sfntToWoff(sfnt: Uint8Array): Uint8Array {
  const parsed = parseSfnt(sfnt);
  const tags = [...parsed.tables.keys()].sort();
  let totalSfntSize = 12 + tags.length * 16;
  const records: Array<{ tag: string; orig: Uint8Array; comp: Uint8Array; checksum: number; origLength: number }> = [];
  for (const tag of tags) {
    const orig = parsed.tables.get(tag)!;
    const compressed = zlibSync(orig, { level: 9 });
    const comp = compressed.length < orig.length ? compressed : orig;
    records.push({ tag, orig, comp, checksum: tableChecksum(orig), origLength: orig.length });
    totalSfntSize += pad4(orig).length;
  }
  let offset = 44 + tags.length * 20;
  const offsets: number[] = [];
  for (const rec of records) {
    offsets.push(offset);
    offset += pad4(rec.comp).length;
  }
  const totalLength = offset;
  const w = new ByteWriter();
  w.u32(SFNT_WOFF);
  w.u32(parsed.flavor);
  w.u32(totalLength);
  w.u16(tags.length);
  w.u16(0);
  w.u32(totalSfntSize);
  w.u16(1);
  w.u16(0);
  w.u32(0);
  w.u32(0);
  w.u32(0);
  w.u32(0);
  w.u32(0);
  records.forEach((rec, i) => {
    w.tag(rec.tag);
    w.u32(offsets[i]);
    w.u32(rec.comp.length);
    w.u32(rec.origLength);
    w.u32(rec.checksum);
  });
  records.forEach((rec) => {
    w.bytes(rec.comp);
    w.zeros(pad4(rec.comp).length - rec.comp.length);
  });
  return w.toUint8Array();
}
