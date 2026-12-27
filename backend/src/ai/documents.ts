// Reading attached files for the domainScore task, and only that task (ARCH-door-requirements section 5, D-59). Which files: those
// tagged with a kind the rubric's task config names, checked clean (or, on a local run with no scanner, not scanned), at most three,
// newest first per kind. The text is made by the DocumentTextExtractor port inside the worker and exists only in memory for the job;
// what is kept is the verified quotes with where they came from. A file's NAME is never sent to the model or kept in the draft: a
// block carries the kind and an ordinal, because a name may hold a person's name (D-58).
// A file that cannot be read is listed with its reason in plain words, and the job carries on. Nothing here throws.
import type { AttachmentConfig } from '@intake/shared/api/attachments';
import type { DocumentKind, DocumentKindId } from '@intake/shared/definitions/doors';
import { safeId } from '@intake/shared/ports/logger';
import type { DocumentOutcome, DocumentTextExtractor, ExtractedDocumentText } from '@intake/shared/ports/documents';
import type { AttachmentRecord, AttachmentStore, BlobStore } from '@intake/shared/ports/attachments';
import type { SourceLine, SourceSection } from './sourceText.ts';

export const DOCUMENT_JOB_LIMITS = {
  maxDocuments: 3,
  charsPerJob: 80_000,
  /** All documents together. Each one is also limited by the extractor's own timeout. */
  totalTimeoutMs: 45_000,
} as const;

/** What the draft says of each file it looked at. No file name, ever. */
export interface DocumentUsed {
  ref: string;
  kindId: string;
  /** "HECVAT file 1": the kind's label and the file's place among those of that kind. */
  name: string;
  read: boolean;
  /** Plain words: why it was not read, or how it was (where reading stopped, what the reader left out). */
  note?: string;
}

export interface PreparedDocuments {
  section?: SourceSection;
  used: DocumentUsed[];
}

/** Plain words for every way a file may not be read. */
export const NOT_READ_REASON: Record<DocumentOutcome | 'notScanned' | 'scanning' | 'infected' | 'missing' | 'unavailable', string> = {
  unsupportedType: 'this kind of file cannot be read',
  tooLarge: 'it is too large to read',
  encrypted: 'it is password protected',
  noText: 'it has no readable text (it looks like a scanned image)',
  corrupt: 'it could not be opened',
  timeout: 'reading it took too long',
  overBudget: 'there was no room left to read it',
  containerRefused: 'it was refused as unsafe to open',
  busy: 'other files were being read; try again in a minute',
  notScanned: 'it has not been checked for viruses',
  scanning: 'it is still being checked for viruses',
  infected: 'it was blocked by the virus scan',
  missing: 'the file could not be found',
  unavailable: 'files cannot be read right now',
};

export interface DocumentReadDeps {
  attachments: Pick<AttachmentStore, 'listBySubmission'>;
  blobs: Pick<BlobStore, 'read'>;
  attachmentConfig: Pick<AttachmentConfig, 'scanning'>;
  documentExtractor?: DocumentTextExtractor | undefined;
}

/** Clean, or not scanned where nothing scans (a local run). */
const readableStatus = (r: AttachmentRecord, config: Pick<AttachmentConfig, 'scanning'>): boolean => r.status === 'clean' || (r.status === 'notScanned' && config.scanning === 'none');

/** Where a line of extracted text is in the file, for the reader of the draft. */
function locatorOf(line: string, index: number): string {
  const hecvat = /^([A-Z]{4}-\d{2,3}) \|/.exec(line);
  if (hecvat) return hecvat[1]!;
  const cell = /^([^\n!]{1,60}![A-Z]{1,3}\d{1,6}):/.exec(line);
  if (cell) return cell[1]!;
  return `line ${index + 1}`;
}

/** Where reading stopped, then what the reader says of the file; undefined for a file read whole and as expected. */
function readNote(result: ExtractedDocumentText): string | undefined {
  const stopped = result.truncated ? [result.truncationLocator ?? 'only the first part was read'] : [];
  // One line: where reading stopped names a sheet, and a sheet's name is the file's own words.
  const note = [...stopped, ...result.notes].map((n) => n.replace(/\s+/g, ' ').trim()).join('. ');
  return note === '' ? undefined : note;
}

/**
 * The documents as the model reads them: each file that has a note starts with it, so the model knows that the text is not all there is.
 * Only for the prompt. A quote is looked for in the section itself, so our own note is never evidence for a rating.
 */
export function withReadNotes(section: SourceSection, used: readonly DocumentUsed[]): SourceSection {
  const notes = used.flatMap((u): SourceLine[] => {
    const first = u.read && u.note !== undefined ? section.lines.find((l) => l.ref === u.ref) : undefined;
    return first ? [{ ...first, text: `(How the app read this file: ${u.note})` }] : [];
  });
  return { ...section, lines: [...notes, ...section.lines] };
}

export async function prepareDocuments(
  deps: DocumentReadDeps,
  submissionId: string,
  kindIds: readonly DocumentKindId[] | undefined,
  kinds: readonly DocumentKind[] | undefined,
  requestedBy?: string,
): Promise<PreparedDocuments> {
  // No kind named: no file is listed, opened or read.
  if (kindIds === undefined || kindIds.length === 0) return { used: [] };
  const records = await deps.attachments.listBySubmission(submissionId);
  const chosen: { record: AttachmentRecord; kind: DocumentKind | undefined; kindId: string; ordinal: number }[] = [];
  const skipped: { kindId: string; ordinal: number; reason: string }[] = [];
  for (const kindId of kindIds) {
    const ofKind = records.filter((r) => r.documentKindId === kindId && r.status !== 'uploading' && r.status !== 'removed').sort((a, b) => (a.id < b.id ? 1 : -1)); // newest first
    const kind = kinds?.find((k) => k.id === kindId);
    ofKind.forEach((record, i) => {
      const ordinal = i + 1;
      if (!readableStatus(record, deps.attachmentConfig)) skipped.push({ kindId, ordinal, reason: NOT_READ_REASON[record.status === 'infected' ? 'infected' : record.status === 'scanning' ? 'scanning' : 'notScanned'] });
      else if (chosen.length >= DOCUMENT_JOB_LIMITS.maxDocuments) return;
      else chosen.push({ record, kind, kindId, ordinal });
    });
  }
  const labelOf = (kindId: string, ordinal: number): string => `${kinds?.find((k) => k.id === kindId)?.label ?? 'Document'} file ${ordinal}`;
  const used: DocumentUsed[] = [];
  const lines: SourceLine[] = [];
  let budget: number = DOCUMENT_JOB_LIMITS.charsPerJob;
  const started = Date.now();
  let n = 0;
  for (const { record, kind, kindId, ordinal } of chosen) {
    n += 1;
    const ref = `D${n}`;
    const name = labelOf(kindId, ordinal);
    const fail = (reason: string): void => void used.push({ ref, kindId, name, read: false, note: reason });
    if (!deps.documentExtractor) {
      fail(NOT_READ_REASON.unavailable);
      continue;
    }
    if (kind?.extractor === 'none') {
      fail(NOT_READ_REASON.unsupportedType);
      continue;
    }
    if (Date.now() - started > DOCUMENT_JOB_LIMITS.totalTimeoutMs) {
      fail(NOT_READ_REASON.timeout);
      continue;
    }
    try {
      const bytes = await deps.blobs.read(record.blobKey);
      if (!bytes) {
        fail(NOT_READ_REASON.missing);
        continue;
      }
      const result = await deps.documentExtractor.extract({
        bytes,
        contentType: record.contentType,
        profile: kind?.extractor === 'hecvat4' ? 'hecvat4' : 'generic',
        remainingBudgetChars: budget,
        ...(requestedBy !== undefined ? { requestedBy } : {}),
        attachmentId: safeId(record.id),
        documentKindId: safeId(kindId),
      });
      if (!result.ok) {
        fail(NOT_READ_REASON[result.outcome]);
        continue;
      }
      budget -= result.chars;
      const textLines = result.text.split('\n').filter((l) => l.trim() !== '');
      textLines.forEach((text, i) => lines.push({ label: name, text, ref, kind: kind?.label ?? kindId, locator: `${kind?.label ?? kindId}, ${locatorOf(text, i)}` }));
      const note = readNote(result);
      used.push({ ref, kindId, name, read: true, ...(note !== undefined ? { note } : {}) });
    } catch {
      // The extractor never throws; a store that does is the same to the reader of the draft: this file was not read.
      fail(NOT_READ_REASON.unavailable);
    }
  }
  for (const s of skipped) used.push({ ref: '', kindId: s.kindId, name: labelOf(s.kindId, s.ordinal), read: false, note: s.reason });
  return { ...(lines.length > 0 ? { section: { tag: 'documents' as const, lines } } : {}), used: used.map((u, i) => (u.ref === '' ? { ...u, ref: `N${i + 1}` } : u)) };
}

/** The sentence a reader of the draft sees for each file that was not read. */
export const notReadSentence = (u: DocumentUsed): string => `${u.name} was not read: ${u.note ?? 'unknown reason'}. The score was drafted from the rest.`;
