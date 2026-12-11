// TXT and CSV: UTF-8, a leading byte order mark tolerated.
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';

export const readPlain: DocumentReader = (bytes, ctx) => {
  if (bytes.includes(0)) throw new OutcomeError('corrupt');
  const text = new TextDecoder('utf-8', { fatal: false, ignoreBOM: false }).decode(bytes);
  const collector = new TextCollector(ctx.limitChars);
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!collector.add(lines[i] ?? '', `line ${i + 1}`)) break;
  }
  if (collector.text.trim() === '') throw new OutcomeError('noText');
  return Promise.resolve(finish(collector));
};
