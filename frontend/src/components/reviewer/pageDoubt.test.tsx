// A quiet write (no box, no panel) that loses its answer still puts the page in doubt: the page says so once, with Reload, and a second
// write sends nothing. A notice beside a step is never repeated by the page. Asking for an AI draft does not start a doubt.
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { httpAiPrefillClient } from '../../services/aiService.ts';
import { aiStaffService } from '../../services/aiStaffService.ts';
import { api } from '../../services/api.ts';
import { auditService } from '../../services/auditService.ts';
import { doorService } from '../../services/doorService.ts';
import { similarService } from '../../services/similarService.ts';
import { submissionService } from '../../services/submissionService.ts';
import { workspaceService } from '../../services/workspaceService.ts';
import { loseNextWrite } from '../../test/lostWrite.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ReadAgainProvider } from './ReadAgainProvider.tsx';

const KEYS = [['page']] as const;
let writes = 0;
let before: typeof api.defaults.adapter;
let undo: (() => void) | null = null;
beforeEach(() => {
  writes = 0;
  before = api.defaults.adapter;
  api.defaults.adapter = (async (c: { method?: string }) => {
    if ((c.method ?? 'get').toLowerCase() !== 'get') writes += 1;
    return { data: {}, status: 200, statusText: '', headers: {}, config: c };
  }) as never;
});
afterEach(() => {
  undo?.();
  undo = null;
  api.defaults.adapter = before as never;
});

function Quiet() {
  useQuery({ queryKey: ['page'], queryFn: async () => 1 });
  return (
    <>
      <button onClick={() => void api.post('/dismiss').catch(() => undefined)}>Dismiss</button>
      <button onClick={() => void api.post('/submissions/r1/ai-jobs', {}).catch(() => undefined)}>Ask AI</button>
    </>
  );
}

describe('the page says its doubt when no step does', () => {
  it('a quiet write that lost its answer: the page says it once with Reload, a second write sends nothing, and Reload ends it', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider keys={KEYS}>
        <Quiet />
      </ReadAgainProvider>,
    );
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(await screen.findAllByText('An earlier step may have been done. Reload first.')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(writes).toBe(0);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText('An earlier step may have been done. Reload first.')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(writes).toBe(1));
  });

  // Writes that are only a record, or harmless to repeat, carry the flag `harmless` on the call: a lost answer on them starts no doubt and they are never held.
  const HARMLESS: Array<[string, () => Promise<unknown>]> = [
    ['the audit record of an export', () => auditService.recordExport({} as never)],
    ['hide a similar request', () => similarService.notSimilar('r1', 'r2')],
    ['undo hiding a similar request', () => similarService.undo('r1', 'r2')],
    ['dismiss a kept check', () => workspaceService.dismissKeptCheck('r1', 'q1')],
    ['mark as seen', () => submissionService.markSeen('r1')],
    ['ask for a staff AI draft', () => aiStaffService.requestDraft('r1', { task: 'committeeSummary' })],
    ['ask for a door AI draft', () => doorService.requestAiDraft('r1', 'd1')],
    ['ask for an AI job (requester service)', () => httpAiPrefillClient.requestPrefill({ submissionId: 'r1', narrative: 'x' })],
  ];
  it.each(HARMLESS)('%s: a lost answer starts no doubt, and the page can still write', async (_name, call) => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider keys={KEYS}>
        <Quiet />
        <button onClick={() => void call().catch(() => undefined)}>Do it</button>
      </ReadAgainProvider>,
    );
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(writes).toBe(1));
    expect(screen.queryByText(/Reload first/)).toBeNull();
  });
});
