import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { draftScore, FakeAiStaffApi } from '../../test/fakeAiStaffApi.ts';
import { rulesFor } from '../../test/cssOf.ts';
import { briefSuggestion, FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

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
    expect(await screen.findByText('Nobody has taken this review yet.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    expect(await screen.findByText('Assigned to you.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Assign .* to me/ })).toBeNull();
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
    expect(await screen.findByText("Security's sign-off is out of date.")).toBeInTheDocument();
    expect(screen.getByText(/The answers changed after it was given/)).toBeInTheDocument();
    expect(screen.getByText('Out of date: answers changed after sign-off')).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).toBeInTheDocument();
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
    expect(screen.getByRole('button', { name: 'Sign off for Security' })).not.toHaveAttribute('aria-disabled', 'true');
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
    expect(screen.queryByText(/Nobody has taken this review yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Assign .* to me/ })).toBeNull();
  });

  it('says the block once, and shows Assign to me, before sign-off', async () => {
    fake.of('security').signOffBlocked = ['Security sign-off needs: HECVAT attached'];
    fake.of('security').requirements = [requirementView({ requirementId: 'sec.hecvat', domain: 'security', kind: 'questions', label: 'HECVAT attached' })];
    await open();
    await screen.findByText('HECVAT attached');
    // UX-2: the block is said once, beside the sign-off button; the warning above the checklist is gone.
    expect(screen.queryByText('Not ready yet')).toBeNull();
    expect(screen.getAllByText(/Security sign-off needs: HECVAT attached/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Assign .* to me/ })).toBeInTheDocument();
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

  it('Assign to me and the flag are each one press, with nothing to open first', async () => {
    const user = userEvent.setup();
    await open();
    expect(panel().querySelector('details')).toBeNull();
    await user.click(within(panel()).getByRole('button', { name: /Assign .* to me/ }));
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
      const unseen = (el: Element) => rulesFor(el).some((r) => /clip-path/.test(r.css));
      // the kind word and the requirement's name are in the page for a screen reader, and out of sight
      expect(unseen(within(needs).getByText('Questions'))).toBe(true);
      const heading = within(needs).getByRole('heading', { name: 'Security questions' });
      expect(unseen(heading)).toBe(true);
      expect(heading.parentElement!.textContent).toContain('Not started');
      expect(document.body.textContent).not.toContain('Your request');
      expect(within(needs).getByText('Work on Security questions').closest('summary')).toHaveAttribute('tabindex', '-1');
      // what stays: the state, once
      expect(within(needs).getAllByText('Not started')).toHaveLength(1);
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
      expect(await within(panel).findByText(/Answer the question above\./)).toBeInTheDocument();
      expect(within(panel).queryByText(/Security questions answered/)).toBeNull();
      expect(within(panel).getByText(/Sign-off is blocked:/)).toBeInTheDocument();
    } finally {
      doors.uninstall();
    }
  });

  it('says "Answer the required questions above." when the set has more than one question', async () => {
    const { doors } = oneQuestion();
    try {
      fake.definition.views.find((v) => v.id === 'doorv')!.questionIds = ['dq.a', 'dq.b'];
      Object.assign(fake.of('security'), { signOffBlocked: ['Security sign-off needs: Security questions answered'], unmetRequirementIds: ['sec.q'] });
      await open();
      expect(await screen.findByText(/Answer the required questions above\./)).toBeInTheDocument();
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
      expect(within(panel).queryByText(/Answer the question above|Answer the required questions above/)).toBeNull();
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
    expect(await within(sign()).findByText(/Sign-off is blocked:/)).toBeInTheDocument();
    expect(within(sign()).getByRole('textbox', { name: /Comment/ })).toBeEnabled();
    await clean();
  });

  it('signed off: says so, offers Withdraw, no note box, no Assign', async () => {
    Object.assign(fake.of('security'), { status: 'signedOff', reviewer: 'Rae Security', signedOffAt: '2026-12-02T09:00:00.000Z', comment: 'Fine.' });
    await open();
    expect(await within(sign()).findByText(/Signed off by Rae Security/)).toBeInTheDocument();
    expect(within(sign()).getByRole('button', { name: 'Withdraw sign-off…' })).toBeInTheDocument();
    expect(within(sign()).queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Assign .* to me/ })).toBeNull();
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
