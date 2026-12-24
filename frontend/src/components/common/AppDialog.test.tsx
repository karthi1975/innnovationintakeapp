/**
 * AppDialog: closes for real while the session has ended (F1) and leaves the page usable and focused when it closes (F6).
 */
import { FluentProvider } from '@fluentui/react-components';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SessionBehindContext } from '../../hooks/useAutosaveSession.ts';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';
import { KeepFocusToolsAlive } from './AppDialog.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppSectionBoundary } from './AppSectionBoundary.tsx';

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        Disqualify
      </button>
      {open ? <AppReasonDialog title="Disqualify INN-1" reasonLabel="Why?" confirmLabel="Disqualify INN-1" onCancel={() => setOpen(false)} onConfirm={async () => undefined} /> : null}
    </main>
  );
}

const tree = (behind: boolean) => (
  <FluentProvider theme={utahHealthTheme}>
    <KeepFocusToolsAlive />
    <SessionBehindContext.Provider value={behind}>
      <Page />
    </SessionBehindContext.Provider>
  </FluentProvider>
);

describe('AppDialog while the session has ended', () => {
  it('is closed (no modal left to trap the cursor) while behind, and its typed text is back when the person returns', async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree(false));
    await user.click(screen.getByRole('button', { name: 'Disqualify' }));
    await user.type(await screen.findByRole('textbox', { name: /why/i }), 'A long reason');
    rerender(tree(true));
    await waitFor(() => expect(screen.queryByRole('alertdialog', { hidden: true })).toBeNull());
    expect(document.querySelector('[data-tabster*="modalizer"]')).toBeNull();
    rerender(tree(false));
    expect(await screen.findByRole('textbox', { name: /why/i })).toHaveValue('A long reason');
  });
});

describe('AppDialog after it closes', () => {
  it('leaves nothing on the page hidden from screen readers and gives the cursor back to the button that opened it', async () => {
    const user = userEvent.setup();
    render(tree(false));
    const opener = screen.getByRole('button', { name: 'Disqualify' });
    await user.click(opener);
    await screen.findByRole('alertdialog');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
    expect(opener.closest('[aria-hidden="true"]')).toBeNull();
    await act(async () => undefined);
  });
});

describe('AppDialog focus fallback', () => {
  it('does nothing once the person has scrolled, clicked, typed or moved the cursor since the dialog closed (R10)', async () => {
    const user = userEvent.setup();
    render(tree(false));
    const opener = screen.getByRole('button', { name: 'Disqualify' });
    await user.click(opener);
    await screen.findByRole('alertdialog');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    (document.activeElement as HTMLElement | null)?.blur();
    document.dispatchEvent(new Event('scroll'));
    await new Promise((r) => setTimeout(r, 1800));
    expect(opener).not.toHaveFocus();
  });
});

describe('AppDialog after a confirm that removes the button that opened it', () => {
  it('puts the cursor on the page heading, not on the top of the document', async () => {
    const user = userEvent.setup();
    function Gone() {
      const [stage, setStage] = useState<'idle' | 'open' | 'done'>('idle');
      return (
        <main>
          <h1>Request INN-1</h1>
          {stage === 'idle' ? (
            <button type="button" onClick={() => setStage('open')}>
              Disqualify
            </button>
          ) : null}
          {stage === 'open' ? <AppReasonDialog title="Disqualify INN-1" reasonLabel="Why?" confirmLabel="Disqualify INN-1" onCancel={() => setStage('idle')} onConfirm={async () => setStage('done')} /> : null}
        </main>
      );
    }
    render(
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <Gone />
      </FluentProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Disqualify' }));
    await user.type(await screen.findByRole('textbox', { name: /why/i }), 'Because');
    await user.click(screen.getByRole('button', { name: 'Disqualify INN-1' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Request INN-1' })).toHaveFocus())
  });
});

describe('AppSectionBoundary', () => {
  it('replaces one failing part with a sentence and leaves the rest of the page alone', () => {
    const Bad = () => {
      throw new Error('boom in a panel');
    };
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <p>the rest of the page</p>
        <AppSectionBoundary what="The suggestion">
          <Bad />
        </AppSectionBoundary>
      </FluentProvider>,
    );
    spy.mockRestore();
    expect(screen.getByText('the rest of the page')).toBeInTheDocument();
    expect(screen.getByText('The suggestion could not be shown.')).toBeInTheDocument();
    expect(screen.queryByText(/boom in a panel/)).toBeNull();
  });
});
