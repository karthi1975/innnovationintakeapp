// @vitest-environment node
import { DEFAULT_ATTACHMENT_LIMITS, ATTACHMENT_TYPES, allowedTypesInWords, type AttachmentDto } from '@intake/shared/api/attachments';
import { describe, expect, it } from 'vitest';
import { acceptAttribute, checkBeforeUpload, contentTypeOf } from './attachmentRules.ts';

const limits = { ...DEFAULT_ATTACHMENT_LIMITS, allowedExtensions: ATTACHMENT_TYPES.map((t) => t.ext), allowedInWords: allowedTypesInWords() };
const MB = 1024 * 1024;
const existing = (n: number, size = 1000): AttachmentDto[] =>
  Array.from({ length: n }, (_, i) => ({ id: `f${i}`, displayName: `f${i}.pdf`, contentType: 'application/pdf', size, status: 'clean', statusLabel: '', documentKindId: null, uploadedBy: { oid: 'x', name: 'x' }, uploadedAt: '', mine: false, downloadable: true, canRemove: false, reasonRequired: false, canRetag: false }));

describe('the checks before an upload', () => {
  it('lets a file of an allowed type and size be tried', () => {
    expect(checkBeforeUpload({ name: 'plan.pdf', size: 1000, type: 'application/pdf' }, limits, [])).toBeNull();
  });

  it('refuses by size, type, count and total with a sentence each that names the file', () => {
    const big = checkBeforeUpload({ name: 'big.pdf', size: 26 * MB, type: 'application/pdf' }, limits, []);
    expect(big).toBe('big.pdf was not added. It is 26 MB. Files can be at most 25 MB.');
    expect(checkBeforeUpload({ name: 'a.exe', size: 10, type: 'application/x-msdownload' }, limits, [])).toMatch(/^a\.exe was not added\. This kind of file can't be attached\. You can attach PDF, Word/);
    expect(checkBeforeUpload({ name: 'a.pdf', size: 10, type: 'application/pdf' }, limits, existing(20))).toBe('a.pdf was not added. A request can have at most 20 files. Remove one to add another.');
    expect(checkBeforeUpload({ name: 'a.pdf', size: 2 * MB, type: 'application/pdf' }, limits, existing(1, 99 * MB))).toBe('a.pdf was not added. A request can hold at most 100 MB of files in total. This one would take it over.');
  });

  it('does not count a file the virus scan blocked', () => {
    const blocked = existing(20).map((f) => ({ ...f, status: 'infected' as const }));
    expect(checkBeforeUpload({ name: 'a.pdf', size: 10, type: 'application/pdf' }, limits, blocked)).toBeNull();
  });

  it('checks a document kind\'s own types, and says which file this is', () => {
    const kind = { label: 'HECVAT', acceptedExtensions: ['xlsx'] };
    expect(checkBeforeUpload({ name: 'a.pdf', size: 10, type: 'application/pdf' }, limits, [], kind)).toBe('a.pdf was not added. HECVAT must be Excel (.xlsx). This file is a .pdf file.');
    expect(checkBeforeUpload({ name: 'a.xlsx', size: 10, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, limits, [], kind)).toBeNull();
  });

  it('reads a type from the extension when the system gave none, and offers .jpg beside .jpeg', () => {
    expect(contentTypeOf({ name: 'a.csv', type: '' })).toBe('text/csv');
    expect(contentTypeOf({ name: 'a.csv', type: 'application/vnd.ms-excel' })).toBe('application/vnd.ms-excel');
    expect(contentTypeOf({ name: 'a.zip', type: '' })).toBe('');
    expect(acceptAttribute(['pdf', 'jpeg'])).toBe('.pdf,.jpeg,.jpg');
  });
});
