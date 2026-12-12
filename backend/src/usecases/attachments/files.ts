// Checks on a file before an upload starts: its type, its size, and the request's totals (D-42).
import { ATTACHMENT_TYPES, allowedTypesInWords, checkFileType, extensionOf, formatBytes, listInWords, type AttachmentConfig, type AttachmentExtension } from '@intake/shared/api/attachments';
import type { DocumentKind } from '@intake/shared/definitions/doors';
import type { AttachmentRecord } from '@intake/shared/ports/attachments';
import { DomainError, invalid } from '../../http/domainError.ts';

const unsupported = (message: string): DomainError => new DomainError('UNSUPPORTED_MEDIA_TYPE', message);
const tooLarge = (message: string): DomainError => new DomainError('PAYLOAD_TOO_LARGE', message);

/** The MIME type and the extension must both be allowed; the extension must also agree with the MIME type. */
export function checkType(filename: string, contentType: string): AttachmentExtension {
  const r = checkFileType(filename, contentType);
  if (!r.ok) throw unsupported(r.message);
  return r.ext;
}

/** A tagged file must be one of the extensions the document kind accepts (D09). The message lists them in words. */
export function checkKindExtension(kind: Pick<DocumentKind, 'label' | 'acceptedExtensions'>, ext: string | null): void {
  if (ext !== null && (kind.acceptedExtensions as readonly string[]).includes(ext)) return;
  const allowed = kind.acceptedExtensions.filter((e) => ATTACHMENT_TYPES.some((t) => t.ext === e));
  throw unsupported(`${kind.label} must be ${listInWords(allowed.map((e) => ATTACHMENT_TYPES.find((t) => t.ext === e)?.label ?? e))}. This file is ${ext === null ? 'a file without an extension' : `a .${ext} file`}.`);
}

export const extensionOfName = extensionOf;

/** Size and totals. Unfinished uploads count until their time runs out, so an abandoned one does not block the request for ever. */
export function checkLimits(config: AttachmentConfig, existing: readonly AttachmentRecord[], size: number, nowEpochSeconds: number): void {
  const { maxFileBytes, maxFiles, maxTotalBytes } = config.limits;
  if (size < 1) throw invalid('This file is empty.', { size: ['Choose a file that is not empty.'] });
  if (size > maxFileBytes) throw tooLarge(`This file is ${formatBytes(size)}. Files can be at most ${formatBytes(maxFileBytes)}.`);
  const counted = existing.filter((a) => a.status !== 'infected' && a.status !== 'removed' && !(a.status === 'uploading' && (a.ttl ?? 0) <= nowEpochSeconds));
  if (counted.length + 1 > maxFiles) throw tooLarge(`A request can have at most ${maxFiles} files. Remove one to add another.`);
  const total = counted.reduce((n, a) => n + a.size, 0);
  if (total + size > maxTotalBytes) throw tooLarge(`A request can hold at most ${formatBytes(maxTotalBytes)} of files in total. This one would take it over.`);
}

export { allowedTypesInWords };

/** A file name safe to hand to a browser as the download name: no folders, quotes, control characters or leading dots. */
export function safeDownloadName(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"\\/:*?<>|]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return cleaned === '' ? 'file' : cleaned;
}
