/**
 * The checks made on a file before any upload starts, so a file that cannot be added is refused at once, in words that
 * say what is allowed. They use the same limits and type rules as the server (`shared/src/api/attachments.ts`), which
 * checks again and has the last word; nothing here decides who may add a file.
 */
import {
  allowedTypesInWords,
  checkFileType,
  extensionOf,
  formatBytes,
  typeOfExtension,
  type AttachmentDto,
  type AttachmentLimitsView,
} from '@intake/shared/api/attachments';

export interface ChosenFile {
  name: string;
  size: number;
  type: string;
}

/** The kind of document a slot asks for: what it is called and which file types it takes. */
export interface KindRule {
  label: string;
  acceptedExtensions: readonly string[];
}

/** The MIME type to send. Some systems give none for a file they do not know (a .csv, a .docx); the extension then says it. */
export function contentTypeOf(file: Pick<ChosenFile, 'name' | 'type'>): string {
  if (file.type !== '') return file.type;
  return typeOfExtension(extensionOf(file.name))?.mimes[0] ?? '';
}

/** `accept` for a file chooser: the extensions allowed, so the chooser offers the right files first (a .jpg is a JPEG image). */
export const acceptAttribute = (extensions: readonly string[]): string => extensions.flatMap((e) => (e === 'jpeg' ? ['.jpeg', '.jpg'] : [`.${e}`])).join(',');

/** A sentence saying why the file cannot be added, or null when it can be tried. Every refusal names the file. */
export function checkBeforeUpload(file: ChosenFile, limits: AttachmentLimitsView, existing: readonly AttachmentDto[], kind?: KindRule): string | null {
  const refused = (why: string): string => `${file.name} was not added. ${why}`;
  if (file.size < 1) return refused('The file is empty. Choose a file that has something in it.');
  if (file.size > limits.maxFileBytes) return refused(`It is ${formatBytes(file.size)}. Files can be at most ${formatBytes(limits.maxFileBytes)}.`);
  const type = checkFileType(file.name, contentTypeOf(file));
  if (!type.ok) return refused(type.message);
  if (kind !== undefined && !kind.acceptedExtensions.includes(type.ext)) {
    return refused(`${kind.label} must be ${allowedTypesInWords(kind.acceptedExtensions)}. This file is a .${type.ext} file.`);
  }
  const counted = existing.filter((a) => a.status !== 'infected' && a.status !== 'removed');
  if (counted.length + 1 > limits.maxFiles) return refused(`A request can have at most ${limits.maxFiles} files. Remove one to add another.`);
  const total = counted.reduce((n, a) => n + a.size, 0);
  if (total + file.size > limits.maxTotalBytes) return refused(`A request can hold at most ${formatBytes(limits.maxTotalBytes)} of files in total. This one would take it over.`);
  return null;
}
