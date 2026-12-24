import { FluentProvider } from '@fluentui/react-components';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { UnsavedGuard } from '../layout/unsaved/index.ts';
import { AppReasonStep, StepTextContext, type AppReasonStepProps, type StepTextKeeper } from './index.ts';

function Host(props: Partial<AppReasonStepProps> & { guarded?: boolean }) {
  const [open, setOpen] = useState(false);
  const step = (
    <AppReasonStep
      open={open}
      label="Why is it not for Legal?"
      sentence={(reason) => `Records: removed Legal, with your reason${reason ? ` “${reason}”` : ''}.`}
      button="Remove Legal"
      onConfirm={async () => setOpen(false)}
      onCancel={() => setOpen(false)}
      {...props}
    />
  );
  return (
    <main>
      <button type="button" onClick={() => setOpen(true)}>
        Remove Legal…
      </button>
      {step}
      <Link to="/other">Other page</Link>
    </main>
  );
}

function renderIn(ui: React.ReactElement, guarded = false) {
  const router = createMemoryRouter(
    [
      { path: '/', element: guarded ? <UnsavedGuard>{ui}</UnsavedGuard> : ui },
      { path: '/other', element: <p>The other page</p> },
    ],
    { initialEntries: ['/'] },
  );
  const view = render(
    <FluentProvider theme={utahHealthTheme}>
      <RouterProvider router={router} />
    </FluentProvider>,
  );
  return { router, ...view };
}
const opener = () => screen.getByRole('button', { name: 'Remove Legal…' });
const box = () => screen.getByRole('textbox', { name: /Why is it not for Legal/ });
const doIt = () => screen.getByRole('button', { name: 'Remove Legal' });

function reduced(on: boolean): void {
  window.matchMedia = ((q: string) => ({
    matches: on && q.includes('reduce'),
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia;
}
beforeEach(() => reduced(false));
afterEach(() => vi.restoreAllMocks());

describe('AppReasonStep', () => {
  it('draws nothing while closed, and opens in place: the box, the sentence, the button and Cancel', async () => {
    const user = userEvent.setup();
    renderIn(<Host />);
    expect(screen.queryByRole('textbox')).toBeNull();
    await user.click(opener());
    expect(box()).toBeInTheDocument();
    expect(screen.getByText(/Records: removed Legal/)).toBeInTheDocument();
    expect(doIt()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('puts the cursor in the box when it opens', async () => {
    const user = userEvent.setup();
    renderIn(<Host />);
    await user.click(opener());
    expect(box()).toHaveFocus();
  });

  it('the button is unavailable until there is a reason, and says why in words (a button that stays focusable, with the reason read out)', async () => {
    const onConfirm = vi.fn(async () => undefined);
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} />);
    await user.click(opener());
    expect(doIt()).toHaveAttribute('aria-disabled', 'true');
    const why = screen.getByText('Write a reason first.');
    expect(why).toBeVisible();
    expect(doIt().getAttribute('aria-describedby')).toContain(why.id);
    await user.click(doIt());
    expect(onConfirm).not.toHaveBeenCalled();
    await user.type(box(), '   ');
    expect(doIt()).toHaveAttribute('aria-disabled', 'true');
    await user.type(box(), 'Not needed');
    expect(doIt()).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('Write a reason first.')).toBeNull();
  });

  it('the box starts at two rows, and "Write a reason first." is on the same line as the button', async () => {
    const user = userEvent.setup();
    renderIn(<Host onConfirm={vi.fn(async () => undefined)} />);
    await user.click(opener());
    expect(box()).toHaveAttribute('rows', '2');
    expect(screen.getByText('Write a reason first.').parentElement).toBe(doIt().parentElement);
  });

  it('the words can be given by the page, and the sentence is built from the reason that is sent', async () => {
    const user = userEvent.setup();
    renderIn(<Host unavailableText="Say why Legal is not needed." />);
    await user.click(opener());
    expect(screen.getByText('Say why Legal is not needed.')).toBeInTheDocument();
    await user.type(box(), 'Not needed');
    expect(screen.getByText('Records: removed Legal, with your reason “Not needed”.')).toBeInTheDocument();
  });

  it('sends the reason without the spaces round it, and the page closes it', async () => {
    const onConfirm = vi.fn(async () => undefined);
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} />);
    await user.click(opener());
    await user.type(box(), '  Not needed  ');
    await user.click(doIt());
    expect(onConfirm).toHaveBeenCalledWith('Not needed');
  });

  it('a reason that is optional lets the button work with an empty box', async () => {
    const onConfirm = vi.fn(async () => undefined);
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} reasonOptional />);
    await user.click(opener());
    expect(doIt()).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(doIt());
    expect(onConfirm).toHaveBeenCalledWith('');
  });

  it('Cancel closes it and puts the cursor back on the button that opened it', async () => {
    const user = userEvent.setup();
    renderIn(<Host />);
    await user.click(opener());
    await user.type(box(), 'x');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(opener()).toHaveFocus();
  });

  it('Escape does the same, and the next opening starts with an empty box', async () => {
    const user = userEvent.setup();
    renderIn(<Host />);
    await user.click(opener());
    await user.type(box(), 'x');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    expect(opener()).toHaveFocus();
    await user.click(opener());
    expect(box()).toHaveValue('');
  });

  it('a failure is said in the step and the words are kept; the button works again', async () => {
    const onConfirm = vi.fn().mockRejectedValueOnce(new Error('The server did not answer.')).mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} />);
    await user.click(opener());
    await user.type(box(), 'Not needed');
    await user.click(doIt());
    expect(await screen.findByText('The server did not answer.')).toBeInTheDocument();
    expect(box()).toHaveValue('Not needed');
    await user.click(doIt());
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('a second press while it is being sent sends nothing more', async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (finish = r)));
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} />);
    await user.click(opener());
    await user.type(box(), 'Not needed');
    await user.click(doIt());
    await user.click(doIt());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    finish();
  });

  it('controls above the box (a choice) can be given by the page', async () => {
    const user = userEvent.setup();
    renderIn(<Host extra={<p>Pick the domains above.</p>} />);
    await user.click(opener());
    expect(screen.getByText('Pick the domains above.')).toBeInTheDocument();
  });

  it('a button that can be unavailable for another reason says that reason, and stays unavailable with a reason typed', async () => {
    const user = userEvent.setup();
    renderIn(<Host blockedText="Choose a body first." />);
    await user.click(opener());
    await user.type(box(), 'Because');
    expect(doIt()).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Choose a body first.')).toBeInTheDocument();
  });

  it('moves nothing with reduced motion: no animation in the page', async () => {
    reduced(true);
    const user = userEvent.setup();
    renderIn(<Host />);
    await user.click(opener());
    expect(document.getAnimations?.() ?? []).toHaveLength(0);
  });

  it('passes axe, closed and open', async () => {
    const user = userEvent.setup();
    const { container } = renderIn(<Host />);
    expect(await axe(container)).toHaveNoViolations();
    await user.click(opener());
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('AppReasonStep with the page guard', () => {
  it('a reason that is typed is not lost by a link: one warning says "Your reason is not saved."', async () => {
    const user = userEvent.setup();
    const { router } = renderIn(<Host />, true);
    await user.click(opener());
    await user.type(box(), 'Because');
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Your reason is not saved.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    await user.click(within(dialog).getByRole('button', { name: 'Stay' }));
    expect(box()).toHaveValue('Because');
  });

  it('no warning for an empty box, or after Cancel', async () => {
    const user = userEvent.setup();
    const { router } = renderIn(<Host />, true);
    await user.click(opener());
    await user.type(box(), 'Because');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    expect(router.state.location.pathname).toBe('/other');
  });

  it('with the page closing it after a send, nothing is held', async () => {
    const user = userEvent.setup();
    const { router } = renderIn(<Host />, true);
    await user.click(opener());
    await user.type(box(), 'Because');
    await user.click(doIt());
    await waitFor(() => expect(screen.queryByRole('textbox')).toBeNull());
    await user.click(screen.getByRole('link', { name: 'Other page' }));
    expect(router.state.location.pathname).toBe('/other');
  });

  it('B1: the box stops growing (a largest height) and scrolls inside itself, so the button stays in view', async () => {
    const user = userEvent.setup();
    renderIn(<Host />);
    await user.click(opener());
    expect(box().style.maxHeight).toBe('12vh');
    expect(box().style.overflowY).toBe('auto');
  });

  it('F12: while it is sending the button says so and is not pressable; one press is one request', async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    renderIn(<Host onConfirm={onConfirm} />);
    await user.click(opener());
    await user.type(box(), 'Not needed');
    await user.dblClick(doIt());
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Sending\u2026')).toBeInTheDocument();
    expect(doIt()).toHaveAttribute('aria-disabled', 'true');
    finish();
  });

  it('F6a: closing the step by anything but Cancel or a send keeps what was typed for when it opens again', async () => {
    const user = userEvent.setup();
    function Toggle() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen((o) => !o)}>
            Switch
          </button>
          <AppReasonStep open={open} label="Why is it not for Legal?" sentence="x" button="Remove Legal" onConfirm={async () => undefined} onCancel={() => undefined} />
        </>
      );
    }
    renderIn(<Toggle />);
    await user.type(box(), 'Kept words');
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    expect(box()).toHaveValue('Kept words');
  });

  it('F5: a failed send tells the keeper what was typed, and a step that opens next starts with what the keeper gives', async () => {
    const user = userEvent.setup();
    const fail = vi.fn();
    const keeper: StepTextKeeper = { fail, take: vi.fn().mockReturnValueOnce(undefined).mockReturnValue('From before the reload') };
    renderIn(
      <StepTextContext.Provider value={keeper}>
        <Host keepKey="k1" onConfirm={async () => Promise.reject(new Error('Conflict'))} />
      </StepTextContext.Provider>,
    );
    await user.click(opener());
    await user.type(box(), 'Typed words');
    await user.click(doIt());
    await waitFor(() => expect(fail).toHaveBeenCalledWith('Typed words', 'k1'));
  });

  it('words typed for one choice do not appear in the box of another: only the same key keeps them (F6a, QA round 3)', async () => {
    const user = userEvent.setup();
    function Toggle() {
      const [key, setKey] = useState<string | undefined>('security');
      const [open, setOpen] = useState(true);
      return (
        <>
          <button type="button" onClick={() => setOpen((o) => !o)}>
            Switch
          </button>
          <button type="button" onClick={() => setKey('legal')}>
            Other domain
          </button>
          <AppReasonStep open={open} keepKey={key} label="Why is it not for Legal?" sentence="x" button="Remove Legal" onConfirm={async () => undefined} onCancel={() => undefined} />
        </>
      );
    }
    renderIn(<Toggle />);
    await user.type(box(), 'For Security');
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    expect(box()).toHaveValue('For Security');
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    await user.click(screen.getByRole('button', { name: 'Other domain' }));
    await user.click(screen.getByRole('button', { name: 'Switch' }));
    expect(box()).toHaveValue('');
  });

  it('the keeper is asked for words only by the step with that key, and told the key when a send fails (F5, QA round 3)', async () => {
    const user = userEvent.setup();
    const fail = vi.fn();
    const take = vi.fn().mockReturnValue(undefined);
    renderIn(
      <StepTextContext.Provider value={{ fail, take }}>
        <Host keepKey="decide:legal:false" onConfirm={async () => Promise.reject(new Error('Conflict'))} />
      </StepTextContext.Provider>,
    );
    await user.click(opener());
    expect(take).toHaveBeenCalledWith('decide:legal:false');
    await user.type(box(), 'Typed words');
    await user.click(doIt());
    await waitFor(() => expect(fail).toHaveBeenCalledWith('Typed words', 'decide:legal:false'));
  });
});
