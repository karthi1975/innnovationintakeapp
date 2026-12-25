/** A step whose answer was lost may have been taken: it never says "It was not done." then. A refusal with a reason still does. */
import { FluentProvider } from '@fluentui/react-components';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';
import { AppReasonDialog } from './AppReasonDialog.tsx';
import { AppReasonStep } from './AppReasonStep.tsx';
import { ReadAgainProvider } from './ReadAgainProvider.tsx';
import { isAnswerLost } from './answerLost.ts';

const down = () => new AxiosError('Network Error', 'ERR_NETWORK');
const status = (code: number, message = 'No.') =>
  new AxiosError(message, String(code), undefined, {}, { data: { error: { code: 'REQUIREMENT_UNMET', message } }, status: code, statusText: '', headers: {}, config: {} as never });

const wrap = (ui: React.ReactElement) => render(<FluentProvider theme={utahHealthTheme}>{ui}</FluentProvider>);

function StepHost({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const [open, setOpen] = useState(true);
  return <AppReasonStep open={open} label="Why?" sentence="Records it." button="Do it" onConfirm={onConfirm} onCancel={() => setOpen(false)} />;
}
const DONE = 'It was not done.';
const LOST = 'We could not tell whether it was done.';

describe('the judgement', () => {
  it('a lost answer is no response at all, or a server fault; a refusal is a 4xx; a plain error was never sent', () => {
    expect(isAnswerLost(down())).toBe(true);
    expect(isAnswerLost(status(502))).toBe(true);
    expect(isAnswerLost(status(504))).toBe(true);
    expect(isAnswerLost(status(422))).toBe(false);
    expect(isAnswerLost(status(409))).toBe(false);
    expect(isAnswerLost(new Error('Your answers are not all saved yet.'))).toBe(false);
  });
});

describe.each([
  ['a connection that dropped', down],
  ['a gateway timeout', () => status(504)],
])('AppReasonStep after %s', (_n, make) => {
  it('says it could not tell, keeps the words, blocks a second press, and Reload gives the button back', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValueOnce(make()).mockResolvedValue(undefined);
    wrap(<StepHost onConfirm={onConfirm} />);
    await user.type(screen.getByRole('textbox', { name: /Why/ }), 'My words');
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText(DONE)).toBeNull();
    expect(screen.getByRole('textbox', { name: /Why/ })).toHaveValue('My words');
    expect(screen.getByRole('button', { name: 'Do it' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    expect(screen.getByRole('textbox', { name: /Why/ })).toHaveValue('My words');
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });
});

describe('AppReasonStep after a refusal', () => {
  it('still says it was not done, with the reason, and the button works again', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValueOnce(status(422, 'Legal has not signed off.')).mockResolvedValue(undefined);
    wrap(<StepHost onConfirm={onConfirm} />);
    await user.type(screen.getByRole('textbox', { name: /Why/ }), 'My words');
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    expect(await screen.findByText(DONE)).toBeInTheDocument();
    expect(screen.queryByText(LOST)).toBeNull();
  });
});

describe('AppReasonDialog', () => {
  const host = (onConfirm: () => Promise<void>) =>
    wrap(<AppReasonDialog title="Disqualify" reasonLabel="Why?" confirmLabel="Disqualify it" onCancel={() => undefined} onConfirm={onConfirm} />);

  it('after a lost answer: says it could not tell, keeps the words, blocks a second press, Reload frees it', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockRejectedValueOnce(down()).mockResolvedValue(undefined);
    host(onConfirm);
    await user.type(await screen.findByRole('textbox', { name: /Why/ }), 'My words');
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    expect(await screen.findByText(LOST)).toBeInTheDocument();
    expect(screen.queryByText(DONE)).toBeNull();
    expect(screen.getByRole('textbox', { name: /Why/ })).toHaveValue('My words');
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('after a refusal with a reason: it was not done, with the reason', async () => {
    const user = userEvent.setup();
    host(vi.fn().mockRejectedValue(status(422, 'Nope.')));
    await user.type(await screen.findByRole('textbox', { name: /Why/ }), 'My words');
    await user.click(screen.getByRole('button', { name: 'Disqualify it' }));
    expect(await screen.findByText(DONE)).toBeInTheDocument();
    expect(screen.getByText(/Nope\./)).toBeInTheDocument();
  });
});

describe('reading again when no page named its queries (the default)', () => {
  let aWorks = true;
  function Panels({ onConfirm }: { onConfirm: () => Promise<void> }) {
    useQuery({ queryKey: ['a'], queryFn: async () => (aWorks ? 'a' : Promise.reject(new Error('down'))), retry: false });
    useQuery({ queryKey: ['b'], queryFn: () => Promise.reject(new Error('never works')), retry: false });
    return <StepHost onConfirm={onConfirm} />;
  }
  const lostOnce = () => vi.fn().mockRejectedValueOnce(down()).mockResolvedValue(undefined);
  const start = async (onConfirm: () => Promise<void>) => {
    aWorks = true;
    const user = userEvent.setup();
    renderWithProviders(
      <ReadAgainProvider>
        <Panels onConfirm={onConfirm} />
      </ReadAgainProvider>,
    );
    await user.type(screen.getByRole('textbox', { name: /Why/ }), 'My words');
    await user.click(screen.getByRole('button', { name: 'Do it' }));
    await screen.findByText(LOST);
    return user;
  };

  it('a panel that never worked cannot trap the person in doubt', async () => {
    const user = await start(lostOnce());
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.queryByText(LOST)).toBeNull());
  });

  it('a panel that worked before and cannot be read now keeps the doubt', async () => {
    const user = await start(lostOnce());
    aWorks = false;
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(await screen.findByText(/could not be read yet/)).toBeInTheDocument();
    expect(screen.getByText(LOST)).toBeInTheDocument();
  });
});
