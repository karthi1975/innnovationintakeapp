import { describe, expect, it } from 'vitest';
import { ERROR_STATUS, type ErrorCode } from './common.ts';

describe('error codes', () => {
  it('DUPLICATE_EMAIL is a 409 (another sponsor has that email)', () => {
    const code: ErrorCode = 'DUPLICATE_EMAIL';
    expect(ERROR_STATUS[code]).toBe(409);
  });
});
