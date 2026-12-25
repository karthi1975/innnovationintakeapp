// A quiet write (no box, no panel) that loses its answer still puts the page in doubt: the page says so once, with Reload, and a second
// write sends nothing. A notice beside a step is never repeated by the page. Asking for an AI draft does not start a doubt.
import { useQuery } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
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

  it('asking for an AI draft that lost its answer does not put the page in doubt', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider keys={KEYS}>
        <Quiet />
      </ReadAgainProvider>,
    );
    undo = loseNextWrite(false);
    await user.click(screen.getByRole('button', { name: 'Ask AI' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(writes).toBe(1));
    expect(screen.queryByText(/Reload first/)).toBeNull();
  });
});
