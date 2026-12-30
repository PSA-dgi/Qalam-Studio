/** Low-level big-endian binary and SFNT utilities shared by TTF and OTF builders. */

export class ByteWriter {
  private buf: Uint8Array;
  private view: DataView;
  private pos = 0;
  private readonly little: boolean;

  constructor(little = false) {
    this.buf = new Uint8Array(512);
    this.view = new DataView(this.buf.buffer);
    this.little = little;
  }

  private ensure(n: number): void {
    if (this.pos + n <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.pos + n) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(this.buf.buffer);
  }

  get length(): number {
    return this.pos;
  }

  u8(v: number): this {
    this.ensure(1);
    this.buf[this.pos++] = v & 0xff;
    return this;
  }

  i8(v: number): this {
    return this.u8(v < 0 ? v + 256 : v);
  }

  u16(v: number): this {
    this.ensure(2);
    this.view.setUint16(this.pos, v & 0xffff, this.little);
    this.pos += 2;
    return this;
  }

  i16(v: number): this {
    this.ensure(2);
    this.view.setInt16(this.pos, v, this.little);
    this.pos += 2;
    return this;
  }

  u32(v: number): this {
    this.ensure(4);
    this.view.setUint32(this.pos, v >>> 0, this.little);
    this.pos += 4;
    return this;
  }

  i32(v: number): this {
    this.ensure(4);
    this.view.setInt32(this.pos, v, this.little);
    this.pos += 4;
    return this;
  }

  /** 16.16 fixed point. */
  fixed(v: number): this {
    return this.u32(Math.round(v * 65536) >>> 0);
  }

  tag(tag: string): this {
    const padded = (tag + "    ").slice(0, 4);
    for (let i = 0; i < 4; i += 1) this.u8(padded.charCodeAt(i));
    return this;
  }

  bytes(data: ArrayLike<number>): this {
    this.ensure(data.length);
    this.buf.set(data as ArrayLike<number> & Uint8Array, this.pos);
    this.pos += data.length;
    return this;
  }

  zeros(n: number): this {
    this.ensure(n);
    this.buf.fill(0, this.pos, this.pos + n);
    this.pos += n;
    return this;
  }

  align(n: number): this {
    while (this.pos % n !== 0) this.u8(0);
    return this;
  }

  reserve(n: number): number {
    const start = this.pos;
    this.zeros(n);
    return start;
  }

  patchU16(pos: number, value: number): void {
    this.view.setUint16(pos, value & 0xffff, this.little);
  }

  patchU32(pos: number, value: number): void {
    this.view.setUint32(pos, value >>> 0, this.little);
  }

  toUint8Array(): Uint8Array {
    return this.buf.slice(0, this.pos);
  }
}

export function u16Bytes(...values: number[]): Uint8Array {
  const w = new ByteWriter();
  for (const v of values) w.u16(v);
  return w.toUint8Array();
}

export function readU16(data: Uint8Array, offset: number): number {
  return ((data[offset] << 8) | data[offset + 1]) >>> 0;
}

export function readU32(data: Uint8Array, offset: number): number {
  return (
    (((data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3]) >>> 0)
  );
}

export function tagBytes(tag: string): Uint8Array {
  const padded = (tag + "    ").slice(0, 4);
  const out = new Uint8Array(4);
  for (let i = 0; i < 4; i += 1) out[i] = padded.charCodeAt(i);
  return out;
}

export function bytesToTag(data: Uint8Array, offset = 0): string {
  return String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
}

/** Sum of big-endian uint32s over a zero-padded table. */
export function tableChecksum(data: Uint8Array): number {
  let sum = 0;
  const n = data.length;
  for (let i = 0; i < n; i += 4) {
    const b0 = data[i] ?? 0;
    const b1 = data[i + 1] ?? 0;
    const b2 = data[i + 2] ?? 0;
    const b3 = data[i + 3] ?? 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

export function pad4(data: Uint8Array): Uint8Array {
  const rem = data.length % 4;
  if (rem === 0) return data;
  const out = new Uint8Array(data.length + (4 - rem));
  out.set(data);
  return out;
}

export const SFNT_TRUE_TYPE = 0x00010000;
export const SFNT_OTTO = 0x4f54544f; // 'OTTO'
export const SFNT_WOFF = 0x774f4646; // 'wOFF'

export interface SfntTableSet {
  flavor: number;
  tables: Map<string, Uint8Array>;
}

function log2Floor(n: number): number {
  let v = 1;
  let p = 0;
  while (v * 2 <= n) {
    v *= 2;
    p += 1;
  }
  return p;
}

/**
 * Build a complete SFNT (TTF/OTF) from tables. head.checkSumAdjustment is
 * recomputed automatically; the head directory checksum is calculated with the
 * adjustment field zeroed, as required by the OpenType specification.
 */
export function buildSfnt(flavor: number, input: Map<string, Uint8Array>): Uint8Array {
  const tables = new Map(input);
  const head = tables.get("head");
  if (head && head.length >= 12) {
    const copy = head.slice();
    copy[8] = 0;
    copy[9] = 0;
    copy[10] = 0;
    copy[11] = 0;
    tables.set("head", copy);
  }

  const tags = [...tables.keys()].sort();
  const n = tags.length;
  const entrySelector = log2Floor(n);
  const searchRange = (2 ** entrySelector) * 16;
  const rangeShift = n * 16 - searchRange;

  const records = tags.map((tag) => {
    const data = tables.get(tag)!;
    return { tag, data, checksum: tableChecksum(data), offset: 0 };
  });

  let offset = 12 + n * 16;
  for (const rec of records) {
    rec.offset = offset;
    offset += pad4(rec.data).length;
  }
  const totalLength = offset;
  const out = new Uint8Array(totalLength);
  const view = new DataView(out.buffer);

  view.setUint32(0, flavor >>> 0);
  view.setUint16(4, n);
  view.setUint16(6, searchRange);
  view.setUint16(8, entrySelector);
  view.setUint16(10, rangeShift);

  records.forEach((rec, i) => {
    const p = 12 + i * 16;
    out.set(tagBytes(rec.tag), p);
    view.setUint32(p + 4, rec.checksum >>> 0);
    view.setUint32(p + 8, rec.offset >>> 0);
    view.setUint32(p + 12, rec.data.length >>> 0);
    out.set(rec.data, rec.offset);
  });

  const headRec = records.find((r) => r.tag === "head");
  if (headRec && out.length >= headRec.offset + 12) {
    const whole = tableChecksum(out);
    const adjustment = (0xb1b0afba - whole) >>> 0;
    view.setUint32(headRec.offset + 8, adjustment >>> 0);
  }
  return out;
}

export function parseSfnt(data: Uint8Array): SfntTableSet {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const flavor = view.getUint32(0);
  const numTables = view.getUint16(4);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < numTables; i += 1) {
    const p = 12 + i * 16;
    if (p + 16 > data.length) break;
    const tag = bytesToTag(data, p);
    const offset = view.getUint32(p + 8);
    const length = view.getUint32(p + 12);
    if (offset + length <= data.length) tables.set(tag, data.slice(offset, offset + length));
  }
  return { flavor, tables };
}

/** Replace/add/remove tables in an existing SFNT and rebuild checksums. */
export function injectTables(source: Uint8Array, replacements: Map<string, Uint8Array | null>): Uint8Array {
  const parsed = parseSfnt(source);
  for (const [tag, data] of replacements) {
    if (data === null) parsed.tables.delete(tag);
    else parsed.tables.set(tag, data);
  }
  return buildSfnt(parsed.flavor, parsed.tables);
}

export function isValidSfnt(data: Uint8Array): boolean {
  if (data.length < 12) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const flavor = view.getUint32(0);
  if (flavor !== SFNT_TRUE_TYPE && flavor !== SFNT_OTTO && flavor !== 0x74727565) return false;
  const n = view.getUint16(4);
  if (n === 0 || 12 + n * 16 > data.length) return false;
  for (let i = 0; i < n; i += 1) {
    const p = 12 + i * 16;
    const off = view.getUint32(p + 8);
    const len = view.getUint32(p + 12);
    if (off + len > data.length) return false;
  }
  return true;
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
