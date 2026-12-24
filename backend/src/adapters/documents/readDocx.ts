// DOCX: mammoth raw text of the body. Macros, linked content and embedded objects are not followed.
import mammoth from 'mammoth';
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';
import { ZIP_LIMITS, guardZipContainer, readZipEntry, rebuildZip } from './zipGuard.ts';

/** The parts the raw text needs: the package description and the Word parts, without pictures, embedded objects or macros. */
const wanted = (name: string): boolean =>
  name === '[Content_Types].xml' || name === '_rels/.rels' || (name.startsWith('word/') && !name.endsWith('/') && !/^word\/(media|embeddings|activeX)\//i.test(name) && !/vbaProject/i.test(name));

export const readDocx: DocumentReader = async (bytes, ctx) => {
  // The parser never sees the original bytes: the container is rebuilt from the entries the guard approved, each inflated within its
  // declared size, so what is parsed is exactly what was checked (a zip can read differently to different readers).
  const entries = guardZipContainer(bytes);
  const budget = { left: ZIP_LIMITS.maxUncompressedBytes };
  const rebuilt = rebuildZip(entries.filter((e) => wanted(e.name)).map((e) => ({ name: e.name, data: readZipEntry(bytes, e, budget) })));
  let value: string;
  try {
    ({ value } = await mammoth.extractRawText({ buffer: rebuilt }));
  } catch {
    throw new OutcomeError('corrupt');
  }
  const collector = new TextCollector(ctx.limitChars);
  const paragraphs = value.split(/\n/);
  for (let i = 0; i < paragraphs.length; i++) {
    if (!collector.add(paragraphs[i] ?? '', `paragraph ${i + 1}`)) break;
  }
  if (collector.text.trim() === '') throw new OutcomeError('noText');
  return finish(collector);
};
