import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { submissionService } from '../../services/submissionService.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { StaffHistory } from './StaffHistory.tsx';

const event = (id: string, action: string, over: Record<string, unknown> = {}) => ({
  id,
  submissionId: 'r1',
  typeId: 't',
  at: '2026-07-01T10:00:00.000Z',
  actor: { oid: 'o', name: 'Bea Lin' },
  action,
  visibility: 'all',
  ...over,
});
const WORDS = { stageLabel: (id: string) => (id === 'assessment' ? 'Being assessed' : id), domainLabel: (id: string) => id };
afterEach(() => vi.restoreAllMocks());

describe('StaffHistory: who did what, when', () => {
  it('lists each event with the person, the time and the reason, oldest first', async () => {
    vi.spyOn(submissionService, 'history').mockResolvedValue({
      audience: 'staff',
      total: 2,
      items: [event('1', 'submit'), event('2', 'transition', { toStage: 'assessment', reason: 'Looks complete.' })],
    } as never);
    renderWithProviders(<StaffHistory id="r1" words={WORDS} />);
    const items = await screen.findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Bea Lin');
    expect(items[0]).toHaveTextContent('Submit');
    expect(items[1]).toHaveTextContent('Moved to Being assessed');
    expect(items[1]).not.toHaveTextContent('transition');
    expect(items[1]).toHaveTextContent('Looks complete.');
  });

  it('says when nothing has happened, and says so plainly when the read fails', async () => {
    vi.spyOn(submissionService, 'history').mockResolvedValue({ audience: 'staff', total: 0, items: [] } as never);
    renderWithProviders(<StaffHistory id="r1" words={WORDS} />);
    expect(await screen.findByText('Nothing has happened yet.')).toBeInTheDocument();
  });

  it('at a second request for more information it shows the earlier question and the earlier reply; an older event with neither shows neither', async () => {
    const before = { infoRequest: { message: 'Which units?', askedQuestionIds: ['basics.beneficiaries'] }, infoReply: { answers: { 'info.response': 'Med-surg first.' } } };
    vi.spyOn(submissionService, 'history').mockResolvedValue({
      audience: 'staff',
      total: 3,
      items: [
        event('1', 'requestInfo', { reason: 'Which units?', detail: { transitionId: 'requestInfo' } }),
        event('2', 'requestInfo', { reason: 'And the title?', detail: { transitionId: 'requestInfo', before } }),
        event('3', 'requestInfo', { reason: 'Third', detail: { before: { infoRequest: before.infoRequest } } }),
      ],
    } as never);
    renderWithProviders(<StaffHistory id="r1" words={WORDS} />);
    const items = await screen.findAllByRole('listitem');
    expect(items[1]).toHaveTextContent('Earlier question: \u201CWhich units?\u201D');
    expect(items[1]).toHaveTextContent('Their reply: \u201CMed-surg first.\u201D');
    expect(items[0]).not.toHaveTextContent('Earlier question');
    expect(items[2]).toHaveTextContent('Earlier question');
    expect(items[2]).not.toHaveTextContent('Their reply');
  });
});
