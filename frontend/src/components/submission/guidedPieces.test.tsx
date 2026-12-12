import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppAiFormBar } from './AppAiFormBar.tsx';
import { AppAiTaskStatus } from './AppAiTaskStatus.tsx';
import { AppDraftHint } from './AppDraftHint.tsx';
import { AppSendBar, type SendBarMissing } from './AppSendBar.tsx';

describe('AppAiTaskStatus needed sentence', () => {
  it('adds the count of other questions after suggestions to check', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 2, found: 2 }} needed={5} />);
    expect(screen.getByText('2 suggestions are ready to check. 5 other questions need your answer.')).toBeInTheDocument();
  });
  it('says nothing to suggest with the count', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 0 }} needed={7} />);
    expect(screen.getByText('There was nothing to suggest. 7 questions need your answer.')).toBeInTheDocument();
  });
  it('says all checked with the count, singular for one', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 3 }} needed={1} />);
    expect(screen.getByText('All suggestions checked. 1 question needs your answer.')).toBeInTheDocument();
  });
  it('uses the singular other question', () => {
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 1, found: 1 }} needed={1} />);
    expect(screen.getByText('1 suggestion is ready to check. 1 other question needs your answer.')).toBeInTheDocument();
  });
  it('is exactly as before without needed, and with needed 0', () => {
    const { unmount } = renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 2, found: 2 }} />);
    expect(screen.getByText('2 suggestions are ready to check.')).toBeInTheDocument();
    unmount();
    renderWithProviders(<AppAiTaskStatus task={{ state: 'done', count: 0, found: 0 }} needed={0} />);
    expect(screen.getByText('There was nothing to suggest.')).toBeInTheDocument();
  });
});

describe('AppAiFormBar needed count', () => {
  const base = { answered: 1, total: 9, busy: false, onAcceptAll: () => undefined, result: null };
  it('shows "5 need your answer" only while suggestions wait', () => {
    const { unmount } = renderWithProviders(<AppAiFormBar {...base} pending={2} needed={5} />);
    expect(screen.getByText('5 need your answer')).toBeInTheDocument();
    unmount();
    renderWithProviders(<AppAiFormBar {...base} pending={0} needed={5} />);
    expect(screen.queryByText('5 need your answer')).toBeNull();
  });
  it('shows nothing extra without needed', () => {
    renderWithProviders(<AppAiFormBar {...base} pending={2} />);
    expect(screen.queryByText(/need your answer/)).toBeNull();
  });
});

describe('AppDraftHint', () => {
  it('before the first draft', () => {
    renderWithProviders(<AppDraftHint drafted={false} needed={0} />);
    expect(
      screen.getByText(
        'AI drafts an answer only when your description covers it. The questions it tries to answer are under “Your answers”; the more your description covers, the fewer you answer yourself.',
      ),
    ).toBeInTheDocument();
  });
  it('after a draft that left gaps', () => {
    renderWithProviders(<AppDraftHint drafted needed={3} />);
    expect(
      screen.getByText('To have AI draft more, add to your description and draft again, or answer the rest under “Your answers”.'),
    ).toBeInTheDocument();
  });
  it('after a draft with no gaps shows nothing', () => {
    const { container } = renderWithProviders(<AppDraftHint drafted needed={0} />);
    expect(container.textContent).toBe('');
  });
});

describe('AppSendBar', () => {
  const missing = [
    { id: 'q1', name: 'Problem' },
    { id: 'q2', name: 'Sponsor', needsFix: true },
  ];
  it('ready: two buttons alone in one container, Check and send first', async () => {
    const send = vi.fn();
    const later = vi.fn();
    renderWithProviders(<AppSendBar missing={[]} onCheckAndSend={send} onSaveLater={later} onGoTo={() => undefined} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Check and send', 'Save and finish later']);
    expect(buttons[0]!.parentElement).toBe(buttons[1]!.parentElement);
    expect(buttons[0]!.parentElement!.children).toHaveLength(2);
    expect(buttons[0]).not.toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(buttons[0]!);
    await userEvent.click(buttons[1]!);
    expect(send).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
  });
  it('blocked: aria-disabled, described by the reason, one link button per item', async () => {
    const send = vi.fn();
    const go = vi.fn();
    renderWithProviders(<AppSendBar missing={missing} onCheckAndSend={send} onSaveLater={() => undefined} onGoTo={go} />);
    const primary = screen.getByRole('button', { name: 'Check and send' });
    expect(primary).toHaveAttribute('aria-disabled', 'true');
    const reason = document.getElementById(primary.getAttribute('aria-describedby') ?? '');
    expect(reason).not.toBeNull();
    expect(reason!.textContent).toContain('Check and send is unavailable until 2 questions are answered:');
    expect(reason!.textContent).toContain('Problem');
    expect(reason!.textContent).toContain('Sponsor (needs a fix)');
    await userEvent.click(primary);
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sponsor (needs a fix)' }));
    expect(go).toHaveBeenCalledWith('q2');
    await userEvent.click(screen.getByRole('button', { name: 'Problem' }));
    expect(go).toHaveBeenCalledWith('q1');
    expect(primary.parentElement).toBe(screen.getByRole('button', { name: 'Save and finish later' }).parentElement);
    expect(primary.parentElement!.children).toHaveLength(2);
  });
  it('reads as one sentence of inline links with the comma and the full stop right after each name', () => {
    const many: SendBarMissing[] = ['Title', 'Problem', 'Description', 'Who benefits', 'Sponsor', 'AI', 'Patient information'].map((name, i) => ({ id: `q${i}`, name }));
    renderWithProviders(<AppSendBar missing={many} onCheckAndSend={() => undefined} onSaveLater={() => undefined} onGoTo={() => undefined} />);
    const reason = document.getElementById(screen.getByRole('button', { name: 'Check and send' }).getAttribute('aria-describedby') ?? '')!;
    expect(reason.textContent).toBe('Check and send is unavailable until 7 questions are answered: Title, Problem, Description, Who benefits, Sponsor, AI, Patient information.');
    // no flex gap between the words and the punctuation: the reason is plain inline text
    expect(has(reason, 'display', 'flex')).toBe(false);
    for (const b of within(reason).getAllByRole('button')) {
      expect(has(b, 'display', 'inline')).toBe(true);
      expect(has(b, 'text-decoration-line', 'underline')).toBe(true);
      expect(has(b, 'outline-style', 'solid')).toBe(true);
      expect(b.nextSibling?.textContent?.startsWith(b.textContent === 'Patient information' ? '.' : ',')).toBe(true);
    }
  });
  it('marks each listed question that has a suggestion waiting, as plain text after its link, before the comma', () => {
    const names = ['Title', 'Problem', 'Description', 'Who benefits', 'Sponsor', 'AI', 'Patient information'];
    const many: SendBarMissing[] = names.map((name, i) => ({ id: `q${i}`, name, toCheck: name === 'Title' || name === 'Description' }));
    renderWithProviders(<AppSendBar missing={many} onCheckAndSend={() => undefined} onSaveLater={() => undefined} onGoTo={() => undefined} />);
    const reason = document.getElementById(screen.getByRole('button', { name: 'Check and send' }).getAttribute('aria-describedby') ?? '')!;
    expect(reason.textContent).toBe(
      'Check and send is unavailable until 7 questions are answered: Title (suggestion to check), Problem, Description (suggestion to check), Who benefits, Sponsor, AI, Patient information.',
    );
    // the link is the name alone; the mark is text after it
    expect(within(reason).getByRole('button', { name: 'Title' }).nextSibling?.textContent).toBe(' (suggestion to check)');
  });
  it('says "1 question is answered" for one', () => {
    renderWithProviders(<AppSendBar missing={[missing[0]!]} onCheckAndSend={() => undefined} onSaveLater={() => undefined} onGoTo={() => undefined} />);
    expect(screen.getByText(/Check and send is unavailable until 1 question is answered:/)).toBeInTheDocument();
  });
  it('is axe clean ready and blocked', async () => {
    const a = renderWithProviders(<AppSendBar missing={[]} onCheckAndSend={() => undefined} onSaveLater={() => undefined} onGoTo={() => undefined} />);
    expect(await axe(a.container)).toHaveNoViolations();
    a.unmount();
    const b = renderWithProviders(<AppSendBar missing={missing} onCheckAndSend={() => undefined} onSaveLater={() => undefined} onGoTo={() => undefined} />);
    expect(await axe(b.container)).toHaveNoViolations();
  });
});
