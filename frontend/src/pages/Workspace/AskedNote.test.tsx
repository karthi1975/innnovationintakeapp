import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { submissionService } from '../../services/submissionService.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AskedNote } from './AskedNote.tsx';

const event = (id: string, action: string, over: Record<string, unknown> = {}) => ({
  id,
  submissionId: 'r1',
  typeId: 't',
  at: '2026-12-18T10:00:00.000Z',
  actor: { oid: 'o', name: 'Bea Lin' },
  action,
  visibility: 'all',
  ...over,
});
afterEach(() => vi.restoreAllMocks());

describe('AskedNote: while more information is asked, who asked, when, and what (QA F9)', () => {
  it('says "Bea Lin asked", the day, and the message of the latest ask', async () => {
    vi.spyOn(submissionService, 'history').mockResolvedValue({
      audience: 'staff',
      total: 3,
      items: [event('1', 'requestInfo', { reason: 'An older question?' }), event('2', 'submit'), event('3', 'requestInfo', { reason: 'Which unit would use it?\nAnd how many people?' })],
    } as never);
    renderWithProviders(<AskedNote id="r1" />);
    expect(await screen.findByRole('heading', { name: 'Bea Lin asked' })).toBeInTheDocument();
    expect(screen.getByText(/December 18/)).toBeInTheDocument();
    expect(screen.getByText(/Which unit would use it\?/)).toBeInTheDocument();
    expect(screen.queryByText('An older question?')).toBeNull();
  });

  it('draws nothing when the history holds no ask (it is not made up)', async () => {
    vi.spyOn(submissionService, 'history').mockResolvedValue({ audience: 'staff', total: 1, items: [event('1', 'submit')] } as never);
    const { container } = renderWithProviders(<AskedNote id="r1" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(container.textContent).toBe('');
  });
});
