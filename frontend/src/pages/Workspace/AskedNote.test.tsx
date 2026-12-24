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

  it('with more than one page of events the NEWEST ask is the one shown, found by reading on', async () => {
    const page1 = Array.from({ length: 20 }, (_, i) => event(`a${i}`, i === 2 ? 'requestInfo' : 'answersSaved', i === 2 ? { reason: 'The old question?' } : {}));
    const page2 = [event('b1', 'requestInfo', { reason: 'The new question?' }), event('b2', 'answersSaved')];
    const history = vi
      .spyOn(submissionService, 'history')
      .mockResolvedValueOnce({ audience: 'staff', total: 22, items: page1, cursor: 'c2' } as never)
      .mockResolvedValueOnce({ audience: 'staff', total: 22, items: page2 } as never);
    renderWithProviders(<AskedNote id="r1" />);
    expect(await screen.findByText('The new question?')).toBeInTheDocument();
    expect(screen.queryByText('The old question?')).toBeNull();
    expect(history).toHaveBeenCalledTimes(2);
  });

  it('when the history is too long to read through, it points to Details, History and never shows an older message', async () => {
    const page = Array.from({ length: 20 }, (_, i) => event(`a${i}`, i === 0 ? 'requestInfo' : 'answersSaved', i === 0 ? { reason: 'An old question?' } : {}));
    vi.spyOn(submissionService, 'history').mockResolvedValue({ audience: 'staff', total: 9999, items: page, cursor: 'more' } as never);
    renderWithProviders(<AskedNote id="r1" />);
    expect(await screen.findByText(/See Details, History/)).toBeInTheDocument();
    expect(screen.queryByText('An old question?')).toBeNull();
  });
});
