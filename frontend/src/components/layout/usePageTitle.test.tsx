import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePageTitle } from './usePageTitle.ts';

describe('usePageTitle', () => {
  it('puts the page first and the product last, through the platform', () => {
    renderHook(() => usePageTitle('Work queue'));
    expect(document.title).toBe('[MOCK] Work queue · Innovation Intake');
  });

  it('names a request by its number and the kind of page, number first', () => {
    renderHook(() => usePageTitle({ request: 'ITR-2026-0004', page: 'Security review' }));
    expect(document.title).toBe('[MOCK] ITR-2026-0004 Security review · Innovation Intake');
  });

  it('names only the kind of page when the request has no number yet (a draft)', () => {
    renderHook(() => usePageTitle({ request: undefined, page: 'Your request' }));
    expect(document.title).toBe('[MOCK] Your request · Innovation Intake');
  });

  it('has no place for a request title: the second form accepts a number and a page, nothing else', () => {
    // @ts-expect-error a title is not accepted: a tab title stays in the browser's history
    renderHook(() => usePageTitle({ request: 'ITR-2026-0004', page: 'Governance', title: 'Typed by the requester' }));
    expect(document.title).not.toContain('Typed by the requester');
  });

  it('follows a change of number or page, and re-renders with the same value change nothing', () => {
    const { rerender } = renderHook(({ p }: { p: string }) => usePageTitle({ request: 'ITR-1', page: p }), { initialProps: { p: 'Governance' } });
    expect(document.title).toBe('[MOCK] ITR-1 Governance · Innovation Intake');
    rerender({ p: 'Security review' });
    expect(document.title).toBe('[MOCK] ITR-1 Security review · Innovation Intake');
  });
});
