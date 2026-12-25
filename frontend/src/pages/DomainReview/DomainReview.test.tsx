import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { draftScore, FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { rulesFor } from '../../test/cssOf.ts';
import { briefSuggestion, FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeReviewApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const open = async () => {
  renderApp('/submissions/r1/domains/security');
  return screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
};

describe('the review page: what the reviewer reads, in order', () => {
  it('reads in the order of the desk: the request, why this domain was asked, what it needs, the other domains, then the sign-off', async () => {
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' })];
    await open();
    await screen.findByText('HECVAT attached');
    const text = document.body.textContent ?? '';
    const at = (t: string) => text.indexOf(t);
    expect(at('The request')).toBeGreaterThan(-1);
    expect(at('The request')).toBeLessThan(at('Why Security was asked'));
    expect(at('Why Security was asked')).toBeLessThan(at('What Security needs'));
    expect(at('What Security needs')).toBeLessThan(at('Other IT domains'));
    expect(at('Other IT domains')).toBeLessThan(at('Your sign-off'));
    expect(screen.getByText('Routed to Security: this is not an existing service scope.')).toBeInTheDocument();
  });

  it('QA 3: the work stays open while the review is not signed off, even when the requirement is complete; with one requirement its "Work on" line is hidden and cannot be closed', async () => {
    const user = userEvent.setup();
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached', state: 'complete' })];
    await open();
    const line = await screen.findByText('Work on HECVAT attached');
    const work = line.closest('details') as HTMLDetailsElement;
    expect(work.open).toBe(true);
    const summary = line.closest('summary') as HTMLElement;
    expect(summary).toHaveAttribute('tabindex', '-1');
    summary.click();
    await user.keyboard('{Enter}');
    expect(work.open).toBe(true);
  });

  it('keeps the flag beside the reason, not in a panel at the bottom, and calls the pane "The request" and its page "About the request" (UX-6)', async () => {
    fake.definition.views[0]!.title = 'Your request';
    const user = userEvent.setup();
    await open();
    const why = await screen.findByRole('region', { name: 'Why Security was asked' });
    expect(within(why).getByRole('button', { name: 'Not for Security? Flag as misrouted…' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Not the right IT domain?' })).toBeNull();
    expect(screen.queryByText('Your request', { exact: false })).toBeNull();
    const request = screen.getByRole('region', { name: 'The request' });
    expect(within(request).getByText(/^About the request/, { selector: 'summary *, summary' })).toBeInTheDocument();
    // Order: the request, why, what the domain needs, the other domains, the sign-off (last, as the keyboard and a screen reader meet it).
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Why Security was asked')).toBeLessThan(text.indexOf('Flag as misrouted'));
    expect(text.indexOf('Flag as misrouted')).toBeLessThan(text.indexOf('Other IT domains'));
    expect(text.indexOf('Other IT domains')).toBeLessThan(text.indexOf('Your sign-off'));
    await user.click(within(why).getByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
  });

  describe('the trigger label in "Why ... was asked"', () => {
    const panel = () => screen.getByRole('region', { name: 'Why Security was asked' });
    it('says To check, with the question and Unsure, for a domain asked only because of an Unsure answer', async () => {
      Object.assign(fake.of('security'), { routedKind: 'toCheck', routedReason: '"Will it use AI?" is Unsure (rule: one of Yes, Unsure)' });
      await open();
      expect(within(panel()).getByText('To check')).toBeInTheDocument();
      expect(within(panel()).getByText(/"Will it use AI\?" is Unsure/)).toBeInTheDocument();
    });
    it('says Needed, with the question and the answer, for a domain asked because of a Yes', async () => {
      Object.assign(fake.of('security'), { routedKind: 'needed', routedReason: '"Will it use AI?" is Yes (rule: one of Yes, Unsure)' });
      await open();
      expect(within(panel()).getByText('Needed')).toBeInTheDocument();
      expect(within(panel()).getByText(/"Will it use AI\?" is Yes/)).toBeInTheDocument();
    });
    it('says Also needed, with the count, for a domain asked because other domains are involved', async () => {
      Object.assign(fake.of('security'), { routedKind: 'alsoNeeded', routedReason: 'More than one IT domain is involved (5).' });
      await open();
      expect(within(panel()).getByText('Also needed')).toBeInTheDocument();
      expect(within(panel()).getByText(/involved \(5\)/)).toBeInTheDocument();
    });
    it('says Changed by hand, with the coordinator reason, for a domain added by hand', async () => {
      Object.assign(fake.of('security'), { routedKind: 'changedByHand', routedReason: 'Changed by hand by the intake coordinator (Contract touches patient data).' });
      await open();
      expect(within(panel()).getByText('Changed by hand')).toBeInTheDocument();
      expect(within(panel()).getByText(/Contract touches patient data/)).toBeInTheDocument();
    });
    it('shows no label when the server sent none', async () => {
      await open();
      for (const word of ['Needed', 'To check', 'Also needed', 'Changed by hand']) expect(within(panel()).queryByText(word)).toBeNull();
    });
  });

  describe('a domain the AI added (ARCH ai-routing-adds §8)', () => {
    const panel = () => screen.getByRole('region', { name: 'Why Security was asked' });
    const QUOTES = [
      { quote: 'Nurses re-enter the same steps', sourceQuestionId: 'strat.problem', sourceLabel: 'What problem does this solve?' },
      { quote: 'we will sign a yearly contract', sourceQuestionId: 'fit.value', sourceLabel: 'What value does it bring?' },
    ];
    const addedByAi = () =>
      Object.assign(fake.of('security'), {
        routedKind: 'addedByAi',
        routedReason: 'Added automatically by AI (route to Security).',
        aiAdded: { evidence: QUOTES, inference: 'A new connected device is not an existing service.', criterionShort: 'A new device will connect to University networks.', confidence: 'strong' },
      });

    it('says at once that the AI added it and shows the first quote in the open, with its question above it; the rest is in one fold', async () => {
      const user = userEvent.setup();
      addedByAi();
      await open();
      const before = panel().textContent ?? '';
      const open1 = [
        'Added automatically by AI',
        'The request says, for “What problem does this solve?”:',
        '“Nurses re-enter the same steps”',
        'Show in the request',
        "Read the AI's reason",
        'Not for Security? Flag as misrouted…',
      ].map((t) => before.indexOf(t));
      expect(open1.every((i) => i >= 0)).toBe(true);
      expect([...open1].sort((a, b) => a - b)).toEqual(open1);
      const fold = within(panel()).getByText("Read the AI's reason").closest('details') as HTMLDetailsElement;
      expect(fold.open).toBe(false);
      // The fixed reason would only repeat the badge; the first quote was short, so it is not said again inside the fold.
      expect(within(panel()).queryByText(/Added automatically by AI \(route to/)).toBeNull();
      expect(within(fold).queryByText(/Nurses re-enter the same steps/)).toBeNull();
      await user.click(within(panel()).getByText("Read the AI's reason"));
      const inside = fold.textContent ?? '';
      const order = ['we will sign a yearly contract', 'Written by AI, not checked', "AI's reading: A new connected device is not an existing service.", 'Why that routes here: A new device will connect to University networks.'].map((t) => inside.indexOf(t));
      expect(order.every((i) => i >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(within(panel()).getAllByRole('group').flatMap((g) => g.getAttribute('aria-label') ?? [])).toEqual(['Written by AI for: why it was added']);
    });

    it('keyboard order in the panel: the quote\'s button, the fold, Assign to me, then the flag', async () => {
      const user = userEvent.setup();
      addedByAi();
      await open();
      const stops: string[] = [];
      for (let i = 0; i < 20 && !stops.includes('Not for Security? Flag as misrouted…'); i += 1) {
        await user.tab();
        if (panel().contains(document.activeElement)) stops.push((document.activeElement as HTMLElement).textContent ?? '');
      }
      // the button holds both of its labels ("Show…" and "Shown…") so it never changes width
      expect(stops.map((t) => t.slice(0, 19))).toEqual(['Show in the request', "Read the AI's reason".slice(0, 19), 'Assign to me', 'Not for Security? F']);
    });

    it('passes axe', async () => {
      addedByAi();
      await open();
      expect(await axe(document.body, noContrast)).toHaveNoViolations();
    });

    it('with no AI add the panel is exactly as before: the rule\'s reason, no AI words', async () => {
      await open();
      expect(within(panel()).getByText('Routed to Security: this is not an existing service scope.')).toBeInTheDocument();
      expect(within(panel()).queryByText(/written by AI/)).toBeNull();
      expect(within(panel()).queryByText('Added automatically by AI')).toBeNull();
    });

    it('marks the AI-added domain in "Other IT domains", for the reviewer of another domain', async () => {
      Object.assign(fake.of('legal'), { routedKind: 'addedByAi' });
      await open();
      const others = screen.getByRole('region', { name: 'Other IT domains' });
      expect(within(within(others).getByText('Legal').closest('li')!).getByText('Added by AI')).toBeInTheDocument();
      expect(within(others).queryByText(/written by AI/)).toBeNull();
    });
  });

  it('reads the request answers without any input to change them', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByText(/^Your idea/));
    expect(screen.getByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    const panel = screen.getByRole('region', { name: 'The request' });
    expect(within(panel).queryAllByRole('textbox')).toHaveLength(0);
  });

  it('shows the other domains as read-only text, with no control to sign for them', async () => {
    fake.of('legal').status = 'signedOff';
    Object.assign(fake.of('legal'), { reviewer: 'Lena Fox', comment: 'Contract terms are fine.', signedOffAt: '2026-12-02T09:00:00.000Z' });
    await open();
    const others = screen.getByRole('region', { name: 'Other IT domains' });
    expect(within(others).getByText('Legal')).toBeInTheDocument();
    expect(within(others).getByText('Signed off')).toBeInTheDocument();
    expect(within(others).getByText('“Contract terms are fine.”')).toBeInTheDocument();
    expect(within(others).queryAllByRole('button')).toHaveLength(0);
    expect(within(others).queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(others).queryAllByRole('textbox')).toHaveLength(0);
  });
});

describe('sign-off', () => {
  it('has no tick box; the button alone records the sign-off with the comment and the review version (D-77)', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('button', { name: 'Sign off for Security' });
    expect(within(screen.getByRole('region', { name: 'Your sign-off' })).queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/I have reviewed this request and sign off/)).toBeNull();
    expect(fake.writes()).toHaveLength(0);
    await user.type(screen.getByRole('textbox', { name: /Comment/ }), 'Looks fine to us.');
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'POST', path: '/submissions/r1/domains/security/sign-off', body: { comment: 'Looks fine to us.', expectedVersion: 1 } });
    expect(await screen.findByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw sign-off…' })).toBeInTheDocument();
  });

  it('moves focus to the message that says it was signed and how to withdraw', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    const message = (await screen.findByText(/Signed off by Rae Security/)).closest('[role="status"]') as HTMLElement;
    await waitFor(() => expect(message).toHaveFocus());
    expect(message).toHaveTextContent('You can withdraw it, with a reason, until the decision is recorded.');
  });

  it('shows who has the review as soon as the sign-off takes it, without a reload', async () => {
    const user = userEvent.setup();
    fake.autoAssign = true;
    await open();
    expect(await screen.findByText('Not assigned.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByText('Assigned to you.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Assign to me, / })).toBeNull();
  });

  it('keeps the keyboard order: the comment box, then the Sign off button, then (once signed) Withdraw', async () => {
    const user = userEvent.setup();
    await open();
    const comment = await screen.findByRole('textbox', { name: /Comment \(optional\)/ });
    comment.focus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toHaveFocus();
  });

  it('while blocked, the reason is tied to the button with aria-describedby', async () => {
    fake.of('security').signOffBlocked = ['Security sign-off needs: HECVAT attached'];
    await open();
    const button = await screen.findByRole('button', { name: 'Sign off for Security' });
    expect(button).toHaveAccessibleDescription(/Security sign-off needs: HECVAT attached/);
  });

  it('shows the server\'s reasons and the domain\'s requirement checklist when sign-off is blocked', async () => {
    fake.of('security').signOffBlocked = ['Security sign-off needs: HECVAT attached; IRQ completed'];
    fake.of('security').requirements = [
      requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' }),
      requirementView({ requirementId: 'sec.irq', domain: 'security', kind: 'questions', label: 'IRQ completed', state: 'inProgress' }),
    ];
    await open();
    const panel = await screen.findByRole('region', { name: 'Your sign-off' });
    expect(await within(panel).findByText(/Security sign-off needs: HECVAT attached; IRQ completed/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Sign off for Security' })).toHaveAttribute('aria-disabled', 'true');
    const needs = screen.getByRole('region', { name: 'What Security needs' });
    expect(within(needs).getByText('HECVAT attached')).toBeInTheDocument();
    expect(within(needs).getByText('IRQ completed')).toBeInTheDocument();
    await userEvent.setup().click(within(panel).getByRole('button', { name: 'Sign off for Security' }));
    expect(fake.writes()).toHaveLength(0);
  });

  it('says in words when the review changed meanwhile, and reads it again', async () => {
    const user = userEvent.setup();
    await open();
    await screen.findByRole('button', { name: 'Sign off for Security' });
    fake.conflictOnce = true;
    await user.click(screen.getByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByText(/This review changed since you opened it/)).toBeInTheDocument();
  });

  it('flags a sign-off made on older answers, in words', async () => {
    Object.assign(fake.of('security'), { status: 'stale', reviewer: 'Rae Security', signedOffAt: '2026-12-02T09:00:00.000Z' });
    await open();
    expect(await screen.findByText("Security's sign-off needs another look.")).toBeInTheDocument();
    expect(screen.getByText(/The answers changed after it was given/)).toBeInTheDocument();
    expect(screen.getAllByText('Needs another look').length).toBeGreaterThan(0);
    expect(screen.queryByText(/out of date/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toBeInTheDocument();
  });
});

describe('withdrawing a sign-off', () => {
  beforeEach(() => {
    Object.assign(fake.of('security'), { status: 'signedOff', reviewer: 'Rae Security', signedOffAt: '2026-12-02T09:00:00.000Z', comment: 'Fine.' });
  });

  it('requires a reason, then withdraws', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Withdraw sign-off…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw sign-off on INN-2026-0007' }));
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'The HECVAT was out of date.');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw sign-off on INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'DELETE', path: '/submissions/r1/domains/security/sign-off', body: { reason: 'The HECVAT was out of date.', expectedVersion: 1 } });
    expect(await screen.findByText(/Withdrawn by Rae Security/)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Sign off for Security' })).toBeInTheDocument();
  });

  it('is not offered once the decision is recorded', async () => {
    fake.stage = 'decided';
    await open();
    expect(await screen.findByText(/This review is closed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Withdraw sign-off/ })).toBeNull();
  });
});

describe('Flag as misrouted', () => {
  it('sends a message to the analyst and says what happens next, not a dead end', async () => {
    const user = userEvent.setup();
    await open();
    await user.click(await screen.findByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/sends a message to the business analyst/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    expect(await within(dialog).findByText('A reason is required.')).toBeInTheDocument();
    expect(fake.writes()).toHaveLength(0);
    await user.type(within(dialog).getByRole('textbox'), 'No new access to non-public data.');
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'POST', path: '/submissions/r1/domains/security/misroute-flags', body: { reason: 'No new access to non-public data.' } });
    expect(await screen.findByText(/Sent to the business analyst/)).toBeInTheDocument();
    expect(await screen.findByText('Open: waiting for the analyst')).toBeInTheDocument();
    // signing off stays possible
    expect(await screen.findByRole('button', { name: 'Sign off for Security' })).not.toHaveAttribute('aria-disabled', 'true');
    // one open flag at a time, and the button says why
    expect(screen.getByRole('button', { name: 'Not for Security? Flag as misrouted…' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(/You already have an open flag/)).toBeInTheDocument();
  });

  it('shows the analyst\'s answer when the flag is resolved', async () => {
    fake.flags.push({ id: 'f1', domain: 'security', domainLabel: 'Security', reason: 'Not ours.', by: { oid: 'sec-oid', name: 'Rae Security' }, at: '2026-12-03T09:00:00.000Z', status: 'resolved', resolution: { kind: 'keep', reason: 'It stores patient data.', by: { oid: 'b', name: 'Bea Lin' }, at: '2026-12-04T09:00:00.000Z' } });
    await open();
    expect(await screen.findByText('Resolved: domain kept')).toBeInTheDocument();
    expect(screen.getByText('Analyst Bea Lin: “It stores patient data.”')).toBeInTheDocument();
  });
});

describe('access and accessibility', () => {
  it('says "not available" to a reviewer of another domain', async () => {
    usePersonaStore.setState({ personaId: 'reviewer-legal' });
    renderApp('/submissions/r1/domains/legal');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe, with requirements, a flag and a stale peer on the page', async () => {
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' })];
    Object.assign(fake.of('legal'), { status: 'stale', reviewer: 'Lena Fox' });
    const { container } = renderApp('/submissions/r1/domains/security');
    await screen.findByText('HECVAT attached');
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('the draft score on the review page (AI-3)', () => {
  it('shows the AI draft score panel above the sign-off, with the SAMPLE banner, and nothing is confirmed until the reviewer does it', async () => {
    const ai = new FakeAiStaffApi();
    ai.install();
    ai.score.draft = draftScore();
    try {
      await open();
      await screen.findByText('Draft, not confirmed');
      const panel = screen.getByRole('region', { name: 'Draft score' });
      expect(within(panel).getByText('SAMPLE RUBRIC — not for decisions')).toBeInTheDocument();
      const text = document.body.textContent ?? '';
      expect(text.indexOf('Draft score')).toBeLessThan(text.indexOf('Your sign-off'));
      expect(ai.writes()).toHaveLength(0);
    } finally {
      ai.uninstall();
    }
  });

  it('confirming reads the review again so the sign-off carries the review\'s new version', async () => {
    const user = userEvent.setup();
    const ai = new FakeAiStaffApi();
    ai.install();
    ai.score.draft = draftScore();
    try {
      await open();
      await user.click(await screen.findByRole('button', { name: 'Confirm the score for Security' }));
      expect(await screen.findByText(/Confirmed by Rae Security/)).toBeInTheDocument();
      await waitFor(() => expect(fake.calls.filter((c) => c.method === 'GET' && c.path === '/submissions/r1/domains/security').length).toBeGreaterThan(1));
    } finally {
      ai.uninstall();
    }
  });
});

// QA C-4: after sign-off the page shows the signed state only: no "Not ready yet", no "Nobody has taken this review", no "Assign to me".
describe('after sign-off (QA C-4)', () => {
  it('shows the signed state only, even when the server still lists reasons', async () => {
    Object.assign(fake.of('security'), { status: 'signedOff', reviewer: 'Rae Security', signedOffAt: '2026-12-02T09:00:00.000Z', signOffBlocked: ['Security has already signed off.'] });
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' })];
    await open();
    await screen.findByText('HECVAT attached');
    expect(screen.getAllByText('Signed off').length).toBeGreaterThan(0);
    expect(screen.queryByText('Not ready yet')).toBeNull();
    expect(screen.queryByText(/Not assigned\./)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Assign to me, / })).toBeNull();
  });

  it('says the block once, and shows Assign to me, before sign-off', async () => {
    fake.of('security').signOffBlocked = ['Security sign-off needs: HECVAT attached'];
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' })];
    await open();
    await screen.findByText('HECVAT attached');
    // UX-2: the block is said once, beside the sign-off button; the warning above the checklist is gone.
    expect(screen.queryByText('Not ready yet')).toBeNull();
    expect(screen.getAllByText(/Security sign-off needs: HECVAT attached/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /^Assign to me, / })).toBeInTheDocument();
  });
});

// QA C-3: where the definition says the requester's answers route the request (the front door), the person who handles exceptions is the intake coordinator.
describe('who handles a misrouted flag (QA C-3)', () => {
  it('says "intake coordinator", never "business analyst", for a front-door definition', async () => {
    const user = userEvent.setup();
    fake.definition.workflow.routingConfirmation = 'none';
    await open();
    // The sentence above the button is gone: the words live in the dialog (compact look).
    expect(screen.queryByText(/tell the intake coordinator/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/sends a message to the intake coordinator/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox'), 'Not ours.');
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    expect(await screen.findByText(/Sent to the intake coordinator/)).toBeInTheDocument();
    expect(await screen.findByText('Open: waiting for the intake coordinator')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/business analyst|the analyst/i);
  });
});

// ── T18: the work pane says exactly the lines of ADR-E9, in that order ──

const allowedAction = { allowed: true, reasons: [] };
const LONG_REASON = `${'This request may use patient or personal information, so Security looks at it before anything is bought. '.repeat(2)}It was answered Yes.`;

describe('why this domain was asked: the reason is in the open when short, folded and whole when long (ADR-E9)', () => {
  const panel = () => screen.getByRole('region', { name: 'Why Security was asked' });

  it('says a reason of 160 characters or fewer in the open, with no fold', async () => {
    const short = 'x'.repeat(160);
    fake.of('security').routedReason = short;
    await open();
    expect(within(panel()).getByText(short)).toBeVisible();
    expect(panel().querySelector('details')).toBeNull();
  });

  it('folds a longer reason, closed, and the whole sentence is inside, uncut', async () => {
    const user = userEvent.setup();
    fake.of('security').routedReason = LONG_REASON;
    await open();
    expect(LONG_REASON.length).toBeGreaterThan(160);
    const fold = within(panel()).getByText('Read the reason').closest('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    await user.click(within(panel()).getByText('Read the reason'));
    expect(fold.textContent).toContain(LONG_REASON);
  });

  it('with one line per reason it says how many, and each line is a list item, the sentence not repeated', async () => {
    const user = userEvent.setup();
    const lines = ['Nonpublic data may be used: answered Yes.', 'Personal information may be used: answered Yes.', 'Outside people may hold the data: answered Yes.'].map((l) => `${l} ${'More words so that this is long. '.repeat(2)}`.trim());
    Object.assign(fake.of('security'), { routedReason: lines.join(' '), routedReasons: lines });
    await open();
    await user.click(within(panel()).getByText('Read the reasons (3)'));
    expect(within(panel()).getAllByRole('listitem').map((li) => li.textContent)).toEqual(lines);
    expect(within(panel()).queryByText(lines.join(' '))).toBeNull();
  });

  it('several short reasons still share one line: "Read the reasons (3)", closed, each one a list item inside', async () => {
    const user = userEvent.setup();
    const lines = ['Nonpublic data: Yes.', 'Personal data: Yes.', 'Outside people: Yes.'];
    Object.assign(fake.of('security'), { routedReason: lines.join(' '), routedReasons: lines });
    await open();
    expect(lines.join(' ').length).toBeLessThan(160);
    const fold = within(panel()).getByText('Read the reasons (3)').closest('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    await user.click(within(panel()).getByText('Read the reasons (3)'));
    expect(within(panel()).getAllByRole('listitem').map((li) => li.textContent)).toEqual(lines);
  });

  it('a review a colleague holds: "Take over from {name}", then "Taken over from {name}." and no Undo', async () => {
    const user = userEvent.setup();
    fake.of('security').assignee = { oid: 'colleague-oid', name: 'Rae Kim' };
    await open();
    expect(within(panel()).queryByRole('button', { name: /^Assign to me, / })).toBeNull();
    await user.click(within(panel()).getByRole('button', { name: /^Take over from Rae Kim, / }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(await within(panel()).findByText('Taken over from Rae Kim.')).toBeInTheDocument();
    expect(within(panel()).queryByRole('button', { name: /Undo|Take over|Assign to me/ })).toBeNull();
  });

  it('a refused "Take over" says so beside the button, with the server\'s reason, and the button stays', async () => {
    const user = userEvent.setup();
    fake.of('security').assignee = { oid: 'colleague-oid', name: 'Rae Kim' };
    fake.conflictOnce = true;
    await open();
    await user.click(within(panel()).getByRole('button', { name: /^Take over from Rae Kim, / }));
    expect(await within(panel()).findByText(/It was not taken over\./)).toBeInTheDocument();
    expect(within(panel()).getByText(/This review changed since you opened it/)).toBeInTheDocument();
  });

  it('Assign to me and the flag are each one press, with nothing to open first', async () => {
    const user = userEvent.setup();
    await open();
    expect(panel().querySelector('details')).toBeNull();
    await user.click(within(panel()).getByRole('button', { name: /^Assign to me, / }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    await user.click(within(panel()).getByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText(/You can still sign off\./)).toBeInTheDocument();
  });
});

describe('what the domain needs: one requirement says it once (ADR-E9)', () => {
  const oneQuestion = () => {
    withDoorView(fake.definition, 'sectioned');
    const view = fake.definition.views.find((v) => v.id === 'doorv')!;
    view.questionIds = ['dq.a'];
    const r = requirementView({ requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowedAction } });
    fake.of('security').requirements = [r];
    const doors = new FakeDoorsApi([r]);
    doors.install();
    return { r, doors };
  };

  it('does not show "Your request", "Work on", the requirement\'s name or kind, or the bank\'s section title', async () => {
    const { doors } = oneQuestion();
    try {
      fake.definition.views.find((v) => v.id === 'doorv')!.title = 'Your request';
      await open();
      await screen.findByRole('textbox', { name: /Which tables are needed/ });
      const needs = screen.getByRole('region', { name: 'What Security needs' });
      // out of sight when it, or a box around it, is clipped away
      const unseen = (el: Element | null): boolean => el !== null && (rulesFor(el).some((r) => /clip-path/.test(r.css)) || unseen(el.parentElement));
      // the kind word and the requirement's name are in the page for a screen reader, and out of sight
      expect(unseen(within(needs).getByText('Questions'))).toBe(true);
      const heading = within(needs).getByRole('heading', { name: 'Security questions' });
      expect(unseen(heading)).toBe(true);
      expect(document.body.textContent).not.toContain('Your request');
      expect(within(needs).getByText('Work on Security questions').closest('summary')).toHaveAttribute('tabindex', '-1');
      // the state: one copy for a screen reader (in the checklist, out of sight) and one seen, on the heading's line, hidden from the reader
      // so it is not said twice (T18b point 6)
      const copies = within(needs).getAllByText('Not started');
      expect(copies).toHaveLength(2);
      expect(copies.filter(unseen)).toHaveLength(1);
      const seenCopy = copies.find((c) => !unseen(c))!;
      expect(seenCopy.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(within(needs).getByRole('heading', { level: 2, name: 'What Security needs' }).parentElement).toContainElement(seenCopy);
    } finally {
      doors.uninstall();
    }
  });

  it('says "Answer the question above." when that is the whole reason: one requirement, questions, saved final, named by the server', async () => {
    const { doors } = oneQuestion();
    try {
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], unmetRequirementIds: ['sec.q'] });
      await open();
      const panel = await screen.findByRole('region', { name: 'Your sign-off' });
      expect(await within(panel).findByText('First, answer the question above.')).toBeInTheDocument();
      expect(within(panel).queryByText(/Security questions answered/)).toBeNull();
      // one reason: a plain line on the button's line, no lead and no bullet (T18b point 1)
      expect(within(panel).queryByText(/Sign-off is blocked:/)).toBeNull();
      expect(within(panel).queryByRole('list')).toBeNull();
    } finally {
      doors.uninstall();
    }
  });

  it.each([
    ['both questions are required', [true, true], 'First, answer the required questions above.'],
    ['one of two is required', [true, false], 'First, answer the question above.'],
    ['none is required', [false, false], 'First, answer the questions above.'],
  ])('counts only the required questions: %s', async (_name, required, words) => {
    const { doors } = oneQuestion();
    try {
      fake.definition.views.find((v) => v.id === 'doorv')!.questionIds = ['dq.a', 'dq.b'];
      ['dq.a', 'dq.b'].forEach((id, i) => {
        const q = fake.definition.questions.find((x) => x.id === id)!;
        if (required[i]) q.required = true;
        else delete q.required;
      });
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], unmetRequirementIds: ['sec.q'] });
      await open();
      expect(await screen.findByText(words)).toBeInTheDocument();
    } finally {
      doors.uninstall();
    }
  });

  it.each([
    ['one required and one optional, a third optional', { 'dq.a': true, 'dq.b': undefined, 'dq.c': undefined }, 'First, answer the question above.'],
    ['a condition that holds now counts: two required', { 'dq.a': true, 'dq.b': { eq: [{ answer: 'strat.problem' }, 'Nurses re-enter the same steps in three systems.'] } }, 'First, answer the required questions above.'],
    ['a condition that does not hold now is not counted: one required', { 'dq.a': true, 'dq.b': { eq: [{ answer: 'strat.problem' }, 'Something else.'] } }, 'First, answer the question above.'],
    ['a condition alone that does not hold: none required', { 'dq.a': { eq: [{ answer: 'strat.problem' }, 'Something else.'] }, 'dq.b': undefined }, 'First, answer the questions above.'],
  ])('the words match what is required now: %s', async (_name, required, words) => {
    const { doors } = oneQuestion();
    try {
      fake.definition.views.find((v) => v.id === 'doorv')!.questionIds = Object.keys(required);
      if (Object.keys(required).includes('dq.c')) fake.definition.questions.push({ ...fake.definition.questions.find((x) => x.id === 'dq.b')!, id: 'dq.c' });
      for (const [id, req] of Object.entries(required)) {
        const q = fake.definition.questions.find((x) => x.id === id)!;
        if (req === undefined) delete q.required;
        else q.required = req as never;
      }
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], unmetRequirementIds: ['sec.q'] });
      await open();
      expect(await screen.findByText(words)).toBeInTheDocument();
    } finally {
      doors.uninstall();
    }
  });

  it.each([
    ['an older server sends no ids', (r: ReturnType<typeof requirementView>) => ({ unmet: undefined, reqs: [r] })],
    ['the ids are not the requirement', (r: ReturnType<typeof requirementView>) => ({ unmet: ['other'], reqs: [r] })],
    ['the domain has a second requirement', (r: ReturnType<typeof requirementView>) => ({ unmet: ['sec.q'], reqs: [r, requirementView({ requirementId: 'sec.irq', domain: 'security', kind: 'questions', label: 'IRQ completed' })] })],
    ['its kind is not questions', (r: ReturnType<typeof requirementView>) => ({ unmet: ['sec.q'], reqs: [{ ...r, kind: 'externalForm' as const }] })],
    ['its answers are not final on save', (r: ReturnType<typeof requirementView>) => {
      const notFinal = { ...r };
      delete notFinal.answersFinalOnSave;
      return { unmet: ['sec.q'], reqs: [notFinal] };
    }],
  ])('keeps the server\'s sentence when %s', async (_name, change) => {
    const { r, doors } = oneQuestion();
    try {
      const { unmet, reqs } = change(r);
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], requirements: reqs });
      if (unmet) fake.of('security').unmetRequirementIds = unmet;
      await open();
      const panel = await screen.findByRole('region', { name: 'Your sign-off' });
      expect(await within(panel).findByText(/Security sign-off needs: Security questions answered/)).toBeInTheDocument();
      expect(within(panel).queryByText(/answer the (required )?questions? above/i)).toBeNull();
    } finally {
      doors.uninstall();
    }
  });
});

describe('the states of the page', () => {
  const sign = () => screen.getByRole('region', { name: 'Your sign-off' });
  const clean = async () => expect(await axe(document.body, noContrast)).toHaveNoViolations();

  it('nothing answered: the request says so and the page still works', async () => {
    fake.answers = {};
    await open();
    expect(await screen.findByText('Nothing has been answered yet.')).toBeInTheDocument();
    expect(within(sign()).getByRole('button', { name: 'Sign off for Security' })).toBeInTheDocument();
    await clean();
  });

  it('no requirements: no "What Security needs" panel, and the sign-off is there', async () => {
    await open();
    expect(screen.queryByRole('region', { name: 'What Security needs' })).toBeNull();
    expect(within(sign()).getByRole('button', { name: 'Sign off for Security' })).toBeInTheDocument();
    await clean();
  });

  it('AI off: the page is complete, with no AI button, no AI words and every other part', async () => {
    const r = requirementView({ requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', actions: {} });
    fake.of('security').requirements = [r];
    await open();
    await screen.findByText('Work on Security questions');
    expect(screen.queryByRole('button', { name: /with AI/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/AI draft|Written by AI/);
    for (const name of ['The request', 'Why Security was asked', 'What Security needs', 'Other IT domains', 'Your sign-off']) expect(screen.getByRole('region', { name })).toBeInTheDocument();
    await clean();
  });

  it('blocked: says why beside the button and keeps the note box', async () => {
    fake.of('security').signOffBlocked = ['Security sign-off needs: HECVAT attached'];
    await open();
    // one reason, the server's sentence as it is, in one plain line on the button's line
    const why = await within(sign()).findByText('Security sign-off needs: HECVAT attached');
    expect(within(sign()).queryByText(/Sign-off is blocked:/)).toBeNull();
    expect(within(sign()).getByRole('button', { name: 'Sign off for Security' }).parentElement).toContainElement(why);
    expect(within(sign()).getByRole('textbox', { name: /Comment/ })).toBeEnabled();
    await clean();
  });

  it('signed off: says so, offers Withdraw, no note box, no Assign', async () => {
    Object.assign(fake.of('security'), { status: 'signedOff', reviewer: 'Rae Security', signedOffAt: '2026-12-02T09:00:00.000Z', comment: 'Fine.' });
    await open();
    expect(await within(sign()).findByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(within(sign()).getByRole('button', { name: 'Withdraw sign-off…' })).toBeInTheDocument();
    expect(within(sign()).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Assign to me, / })).toBeNull();
    await clean();
  });

  it('closed: says so, no note box and no button to sign', async () => {
    fake.stage = 'decided';
    await open();
    expect(await within(sign()).findByText(/This review is closed/)).toBeInTheDocument();
    expect(within(sign()).queryByRole('textbox')).toBeNull();
    expect(within(sign()).queryByRole('button', { name: /Sign off for/ })).toBeNull();
    await clean();
  });
});

describe('an AI point shown in the request (two panes)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('one press on "Show in the request" marks the requester\'s words in the request pane, and focus stays on the button', async () => {
    const user = userEvent.setup();
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: (_: string, cb: () => void) => listeners.add(cb), removeEventListener: (_: string, cb: () => void) => listeners.delete(cb), addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
    withDoorView(fake.definition, 'sectioned');
    const r = requirementView({ requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowedAction, aiDraft: allowedAction }, draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] } });
    fake.of('security').requirements = [r];
    const doors = new FakeDoorsApi([r]);
    doors.suggestions = [briefSuggestion('b1', 'sec.q', 'Nurses repeat their entries.', 're-enter the same steps', 'What problem does this solve?', 'strat.problem')];
    doors.install();
    try {
      await open();
      await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
      const show = await screen.findByRole('button', { name: /Show in the request/ });
      await user.click(show);
      const request = screen.getByRole('region', { name: 'The request' });
      await waitFor(() => expect(request.querySelector('mark')?.textContent).toBe('re-enter the same steps'));
      expect(show).toHaveFocus();
      await user.keyboard('{Escape}');
      await waitFor(() => expect(request.querySelector('mark')).toBeNull());
    } finally {
      doors.uninstall();
    }
  });
});

// ── T18b: calm, one focal point, each fact once ──

describe('other IT domains: one line, the names and states one press away (T18b point 11)', () => {
  const others = () => screen.getByRole('region', { name: 'Other IT domains' });
  const addPeer = (domain: string, over: Record<string, unknown> = {}) => {
    const base = fake.of('legal');
    fake.reviews.push({ ...base, domain, status: 'awaiting', ...over } as never);
  };

  it('says "1 other, not signed off yet" with one other domain, and the names are in a closed fold', async () => {
    await open();
    expect(within(others()).getByText('1 other, not signed off yet')).toBeVisible();
    const fold = within(others()).getByText('Names and states').closest('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    expect(within(fold).getByText('Legal')).toBeInTheDocument();
  });

  it.each([
    ['none signed', [], '3 others, none signed off yet'],
    ['some signed', ['legal'], '1 of 3 others signed off'],
    ['all signed', ['legal', 'data', 'ai'], 'All 3 others signed off'],
  ])('counts: %s', async (_n, signed, line) => {
    addPeer('data');
    addPeer('ai');
    for (const d of signed) Object.assign(fake.of(d), { status: 'signedOff', reviewer: 'Someone' });
    await open();
    expect(within(others()).getByText(line)).toBeVisible();
  });

  it('names a domain that needs notice in the open: added by AI and still waiting, or needing another look', async () => {
    addPeer('data', { routedKind: 'addedByAi' });
    addPeer('ai', { status: 'needsReReview' });
    await open();
    const fold = within(others()).getByText('Names and states').closest('details') as HTMLDetailsElement;
    expect(fold.open).toBe(false);
    const notice = within(others()).getByText(/was added by AI and is waiting for review/);
    expect(notice).toBeVisible();
    expect(fold.contains(notice)).toBe(false);
    expect(within(others()).getByText(/ai needs another look/)).toBeVisible();
  });

  it('names nobody in the open when nothing needs notice, and says so plainly when there is no other domain', async () => {
    fake.reviews = fake.reviews.filter((r) => r.domain === 'security');
    await open();
    expect(within(others()).getByText('No other IT domain is reviewing this request.')).toBeVisible();
    expect(within(others()).queryByText('Names and states')).toBeNull();
  });

  it('has no control to sign for another domain, and still the labelled region', async () => {
    await open();
    expect(within(others()).queryAllByRole('button')).toHaveLength(0);
    expect(within(others()).queryAllByRole('checkbox')).toHaveLength(0);
  });
});

describe('the state badge sits on the heading line, and only when it says something new (T18b point 6)', () => {
  const oneQ = () => {
    withDoorView(fake.definition, 'sectioned');
    fake.definition.views.find((v) => v.id === 'doorv')!.questionIds = ['dq.a'];
    const r = requirementView({ requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowedAction } });
    fake.of('security').requirements = [r];
    const doors = new FakeDoorsApi([r]);
    doors.install();
    return { r, doors };
  };

  it('is not seen while the sign-off line says "First, answer the question above."; the checklist keeps its own copy for a screen reader', async () => {
    const { doors } = oneQ();
    try {
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], unmetRequirementIds: ['sec.q'] });
      await open();
      await screen.findByText('First, answer the question above.');
      const needs = screen.getByRole('region', { name: 'What Security needs' });
      const copies = within(needs).getAllByText('Not started');
      expect(copies).toHaveLength(1);
      const hidden = (el: Element | null): boolean => el !== null && (rulesFor(el).some((r) => /clip-path/.test(r.css)) || hidden(el.parentElement));
      expect(hidden(copies[0]!)).toBe(true);
    } finally {
      doors.uninstall();
    }
  });

  it('is seen beside the heading when the sign-off line does not say it, and not said twice to a screen reader', async () => {
    const { doors } = oneQ();
    try {
      await open();
      const needs = await screen.findByRole('region', { name: 'What Security needs' });
      const heading = within(needs).getByRole('heading', { level: 2, name: 'What Security needs' });
      const seen = within(needs).getAllByText('Not started').filter((c) => c.closest('[aria-hidden="true"]') !== null);
      expect(seen).toHaveLength(1);
      expect(heading.parentElement).toContainElement(seen[0]!);
    } finally {
      doors.uninstall();
    }
  });
});

describe('around the question: one line, and nothing before there is something to say (T18b point 10)', () => {
  const oneQ = (ids: string[] = ['dq.a'], over: Record<string, unknown> = {}) => {
    withDoorView(fake.definition, 'sectioned');
    fake.definition.views.find((v) => v.id === 'doorv')!.questionIds = ids;
    const r = requirementView({
      requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', purpose: 'The one question Security needs from a request routed to it.',
      viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowedAction, aiDraft: allowedAction }, ...over,
    });
    fake.of('security').requirements = [r];
    const doors = new FakeDoorsApi([r]);
    doors.install();
    return { r, doors };
  };

  it('with one question: the purpose sentence is gone, and one line under the box is also the box\'s description', async () => {
    const { doors } = oneQ();
    try {
      await open();
      const box = await screen.findByRole('textbox', { name: /Which tables are needed/ });
      expect(screen.queryByText(/The one question Security needs/)).toBeNull();
      const line = 'Saved when you leave the box. Only staff can read it. Do not enter patient details.';
      expect(screen.getByText(line)).toBeVisible();
      expect(box).toHaveAccessibleDescription(expect.stringContaining('Do not enter patient details.'));
      expect(box).toHaveAccessibleDescription(expect.stringContaining('Saved when you leave the box.'));
      // said once: no second caption, and no separate note
      expect(screen.getAllByText(/Do not enter patient details/)).toHaveLength(1);
      expect(screen.queryByText(/Only staff can read these answers/)).toBeNull();
    } finally {
      doors.uninstall();
    }
  });

  it('with two questions: the purpose stays, and the notes are as before (one note for the set)', async () => {
    const { doors } = oneQ(['dq.a', 'dq.b']);
    try {
      await open();
      await screen.findByRole('textbox', { name: /Which tables are needed/ });
      expect(screen.getByText(/The one question Security needs/)).toBeInTheDocument();
      expect(screen.getByText(/Only staff can read these answers/)).toBeInTheDocument();
    } finally {
      doors.uninstall();
    }
  });

  it('says nothing about a draft before one was made: no context line, no "Brief"', async () => {
    const { doors } = oneQ();
    try {
      await open();
      await screen.findByRole('textbox', { name: /Which tables are needed/ });
      expect(screen.queryByText(/^Drafted from this request/)).toBeNull();
      expect(screen.queryByText('Brief')).toBeNull();
      expect(screen.queryByText(/The AI found no points/)).toBeNull();
    } finally {
      doors.uninstall();
    }
  });

  it('after a draft with no points: one short line, no "Brief" heading, no who-reads note', async () => {
    const user = userEvent.setup();
    const { doors } = oneQ(['dq.a'], { draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] } });
    try {
      await open();
      await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
      expect(await screen.findByText('The AI found no points for the brief.')).toBeVisible();
      expect(screen.queryByText('Brief')).toBeNull();
      expect(screen.queryByText(/Nobody has checked it/)).toBeNull();
    } finally {
      doors.uninstall();
    }
  });

  it('the quiet button that starts a line is set back to the text edge (Draft answers with AI, and Assign on a phone)', async () => {
    const { doors } = oneQ();
    try {
      await open();
      const draft = await screen.findByRole('button', { name: 'Draft answers with AI' });
      expect(rulesFor(draft).some((r) => /margin-left:\s*calc\(-1 \*/.test(r.css) && r.media === '')).toBe(true);
      const assign = screen.getByRole('button', { name: /^Assign to me, / });
      expect(rulesFor(assign).some((r) => /margin-left:\s*calc\(-1 \*/.test(r.css) && /max-width: 719px/.test(r.media))).toBe(true);
    } finally {
      doors.uninstall();
    }
  });
});

describe('the desk is two sides, not one (T18b points 2, 5 and 8)', () => {
  it('hides the pane heading "Security review" from the eye and keeps it as the region name', async () => {
    await open();
    const region = screen.getByRole('region', { name: 'Security review' });
    expect(region).toBeInTheDocument();
    const heading = within(region).getByRole('heading', { level: 2, name: 'Security review' });
    expect(rulesFor(heading).some((r) => /clip-path/.test(r.css))).toBe(true);
    // the subtitle under the title still says it, once, to the eye
    expect(screen.getByText(/^Security review · /)).toBeVisible();
  });

  it('uses the desk\'s own `fill`: the page sets only its own height, with no rule on its last child', async () => {
    await open();
    const page = screen.getByRole('heading', { level: 1 }).closest('div')!.parentElement!.parentElement as HTMLElement;
    expect(rulesFor(page).some((r) => /height/.test(r.css) && /min-width: 1024px/.test(r.media))).toBe(true);
    expect(rulesFor(page).some((r) => /> div:last-child/.test(r.selector))).toBe(false);
  });
});
