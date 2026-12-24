// Container guard for XLSX and DOCX (ARCH section 5): reads the zip central directory first and refuses before inflating anything.
import { crc32, inflateRawSync } from 'node:zlib';
import { OutcomeError } from './OutcomeError.ts';

export const ZIP_LIMITS = {
  maxEntries: 2000,
  maxUncompressedBytes: 100 * 1024 * 1024,
  maxRatio: 100,
  /** Entries smaller than this cannot hurt on their own (the entry count and the total still bound them). */
  ratioFloorBytes: 4096,
} as const;

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

export interface ZipEntryInfo {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localOffset: number;
}

/** Throws `OutcomeError`: `encrypted` (Office password files are OLE, not zip), `corrupt` or `containerRefused`. */
export function guardZipContainer(bytes: Uint8Array): readonly ZipEntryInfo[] {
  if (OLE_MAGIC.every((b, i) => bytes[i] === b)) throw new OutcomeError('encrypted');
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new OutcomeError('corrupt');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new OutcomeError('corrupt');
  // A zip64 locator right before the end record, or an archive split over several disks: not accepted (every limit here is far below that).
  if (eocd >= 20 && view.getUint32(eocd - 20, true) === ZIP64_LOCATOR_SIG) throw new OutcomeError('containerRefused');
  if (view.getUint16(eocd + 4, true) !== 0 || view.getUint16(eocd + 6, true) !== 0 || view.getUint16(eocd + 8, true) !== view.getUint16(eocd + 10, true)) {
    throw new OutcomeError('containerRefused');
  }
  const declared = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  // Zip64 markers: only huge archives need them, and every size limit here is far below that.
  if (declared === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new OutcomeError('containerRefused');
  if (declared > ZIP_LIMITS.maxEntries) throw new OutcomeError('containerRefused');

  const entries: ZipEntryInfo[] = [];
  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;
  // The directory ends exactly where the end record starts. A reader that finds the directory from the end record (JSZip does) would
  // otherwise start somewhere else than this guard did, and read entries the guard never saw.
  if (cdEnd !== eocd) throw new OutcomeError('corrupt');
  const seenNames = new Set<string>();
  let total = 0;
  // The entries are counted as they really stand in the directory, from its start to its recorded end; the count in the end record is
  // only a claim. A zip reader walks the directory itself, so a lower claim must not hide entries from this guard.
  for (let n = 0; pos < cdEnd; n++) {
    if (n >= ZIP_LIMITS.maxEntries) throw new OutcomeError('containerRefused');
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== CEN_SIG) throw new OutcomeError('corrupt');
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const compressed = view.getUint32(pos + 20, true);
    const uncompressed = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    if (compressed === 0xffffffff || uncompressed === 0xffffffff) throw new OutcomeError('containerRefused');
    total += uncompressed;
    if (total > ZIP_LIMITS.maxUncompressedBytes) throw new OutcomeError('containerRefused');
    if (
      uncompressed >= ZIP_LIMITS.ratioFloorBytes &&
      (compressed === 0 || uncompressed / compressed > ZIP_LIMITS.maxRatio)
    ) {
      throw new OutcomeError('containerRefused');
    }
    if ((flags & 1) !== 0) throw new OutcomeError('encrypted');
    // A stored entry returns exactly its bytes, so its two sizes must agree: otherwise it would return more than it was counted as.
    if (method === 0 && compressed !== uncompressed) throw new OutcomeError('containerRefused');
    const extraLen = view.getUint16(pos + 30, true);
    if (pos + 46 + nameLen + extraLen > bytes.length) throw new OutcomeError('corrupt');
    // A zip64 extra field (id 1) carries the real sizes or offsets: refused, as the markers are.
    for (let x = pos + 46 + nameLen; x + 4 <= pos + 46 + nameLen + extraLen; ) {
      if (view.getUint16(x, true) === 1) throw new OutcomeError('containerRefused');
      x += 4 + view.getUint16(x + 2, true);
    }
    const name = Buffer.from(bytes.subarray(pos + 46, pos + 46 + nameLen)).toString('utf8');
    if (seenNames.has(name)) throw new OutcomeError('corrupt');
    seenNames.add(name);
    entries.push({
      name,
      method,
      compressedSize: compressed,
      uncompressedSize: uncompressed,
      localOffset: view.getUint32(pos + 42, true),
    });
    pos += 46 + nameLen + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
  }
  if (pos !== cdEnd || entries.length !== declared) throw new OutcomeError('corrupt');
  checkNoOverlap(bytes, view, entries, cdOffset);
  return entries;
}

/**
 * The real data range of every entry (its local header, name, extra field and data) lies inside the file part before the directory, and
 * no two ranges share a byte. Without this, many entries could point at one region and each return it, so what is returned would be
 * far more than the sizes the guard added up.
 */
function checkNoOverlap(bytes: Uint8Array, view: DataView, entries: readonly ZipEntryInfo[], limit: number): void {
  const ranges: [number, number][] = [];
  for (const e of entries) {
    const at = e.localOffset;
    if (at + 30 > limit || view.getUint32(at, true) !== 0x04034b50) throw new OutcomeError('corrupt');
    const end = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true) + e.compressedSize;
    if (end > limit || end > bytes.length) throw new OutcomeError('corrupt');
    ranges.push([at, end]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i]![0] < ranges[i - 1]![1]) throw new OutcomeError('containerRefused');
}

/**
 * Inflates one entry, refusing to produce more than its declared size, so a zip whose central directory lies about
 * sizes cannot expand beyond what the guard approved.
 */
export function readZipEntry(bytes: Uint8Array, e: ZipEntryInfo, budget?: { left: number }): Buffer {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = e.localOffset;
  if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) throw new OutcomeError('corrupt');
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  if (start + e.compressedSize > bytes.length) throw new OutcomeError('corrupt');
  // The most this read may return: the entry's declared size, and what is left of the total for the whole file.
  const cap = Math.min(e.uncompressedSize, budget?.left ?? Infinity);
  if (e.method === 0 && e.compressedSize > cap) throw new OutcomeError('containerRefused');
  const packed = Buffer.from(bytes.subarray(start, start + e.compressedSize));
  try {
    let out: Buffer | undefined;
    if (e.method === 0) out = packed;
    else if (e.method === 8) out = inflateRawSync(packed, { maxOutputLength: Math.max(1, cap) });
    if (out !== undefined) {
      if (budget) budget.left -= out.length;
      return out;
    }
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') throw new OutcomeError('containerRefused');
    throw new OutcomeError('corrupt');
  }
  throw new OutcomeError('corrupt');
}

/** Checks that every entry really inflates within its declared size (DOCX). */
export function verifyZipEntries(bytes: Uint8Array, entries: readonly ZipEntryInfo[]): void {
  for (const e of entries) readZipEntry(bytes, e);
}

/**
 * Builds a new zip from the named entries, in the given order, stored uncompressed with true sizes. Reordering puts the
 * shared strings before the sheets (exceljs's streaming reader loses sheets otherwise, and spools them to disk),
 * and leaving everything else out drops macros, external links, embedded objects, hyperlinks and styles.
 */
export function rebuildZip(parts: readonly { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const p of parts) {
    const name = Buffer.from(p.name, 'utf8');
    const crc = crc32(p.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(p.data.length, 18);
    local.writeUInt32LE(p.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CEN_SIG, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(p.data.length, 20);
    central.writeUInt32LE(p.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, p.data);
    centrals.push(central, name);
    offset += 30 + name.length + p.data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD_SIG, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
