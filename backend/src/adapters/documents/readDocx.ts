// DOCX: mammoth raw text of the body. Macros, linked content and embedded objects are not followed.
import mammoth from 'mammoth';
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';
import { guardZipContainer, verifyZipEntries } from './zipGuard.ts';

export const readDocx: DocumentReader = async (bytes, ctx) => {
  verifyZipEntries(bytes, guardZipContainer(bytes));
  let value: string;
  try {
    ({ value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) }));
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
