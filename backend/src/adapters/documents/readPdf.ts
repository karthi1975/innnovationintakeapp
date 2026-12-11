// PDF: the text layer only (unpdf, a serverless build of pdf.js). No OCR.
import { getDocumentProxy } from 'unpdf';
import { OutcomeError } from './OutcomeError.ts';
import { TextCollector } from './TextCollector.ts';
import { finish, type DocumentReader } from './readers.ts';

export const PDF_LIMITS = { maxPages: 100, minCharsWhenMoreThanTwoPages: 200 } as const;

function isPasswordError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'PasswordException';
}

export const readPdf: DocumentReader = async (bytes, ctx) => {
  const head = Buffer.from(bytes.subarray(0, 1024)).toString('latin1');
  if (!head.includes('%PDF-')) throw new OutcomeError('corrupt');
  // pdf.js takes ownership of the buffer it is given, so hand it a copy.
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes), { stopAtErrors: false });
  } catch (err) {
    throw new OutcomeError(isPasswordError(err) ? 'encrypted' : 'corrupt');
  }
  try {
    const collector = new TextCollector(ctx.limitChars);
    const pages = Math.min(pdf.numPages, PDF_LIMITS.maxPages);
    let chars = 0;
    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      let line = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        line += item.str;
        if (item.hasEOL) line += '\n';
      }
      line = line.trim();
      chars += line.length;
      if (line !== '' && !collector.add(line, `page ${n}`)) break;
    }
    if (chars === 0 || (chars < PDF_LIMITS.minCharsWhenMoreThanTwoPages && pdf.numPages > 2)) {
      throw new OutcomeError('noText'); // looks like a scanned image
    }
    if (pdf.numPages > PDF_LIMITS.maxPages && !collector.truncated) {
      collector.markTruncated(`read the first ${PDF_LIMITS.maxPages} of ${pdf.numPages} pages`);
    }
    return finish(collector);
  } catch (err) {
    if (err instanceof OutcomeError) throw err;
    throw new OutcomeError(isPasswordError(err) ? 'encrypted' : 'corrupt');
  } finally {
    await pdf.cleanup().catch(() => undefined);
  }
};
