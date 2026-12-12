import { describe, expect, it } from 'vitest';
import { exportFileName } from './exportFileName.ts';

describe('exportFileName', () => {
  it('contains the reference number and the kind of file', () => {
    expect(exportFileName({ kind: 'request', reference: 'INN-2026-0007' })).toBe('INN-2026-0007-request.pdf');
    expect(exportFileName({ kind: 'lean-business-case', reference: 'INN-2026-0007', version: 2 })).toBe('INN-2026-0007-lean-business-case-v2.pdf');
  });

  it('keeps only safe characters of the reference, so no path, space or name gets into the file name', () => {
    expect(exportFileName({ kind: 'request', reference: '../Dana Cho/INN 1' })).toBe('DanaChoINN1-request.pdf');
  });

  it('says "draft" when a request has no reference yet', () => {
    expect(exportFileName({ kind: 'request' })).toBe('draft-request.pdf');
  });
});
