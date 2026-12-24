import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DraftContextView } from '@intake/shared/api/doors';
import { useState, type ReactElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { has } from '../../../test/cssOf.ts';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { mediaQuery } from '../../../theme/density.ts';
import { EvidenceProvider, RequestTextProvider, useEvidence, type RequestAnswer } from '../../evidence/index.ts';
import { AppDomainBrief, AppDraftContextLine, AppPastComparisons, DIRECT_REASON_TEXT } from './index.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const openTo = (id: string) => `/submissions/${id}/domains/security`;
const ref = (id: string, reference: string, title: string, extra: { outcome?: string } = {}) => ({ id, reference, title, stageLabel: 'Decided', ...extra });

// The desk: the request's answers and the one place that remembers which claim is shown. Two panes, so "Show" marks instead of opening in place.
const ANSWERS: RequestAnswer[] = [
  { questionId: 'q.notes', label: 'What will the vendor do?', text: 'The vendor stores the notes of each visit, and contractors will log in.' },
  { questionId: 'q.a', label: 'Uses patient data?', text: 'Yes' },
  { questionId: 'q.b', label: 'Stored in the cloud?', text: 'Yes' },
];
function Shown() {
  const ev = useEvidence();
  return <p data-testid="shown">{ev?.active ? `${ev.active.claimId}|${ev.active.questionId ?? ''}` : 'none'}</p>;
}
const onDesk = (ui: ReactElement) => (
  <RequestTextProvider answers={ANSWERS}>
    <EvidenceProvider>
      <Shown />
      {ui}
    </EvidenceProvider>
  </RequestTextProvider>
);
/** The desk, where a button rewrites every answer: what a reviewer sees when the requester changes what they wrote. */
function ChangingDesk({ children }: { children: ReactNode }) {
  const [changed, setChanged] = useState(false);
  return (
    <RequestTextProvider answers={changed ? ANSWERS.map((a) => ({ ...a, text: 'Something else entirely.' })) : ANSWERS}>
      <EvidenceProvider>
        <button type="button" onClick={() => setChanged(true)}>
          Change the request
        </button>
        {children}
      </EvidenceProvider>
    </RequestTextProvider>
  );
}
const twoPanes = () => vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === mediaQuery.desk, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
afterEach(() => vi.unstubAllGlobals());

describe('AppDraftContextLine: what the AI was given, in words', () => {
  const line = (context: DraftContextView) => renderWithProviders(<AppDraftContextLine context={context} domainLabel="Security" openTo={openTo} />);

  it('retrieval with visible past requests names each one with an Open link and says no count', () => {
    line({ mode: 'retrieval', reason: 'retrieval', refs: [ref('p1', 'INN-2026-0003', 'Badge printers'), ref('p2', 'INN-2026-0004', 'Shift report')] });
    expect(screen.getByText(/Drafted from this request and past requests Security reviewed\. You can open:/)).toBeInTheDocument();
    expect(screen.getByText(/INN-2026-0003 · Badge printers/)).toBeInTheDocument();
    const open = screen.getByRole('link', { name: 'Open INN-2026-0004 Shift report (opens in a new tab)' });
    expect(open).toHaveAttribute('href', '/submissions/p2/domains/security');
    expect(open).toHaveAttribute('target', '_blank');
    expect(document.body.textContent).not.toMatch(/\b2 past requests/);
  });

  it('retrieval with no visible past requests does not say how many were used', () => {
    line({ mode: 'retrieval', reason: 'retrieval', refs: [] });
    expect(screen.getByText('Drafted from this request and past requests Security reviewed. You cannot open any of them, so none are listed.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(document.body.textContent).not.toMatch(/\d/);
  });

  it.each(Object.entries(DIRECT_REASON_TEXT))('direct, reason %s, says "this request only" and the reason in words', (reason, words) => {
    line({ mode: 'direct', reason: reason as DraftContextView['reason'], refs: [] });
    expect(screen.getByText(`Drafted from this request only. ${words}`)).toBeInTheDocument();
  });

  describe('the points left out (desk only)', () => {
    const desk = (leftOut: number | undefined, look?: 'desk') =>
      renderWithProviders(
        <AppDraftContextLine context={{ mode: 'direct', reason: 'noMatch', refs: [], ...(leftOut !== undefined ? { leftOut } : {}) }} domainLabel="Security" openTo={openTo} {...(look ? { look } : {})} />,
      );

    it('says how many points were left out, and why, when there is a count', () => {
      desk(2, 'desk');
      expect(screen.getByText('2 AI points were left out because the words they quoted could not be found.')).toBeInTheDocument();
      expect(screen.getByText('Drafted from this request only. No past request was close enough to use.')).toBeInTheDocument();
    });

    it('says it in the singular for one', () => {
      desk(1, 'desk');
      expect(screen.getByText('1 AI point was left out because the words it quoted could not be found.')).toBeInTheDocument();
    });

    it('says nothing when there is no count, or the count is 0', () => {
      desk(undefined, 'desk').unmount();
      desk(0, 'desk');
      expect(document.body.textContent).not.toMatch(/left out/);
    });

    it('says nothing without the desk look, even with a count', () => {
      desk(3);
      expect(document.body.textContent).not.toMatch(/left out/);
    });
  });

  it('covers every reason the server can send', () => {
    expect(Object.keys(DIRECT_REASON_TEXT).sort()).toEqual([
      'failed',
      'noMatch',
      'notEnabled',
      'notIndexedYet',
      'notPermitted',
      'notSetUp',
      'notTunedYet',
      'requesterTriggered',
      'timeout',
    ]);
  });
});

describe('AppDomainBrief', () => {
  const items = [
    { id: 'b1', text: 'The vendor stores patient notes.', quote: 'stores the notes of each visit' },
    { id: 'b2', text: 'Access is for outside staff.', quote: 'contractors will log in' },
  ];
  const WHO_STAFF = /Drafted by AI from this request\. Nobody has checked it\. Only your team sees it; the person who made the request does not\./;
  const WHO_ADDABLE = 'Drafted by AI from this request. Nobody has checked it. Only your team sees it, unless you add a point to your sign-off note.';
  const group = (text: string) => screen.getByRole('group', { name: `AI draft for: ${text}` });

  it('shows each point as an AI draft that nobody has checked, with its quote from this request', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(screen.getByText('Brief')).toBeInTheDocument();
    const card = group('The vendor stores patient notes.');
    expect(within(card).getByText('AI draft, not checked')).toBeInTheDocument();
    expect(within(card).getByText('From this request:')).toBeInTheDocument();
    expect(within(card).getByText('stores the notes of each visit')).toBeInTheDocument();
    expect(card).toHaveAttribute('data-ai-state', 'draft');
    expect(screen.getAllByRole('group')).toHaveLength(2);
    expect(document.body.textContent).not.toMatch(/Drafted by AI, not checked/);
  });

  it('reads in this order: the state, where the words are from, the requester\'s words, the AI\'s reading, then the buttons', () => {
    renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={() => undefined} />);
    const text = group('The vendor stores patient notes.').textContent ?? '';
    const order = ['AI draft, not checked', 'From this request', 'stores the notes of each visit', "AI's reading: The vendor stores patient notes.", 'Add to my sign-off note', 'Dismiss'];
    const at = order.map((t) => text.indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('has no sparkle icon: the edge and the words say it is the AI', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(group('The vendor stores patient notes.').querySelector('svg')).toBeNull();
  });

  it('says who sees it as today when no point can be added: only the team, not the requester', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(screen.getByText(WHO_STAFF)).toBeInTheDocument();
  });

  it('says the requester can read a point you add, when points can be added, and every Add button points to that line', () => {
    renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={() => undefined} />);
    const who = screen.getByText(WHO_ADDABLE);
    expect(who.id).not.toBe('');
    expect(document.body.textContent).not.toMatch(/the person who made the request does not/);
    const adds = screen.getAllByRole('button', { name: /^Add to my sign-off note/ });
    expect(adds).toHaveLength(2);
    for (const add of adds) expect(add).toHaveAccessibleDescription(WHO_ADDABLE);
  });

  it('has no "Add to my sign-off note" when the note cannot be edited, and never an answer control', () => {
    renderWithProviders(<AppDomainBrief items={items} />);
    expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Use|Edit/ })).toBeNull();
  });

  it('Add hands over only the point text, keeps focus on the button, does not repeat, and says who can read it', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={onAdd} />);
    const button = screen.getByRole('button', { name: 'Add to my sign-off note: The vendor stores patient notes.' });
    await user.click(button);
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('The vendor stores patient notes.');
    const card = group('The vendor stores patient notes.');
    expect(within(card).getByRole('status')).toHaveTextContent('Added. The person who made the request can read your comment once you sign off.');
    expect(within(card).getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(button).toHaveFocus();
    await user.click(button);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(within(group('Access is for outside staff.')).getByRole('status')).toHaveTextContent('');
  });

  it('turns the edge solid and says "Added to your sign-off note" once a point is added; the others stay dotted', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={() => undefined} />);
    const card = group('The vendor stores patient notes.');
    expect(has(card, 'border-top-style', 'dotted')).toBe(true);
    await user.click(within(card).getByRole('button', { name: /^Add to my sign-off note/ }));
    expect(card).toHaveAttribute('data-ai-state', 'kept');
    expect(within(card).getByText('Added to your sign-off note')).toBeInTheDocument();
    expect(within(card).queryByText('AI draft, not checked')).toBeNull();
    expect(has(card, 'border-top-style', 'solid')).toBe(true);
    expect(has(card, 'border-top-style', 'dotted')).toBe(false);
    const other = group('Access is for outside staff.');
    expect(other).toHaveAttribute('data-ai-state', 'draft');
    expect(has(other, 'border-top-style', 'dotted')).toBe(true);
  });

  it('Dismiss hides the point on this screen and moves focus to the Brief heading', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppDomainBrief items={items} />);
    await user.click(screen.getByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
    expect(screen.queryByText('The vendor stores patient notes.')).toBeNull();
    expect(screen.getByText('Access is for outside staff.')).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByText('Brief')).toHaveFocus());
  });

  it('says so when every point was dismissed', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppDomainBrief items={[items[0]!]} />);
    await user.click(screen.getByRole('button', { name: /Dismiss brief point/ }));
    expect(screen.getByText('You dismissed every point in the brief.')).toBeInTheDocument();
  });

  it('says so when the brief is empty', () => {
    renderWithProviders(<AppDomainBrief items={[]} />);
    expect(screen.getByText('The AI had no points for the brief on this request.')).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<AppDomainBrief items={items} onAddToSignOffNote={() => undefined} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  describe('on the desk', () => {
    const found = { id: 'b1', text: 'The vendor stores patient notes.', quote: 'stores the notes of each visit', quoteLabel: 'What will the vendor do?', quoteQuestionId: 'q.notes' };
    const twin = { id: 'b2', text: 'Patient data is used.', quote: 'Yes', quoteLabel: 'Stored in the cloud?', quoteQuestionId: 'q.b' };
    const goneItem = { id: 'b3', text: 'There is a hidden risk.', quote: 'a sentence that was taken out' };
    const GONE_ADD = 'These words are no longer in the request, so this point cannot be added.';
    const show = (name: RegExp | string) => screen.getByRole('button', { name });

    it('one press on "Show in the request" shows the words: the claim and the answer the server named are given to the desk', async () => {
      twoPanes();
      const user = userEvent.setup();
      renderWithProviders(onDesk(<AppDomainBrief items={[found, twin]} look="desk" />));
      await user.click(show(/^Show in the request: What will the vendor do\?/));
      expect(screen.getByTestId('shown')).toHaveTextContent('b1|q.notes');
      // The same words are in two answers: the stored id decides which one.
      await user.click(show(/^Show in the request: Stored in the cloud\?/));
      expect(screen.getByTestId('shown')).toHaveTextContent('b2|q.b');
    });

    it('puts the button between the requester\'s words and the AI\'s reading', () => {
      twoPanes();
      renderWithProviders(onDesk(<AppDomainBrief items={[found]} look="desk" />));
      const text = group('The vendor stores patient notes.').textContent ?? '';
      expect(text.indexOf('stores the notes of each visit')).toBeLessThan(text.indexOf('Show in the request'));
      expect(text.indexOf('Show in the request')).toBeLessThan(text.indexOf("AI's reading"));
    });

    it('has no such button without the desk look, even where the desk\'s providers are', () => {
      twoPanes();
      renderWithProviders(onDesk(<AppDomainBrief items={[found]} />));
      expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    });

    it('has no such button outside the desk\'s providers, with the look on', () => {
      twoPanes();
      renderWithProviders(<AppDomainBrief items={[found]} look="desk" onAddToSignOffNote={() => undefined} />);
      expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
      expect(screen.getByRole('button', { name: /^Add to my sign-off note/ })).not.toHaveAttribute('aria-disabled');
    });

    it('words that are gone: no show button, one sentence, Add unavailable and tied to that sentence', async () => {
      twoPanes();
      const user = userEvent.setup();
      const onAdd = vi.fn();
      renderWithProviders(onDesk(<AppDomainBrief items={[found, goneItem]} look="desk" onAddToSignOffNote={onAdd} />));
      const card = group('There is a hidden risk.');
      const sentence = within(card).getByText(GONE_ADD);
      expect(screen.getAllByText(/no longer in the request/)).toHaveLength(1);
      expect(within(card).queryByRole('button', { name: /Show in the request/ })).toBeNull();
      const add = within(card).getByRole('button', { name: /^Add to my sign-off note/ });
      expect(add).toHaveAttribute('aria-disabled', 'true');
      expect(add).toHaveAccessibleDescription(GONE_ADD);
      expect(add.getAttribute('aria-describedby')).toBe(sentence.id);
      await user.click(add);
      expect(onAdd).not.toHaveBeenCalled();
      // The point whose words are there is not blocked.
      expect(within(group('The vendor stores patient notes.')).getByRole('button', { name: /^Add to my sign-off note/ })).not.toHaveAttribute('aria-disabled');
    });

    it('where nothing can be added, the sentence is the short one and there is no Add', () => {
      twoPanes();
      renderWithProviders(onDesk(<AppDomainBrief items={[goneItem]} look="desk" />));
      expect(screen.getByText('These words are no longer in the request.')).toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/cannot be added/);
      expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
    });

    it('offers "Draft again" on a card whose words are gone, only where a draft may be made, and it asks for one', async () => {
      twoPanes();
      const user = userEvent.setup();
      const again = vi.fn();
      const view = renderWithProviders(onDesk(<AppDomainBrief items={[found, goneItem]} look="desk" onAddToSignOffNote={() => undefined} onDraftAgain={again} />));
      expect(within(group('The vendor stores patient notes.')).queryByRole('button', { name: 'Draft again' })).toBeNull();
      await user.click(within(group('There is a hidden risk.')).getByRole('button', { name: 'Draft again' }));
      expect(again).toHaveBeenCalledOnce();
      view.unmount();
      renderWithProviders(onDesk(<AppDomainBrief items={[goneItem]} look="desk" onAddToSignOffNote={() => undefined} />));
      expect(screen.queryByRole('button', { name: 'Draft again' })).toBeNull();
    });

    it('a point added before its words went stays added, and does not start saying it cannot be added', async () => {
      twoPanes();
      const user = userEvent.setup();
      renderWithProviders(
        <ChangingDesk>
          <AppDomainBrief items={[found, twin]} look="desk" onAddToSignOffNote={() => undefined} />
        </ChangingDesk>,
      );
      await user.click(screen.getByRole('button', { name: /^Add to my sign-off note: The vendor/ }));
      await user.click(screen.getByRole('button', { name: 'Change the request' }));
      // The one not added is now blocked, in words; the one added stays added and is not told it cannot be.
      expect(within(group('Patient data is used.')).getByText(GONE_ADD)).toBeInTheDocument();
      const kept = group('The vendor stores patient notes.');
      expect(kept).toHaveAttribute('data-ai-state', 'kept');
      expect(within(kept).queryByText(/no longer in the request/)).toBeNull();
      expect(within(kept).getByRole('status')).toHaveTextContent(/^Added\./);
    });

    it('dismissing the claim that is shown clears it; dismissing another does not', async () => {
      twoPanes();
      const user = userEvent.setup();
      renderWithProviders(onDesk(<AppDomainBrief items={[found, twin]} look="desk" />));
      await user.click(show(/^Show in the request: What will the vendor do\?/));
      await user.click(screen.getByRole('button', { name: 'Dismiss brief point: Patient data is used.' }));
      expect(screen.getByTestId('shown')).toHaveTextContent('b1|q.notes');
      await user.click(screen.getByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
      expect(screen.getByTestId('shown')).toHaveTextContent('none');
    });

    it('no button is the page\'s red one: Add and Draft again are outlined, Dismiss is quiet', () => {
      twoPanes();
      renderWithProviders(onDesk(<AppDomainBrief items={[found, goneItem]} look="desk" onAddToSignOffNote={() => undefined} onDraftAgain={() => undefined} />));
      const variants = screen.getAllByRole('button').map((b) => b.getAttribute('data-variant'));
      expect(variants.length).toBeGreaterThanOrEqual(5);
      expect(variants.every((v) => v === 'secondary' || v === 'ghost')).toBe(true);
      expect(screen.getByRole('button', { name: /^Add to my sign-off note: The vendor/ })).toHaveAttribute('data-variant', 'secondary');
      expect(screen.getByRole('button', { name: /^Dismiss brief point: The vendor/ })).toHaveAttribute('data-variant', 'ghost');
    });

    it('has no axe violations: words found, words gone, and a point added', async () => {
      twoPanes();
      const user = userEvent.setup();
      const { container } = renderWithProviders(onDesk(<AppDomainBrief items={[found, goneItem]} look="desk" onAddToSignOffNote={() => undefined} onDraftAgain={() => undefined} />));
      expect(await axe(container, noContrast)).toHaveNoViolations();
      await user.click(screen.getByRole('button', { name: /^Add to my sign-off note: The vendor/ }));
      expect(await axe(container, noContrast)).toHaveNoViolations();
    });
  });
});

describe('AppPastComparisons', () => {
  const refs = [ref('p1', 'INN-2026-0003', 'Badge printers', { outcome: 'Approved' })];
  const items = [
    { id: 'c1', requestId: 'p1', point: 'Also stored visit notes with a vendor.', quoteHere: 'stores the notes of each visit', quoteThere: 'keeps visit notes on its servers' },
    { id: 'c2', requestId: 'p9', point: 'A request you may not open.', quoteThere: 'secret words' },
  ];
  const open = () => userEvent.setup().click(screen.getByText(/Compared with past requests/));
  const card = () => screen.getByRole('group', { name: 'AI draft for: comparison with INN-2026-0003 Badge printers' });

  it('names the past request, shows both quotes and an Open link, and hides a note whose request is not in the visible list', async () => {
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} />);
    expect(screen.getByText('Compared with past requests (1)')).toBeInTheDocument();
    await open();
    expect(screen.getByText('INN-2026-0003 · Badge printers (Decided: Approved)')).toBeInTheDocument();
    expect(screen.getByText('Also stored visit notes with a vendor.')).toBeInTheDocument();
    expect(screen.getByText('This request:')).toBeInTheDocument();
    expect(screen.getByText('stores the notes of each visit')).toBeInTheDocument();
    expect(screen.getByText('That request:')).toBeInTheDocument();
    expect(screen.getByText('keeps visit notes on its servers')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open INN-2026-0003 Badge printers (opens in a new tab)' })).toHaveAttribute('href', '/submissions/p1/domains/security');
    expect(document.body.textContent).not.toMatch(/secret words|may not open/);
    expect(screen.getByText(/Drafted by AI\. Nobody has checked it\./)).toBeInTheDocument();
  });

  it('is an AI draft with a dotted edge, with the words from this request first and the AI\'s reading after both quotes', async () => {
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={() => undefined} />);
    await open();
    expect(card()).toHaveAttribute('data-ai-state', 'draft');
    expect(has(card(), 'border-top-style', 'dotted')).toBe(true);
    expect(within(card()).getByText('AI draft, not checked')).toBeInTheDocument();
    const text = card().textContent ?? '';
    const order = ['AI draft, not checked', 'INN-2026-0003 · Badge printers', 'stores the notes of each visit', 'keeps visit notes on its servers', "AI's reading: Also stored visit notes with a vendor.", 'Open', 'Add to my sign-off note'];
    const at = order.map((t) => text.indexOf(t));
    expect(at.every((n) => n >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(card().querySelector('svg')).toBeNull();
  });

  it('leaves out "This request:" when there is no quote from this request, and shows the other request\'s words first then', async () => {
    renderWithProviders(<AppPastComparisons items={[{ id: 'c3', requestId: 'p1', point: 'Similar scope.', quoteThere: 'same scope' }]} refs={refs} openTo={openTo} />);
    await open();
    expect(screen.queryByText('This request:')).toBeNull();
    expect(screen.getByText('That request:')).toBeInTheDocument();
    const text = card().textContent ?? '';
    expect(text.indexOf('same scope')).toBeLessThan(text.indexOf("AI's reading: Similar scope."));
  });

  it('shows nothing at all when no note has a request in the list', () => {
    const { container } = renderWithProviders(<AppPastComparisons items={[items[1]!]} refs={refs} openTo={openTo} />);
    expect(container.textContent).toBe('');
    const again = renderWithProviders(<AppPastComparisons items={items} refs={[]} openTo={openTo} />);
    expect(again.container.textContent).toBe('');
  });

  it('Add hands over a line that does not name the other request, and says to check it before signing', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={onAdd} />);
    await open();
    const button = screen.getByRole('button', { name: 'Add to my sign-off note: comparison with INN-2026-0003 Badge printers' });
    await user.click(button);
    expect(onAdd).toHaveBeenCalledExactlyOnceWith('Compared with a past request: Also stored visit notes with a vendor.');
    expect(onAdd.mock.calls[0]?.[0]).not.toMatch(/INN-2026-0003|Badge printers/);
    expect(screen.getByRole('status')).toHaveTextContent('Added. Check it before you sign: it is about another request, and the person who made this one can read your comment.');
    expect(button).toHaveFocus();
    await user.click(button);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('turns the edge solid once the comparison is added', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={() => undefined} />);
    await open();
    await user.click(within(card()).getByRole('button', { name: /^Add to my sign-off note/ }));
    expect(card()).toHaveAttribute('data-ai-state', 'kept');
    expect(within(card()).getByText('Added to your sign-off note')).toBeInTheDocument();
    expect(has(card(), 'border-top-style', 'solid')).toBe(true);
    expect(has(card(), 'border-top-style', 'dotted')).toBe(false);
  });

  it('says the requester can read an added comparison, and every Add button points to that line', async () => {
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={() => undefined} />);
    await open();
    const note = screen.getByText(/Only your team sees them, unless you add one to your sign-off note\./);
    expect(screen.getByRole('button', { name: /^Add to my sign-off note/ })).toHaveAccessibleDescription(note.textContent ?? '');
  });

  it('keeps today\'s "only your team sees them" where nothing can be added', async () => {
    renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} />);
    await open();
    expect(screen.getByText(/Only your team sees them\./)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/unless you add/);
  });

  it('has no axe violations, open', async () => {
    const { container } = renderWithProviders(<AppPastComparisons items={items} refs={refs} openTo={openTo} onAddToSignOffNote={() => undefined} />);
    await open();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  describe('on the desk', () => {
    const here = {
      id: 'c1',
      requestId: 'p1',
      point: 'Also stored visit notes with a vendor.',
      quoteHere: 'stores the notes of each visit',
      quoteHereLabel: 'What will the vendor do?',
      quoteHereQuestionId: 'q.notes',
      quoteThere: 'keeps visit notes on its servers',
      quoteThereLabel: 'What does it do?',
    };
    const goneHere = { ...here, id: 'c4', quoteHere: 'a sentence that was taken out', quoteHereQuestionId: 'q.notes' };
    const GONE_ADD = 'These words are no longer in the request, so this point cannot be added.';

    it('shows the words of this request with one "Show in the request", and the other request\'s words with none', async () => {
      twoPanes();
      const user = userEvent.setup();
      renderWithProviders(onDesk(<AppPastComparisons items={[here]} refs={refs} openTo={openTo} look="desk" onAddToSignOffNote={() => undefined} />));
      await open();
      const buttons = within(card()).getAllByRole('button', { name: /Show in the request/ });
      expect(buttons).toHaveLength(1);
      await user.click(buttons[0]!);
      expect(screen.getByTestId('shown')).toHaveTextContent('c1|q.notes');
      // Order: this request's words, the button, that request's words, then the reading.
      const text = card().textContent ?? '';
      expect(text.indexOf('stores the notes of each visit')).toBeLessThan(text.indexOf('Show in the request'));
      expect(text.indexOf('Show in the request')).toBeLessThan(text.indexOf('keeps visit notes on its servers'));
      expect(text.indexOf('keeps visit notes on its servers')).toBeLessThan(text.indexOf("AI's reading"));
    });

    it('offers no button at all on a comparison that has only the other request\'s words', async () => {
      twoPanes();
      renderWithProviders(onDesk(<AppPastComparisons items={[{ id: 'c3', requestId: 'p1', point: 'Similar scope.', quoteThere: 'Yes' }]} refs={refs} openTo={openTo} look="desk" />));
      await open();
      expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    });

    it('has no such button without the desk look', async () => {
      twoPanes();
      renderWithProviders(onDesk(<AppPastComparisons items={[here]} refs={refs} openTo={openTo} />));
      await open();
      expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
    });

    it('words of this request that are gone: one sentence, Add unavailable and tied to it, "Draft again" where a draft may be made', async () => {
      twoPanes();
      const user = userEvent.setup();
      const onAdd = vi.fn();
      const again = vi.fn();
      renderWithProviders(onDesk(<AppPastComparisons items={[goneHere]} refs={refs} openTo={openTo} look="desk" onAddToSignOffNote={onAdd} onDraftAgain={again} />));
      await open();
      const sentence = within(card()).getByText(GONE_ADD);
      expect(screen.getAllByText(/no longer in the request/)).toHaveLength(1);
      expect(within(card()).queryByRole('button', { name: /Show in the request/ })).toBeNull();
      const add = within(card()).getByRole('button', { name: /^Add to my sign-off note/ });
      expect(add).toHaveAttribute('aria-disabled', 'true');
      expect(add.getAttribute('aria-describedby')).toBe(sentence.id);
      await user.click(add);
      expect(onAdd).not.toHaveBeenCalled();
      await user.click(within(card()).getByRole('button', { name: 'Draft again' }));
      expect(again).toHaveBeenCalledOnce();
    });

    it('with nothing to add to, says only that the words are gone', async () => {
      twoPanes();
      renderWithProviders(onDesk(<AppPastComparisons items={[goneHere]} refs={refs} openTo={openTo} look="desk" />));
      await open();
      expect(screen.getByText('These words are no longer in the request.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Draft again' })).toBeNull();
    });

    it('does not call the other request\'s words gone, whatever they say', async () => {
      twoPanes();
      renderWithProviders(onDesk(<AppPastComparisons items={[{ ...here, quoteThere: 'words that are in no answer here' }]} refs={refs} openTo={openTo} look="desk" onAddToSignOffNote={() => undefined} />));
      await open();
      expect(document.body.textContent).not.toMatch(/no longer in the request/);
      expect(within(card()).getByRole('button', { name: /^Add to my sign-off note/ })).not.toHaveAttribute('aria-disabled');
    });

    it('has no axe violations, with the words found, gone and added', async () => {
      twoPanes();
      const user = userEvent.setup();
      const { container } = renderWithProviders(onDesk(<AppPastComparisons items={[here, goneHere]} refs={refs} openTo={openTo} look="desk" onAddToSignOffNote={() => undefined} onDraftAgain={() => undefined} />));
      await open();
      expect(await axe(container, noContrast)).toHaveNoViolations();
      await user.click(screen.getAllByRole('button', { name: /^Add to my sign-off note/ })[0]!);
      expect(await axe(container, noContrast)).toHaveNoViolations();
    });
  });
});
