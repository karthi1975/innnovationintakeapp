// F1 (security re-test of S4/S5): the guard and the reader must see the same container. A directory that stops short of the end
// record, a zip64 marker, a repeated name: all refused. And no reader parses the original bytes of a container (a DOCX is rebuilt first).
import { describe, expect, it, vi } from 'vitest';
import { OutcomeError } from './OutcomeError.ts';
import { guardZipContainer, readZipEntry, rebuildZip } from './zipGuard.ts';

let seen: Buffer | undefined;
vi.mock('mammoth', () => ({
  default: {
    extractRawText: async ({ buffer }: { buffer: Buffer }) => {
      seen = Buffer.from(buffer);
      return { value: 'Honest text' };
    },
  },
}));

const outcomeOf = (fn: () => unknown): string | undefined => {
  try {
    fn();
  } catch (e) {
    return e instanceof OutcomeError ? e.outcome : 'other';
  }
  return undefined;
};
const honest = (names = ['a.txt', 'b.txt']) => rebuildZip(names.map((name) => ({ name, data: Buffer.from(`text of ${name}`) })));
const eocdAt = (z: Buffer): number => z.length - 22;
const insertBeforeEnd = (z: Buffer, extra: Buffer): Buffer => Buffer.concat([z.subarray(0, eocdAt(z)), extra, z.subarray(eocdAt(z))]);

describe('the central directory must end exactly at the end record', () => {
  it('refuses a gap between the directory and the end record', () => {
    expect(outcomeOf(() => guardZipContainer(insertBeforeEnd(honest(), Buffer.alloc(12))))).toBe('corrupt');
  });

  it('refuses a zip64 locator before the end record, and zip64 markers in the end record', () => {
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50, 0);
    expect(outcomeOf(() => guardZipContainer(insertBeforeEnd(honest(), locator)))).toBe('containerRefused');
    const marked = honest();
    marked.writeUInt32LE(0xffffffff, eocdAt(marked) + 16);
    expect(outcomeOf(() => guardZipContainer(marked))).toBe('containerRefused');
  });

  it('refuses a zip64 extra field on an entry', () => {
    const z = honest(['a.txt']);
    const cen = z.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    const nameEnd = cen + 46 + 5;
    const extra = Buffer.from([0x01, 0x00, 0x00, 0x00]);
    const patched = Buffer.concat([z.subarray(0, nameEnd), extra, z.subarray(nameEnd)]);
    patched.writeUInt16LE(4, cen + 30);
    patched.writeUInt32LE(patched.readUInt32LE(eocdAt(patched) + 12) + 4, eocdAt(patched) + 12);
    expect(outcomeOf(() => guardZipContainer(patched))).toBe('containerRefused');
  });

  it('refuses two entries with the same name, and a split archive', () => {
    expect(outcomeOf(() => guardZipContainer(honest(['same.xml', 'same.xml'])))).toBe('corrupt');
    const split = honest();
    split.writeUInt16LE(1, eocdAt(split) + 4);
    expect(outcomeOf(() => guardZipContainer(split))).toBe('containerRefused');
  });

  it('still reads an honest zip', () => {
    expect(guardZipContainer(honest()).map((e) => e.name)).toEqual(['a.txt', 'b.txt']);
  });
});

describe('a DOCX is rebuilt from the approved entries before the parser sees it', () => {
  it('hands the parser a new container with only the parts a reader needs', async () => {
    const { readDocx } = await import('./readDocx.ts');
    const original = rebuildZip([
      { name: '[Content_Types].xml', data: Buffer.from('<Types/>') },
      { name: '_rels/.rels', data: Buffer.from('<Relationships/>') },
      { name: 'word/document.xml', data: Buffer.from('<w:document/>') },
      { name: 'word/media/big.png', data: Buffer.alloc(2000, 7) },
      { name: 'word/vbaProject.bin', data: Buffer.from('macro') },
      { name: 'customXml/item1.xml', data: Buffer.from('<x/>') },
    ]);
    seen = undefined;
    const result = await readDocx(original, { profile: 'generic', limitChars: 1000 });
    expect(result).toMatchObject({ ok: true, text: 'Honest text' });
    expect(seen).toBeDefined();
    expect(Buffer.compare(seen!, original)).not.toBe(0);
    expect(guardZipContainer(seen!).map((e) => e.name)).toEqual(['[Content_Types].xml', '_rels/.rels', 'word/document.xml']);
  });
});

// N1: sizes that differ on a stored entry, entries that share bytes, and bytes counted as they are returned.
/** A zip made entry by entry from raw parts, so a test can point entries at the same bytes or state sizes that do not match. */
function craft(data: Buffer, entries: { name: string; method: number; compressed: number; uncompressed: number; offset: number }[]): Buffer {
  const centrals: Buffer[] = [];
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(e.method, 10);
    c.writeUInt32LE(e.compressed, 20);
    c.writeUInt32LE(e.uncompressed, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(e.offset, 42);
    centrals.push(c, name);
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(data.length, 16);
  return Buffer.concat([data, cd, end]);
}
const localHeader = (name: string): Buffer => {
  const l = Buffer.alloc(30);
  l.writeUInt32LE(0x04034b50, 0);
  l.writeUInt16LE(name.length, 26);
  return Buffer.concat([l, Buffer.from(name)]);
};

describe('what an entry returns is what the guard counted (N1)', () => {
  it('refuses a stored entry whose two sizes differ (it would return more than it declares)', () => {
    const body = Buffer.alloc(20_000, 65);
    const data = Buffer.concat([localHeader('a.txt'), body]);
    const z = craft(data, [{ name: 'a.txt', method: 0, compressed: body.length, uncompressed: 1, offset: 0 }]);
    expect(outcomeOf(() => guardZipContainer(z))).toBe('containerRefused');
  });

  it('refuses entries whose data ranges overlap: many entries on one region', () => {
    const body = Buffer.alloc(1_000_000, 65);
    const data = Buffer.concat([localHeader('a0'), body]);
    const entries = Array.from({ length: 90 }, (_, i) => ({ name: `a${String(i).padStart(3, '0')}`, method: 0, compressed: 1_000_000, uncompressed: 1_000_000, offset: 0 }));
    expect(outcomeOf(() => guardZipContainer(craft(data, entries)))).toBe('containerRefused');
  });

  it('refuses an entry whose data runs into the next local header, and one that points into the directory', () => {
    const a = Buffer.concat([localHeader('a'), Buffer.alloc(100, 1)]);
    const b = Buffer.concat([localHeader('b'), Buffer.alloc(100, 2)]);
    const data = Buffer.concat([a, b]);
    const runsInto = craft(data, [
      { name: 'a', method: 0, compressed: 200, uncompressed: 200, offset: 0 },
      { name: 'b', method: 0, compressed: 100, uncompressed: 100, offset: a.length },
    ]);
    expect(outcomeOf(() => guardZipContainer(runsInto))).toBe('containerRefused');
    const pastEnd = craft(a, [{ name: 'a', method: 0, compressed: 5000, uncompressed: 5000, offset: 0 }]);
    expect(['corrupt', 'containerRefused']).toContain(outcomeOf(() => guardZipContainer(pastEnd)));
  });

  it('accepts honest entries that sit one after the other', () => {
    expect(guardZipContainer(honest(['a', 'b', 'c']))).toHaveLength(3);
  });

  it('counts the bytes each read really returns against a total, and refuses the read that passes it', () => {
    const z = honest(['a.txt', 'b.txt']);
    const entries = guardZipContainer(z);
    const budget = { left: 20 };
    expect(readZipEntry(z, entries[0]!, budget).length).toBeGreaterThan(0);
    expect(outcomeOf(() => readZipEntry(z, entries[1]!, { left: 3 }))).toBe('containerRefused');
    expect(budget.left).toBeLessThan(20);
  });
});
