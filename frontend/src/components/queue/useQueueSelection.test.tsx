import { act, render } from '@testing-library/react';
import { useEffect } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberOpened, resetGuard, useOpenedRowGuard } from '../../hooks/openedRow.ts';
import { useQueueSelection } from './useQueueSelection.ts';

let oid: string | undefined = 'a';
vi.mock('../../hooks/queries/useMe.ts', () => ({ useMe: () => ({ data: oid ? { oid } : undefined }) }));

const ROWS = ['r0', 'r1', 'r2'];
const seen: (string | undefined)[] = [];
let go: (to: string) => void = () => undefined;

function List({ rows = ROWS, loaded = true }: { rows?: readonly string[]; loaded?: boolean }) {
  const s = useQueueSelection('/', rows, loaded, undefined);
  seen.push(s.selectedId);
  return (
    <main>
      <h1 tabIndex={-1}>Title</h1>
      {rows.map((id) => (
        <a key={id} href={`/x/${id}`} data-request-id={id}>
          {id}
        </a>
      ))}
    </main>
  );
}
function Frame() {
  useOpenedRowGuard();
  const navigate = useNavigate();
  useEffect(() => {
    go = (to) => void navigate(to);
  }, [navigate]);
  return (
    <Routes>
      <Route path="/" element={<List />} />
      <Route path="/submissions/:id/workspace" element={<p>request</p>} />
    </Routes>
  );
}
const app = () => render(<MemoryRouter initialEntries={['/']}><Frame /></MemoryRouter>);

describe('the selection of a queue page', () => {
  beforeEach(() => {
    oid = 'a';
    seen.length = 0;
    resetGuard();
  });

  it('after switching the person on a request\'s page, the next person\'s list never selects the previous person\'s row, not even in its first drawing', () => {
    app();
    rememberOpened('r2', [], '/', 'a');
    act(() => go('/submissions/r2/workspace'));
    // the person changes in the same change that draws the list: the guard has not run yet
    oid = 'b';
    seen.length = 0;
    act(() => go('/'));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((id) => id !== 'r2')).toBe(true);
  });

  it('while the person is not known yet nothing is decided: the row is not selected for an unknown person', () => {
    app();
    rememberOpened('r2', [], '/', 'a');
    act(() => go('/submissions/r2/workspace'));
    oid = undefined;
    seen.length = 0;
    act(() => go('/'));
    expect(seen.every((id) => id !== 'r2')).toBe(true);
  });

  it('the same person coming back from that request gets the row, in the first drawing', () => {
    app();
    rememberOpened('r2', [], '/', 'a');
    act(() => go('/submissions/r2/workspace'));
    seen.length = 0;
    act(() => go('/'));
    expect(seen[0]).toBe('r2');
  });

  it('first visit: the first time a row is selected is not a change, so focus stays on the title', () => {
    const view = render(<MemoryRouter><List rows={[]} loaded={false} /></MemoryRouter>);
    const h1 = view.container.querySelector('h1')!;
    h1.focus();
    view.rerender(<MemoryRouter><List rows={ROWS} loaded /></MemoryRouter>);
    expect(document.activeElement).toBe(h1);
  });
});
