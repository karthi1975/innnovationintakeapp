// "Add to my sign-off note" on the domain page: the brief's text goes into the sign-off comment box for the reviewer to edit.
// It never ticks the box, signs off or saves (ARCH-ai-assistance 2.4 C4, screen S-A4).
// The quoted words must be in the request on the page, or Add is unavailable (ADR-E10), so the quotes below are words of the fake request's answer.
import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { briefSuggestion, comparisonSuggestion, FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

const allowed = { allowed: true, reasons: [] };
let fake: FakeReviewApi;
let doors: FakeDoorsApi;
beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  withDoorView(fake.definition, 'sectioned');
  const r = requirementView({
    requirementId: 'sec.q',
    domain: 'security',
    kind: 'questions',
    label: 'Security questions',
    viewId: 'doorv',
    actions: { saveAnswers: allowed, aiDraft: allowed },
    draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] },
  });
  fake.of('security').requirements = [r];
  doors = new FakeDoorsApi([r]);
  doors.suggestions = [
    briefSuggestion('b1', 'sec.q', 'The vendor stores patient notes.', 're-enter the same steps'),
    briefSuggestion('b2', 'sec.q', 'Access is for outside staff.', 'in three systems'),
  ];
  doors.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  doors.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

describe('Add to my sign-off note', () => {
  it('appends each chosen point to the sign-off comment, keeps what the reviewer typed, and signs nothing', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    const comment = await screen.findByRole('textbox', { name: /Comment \(optional\)/ });
    await user.type(comment, 'My own words.');
    await user.click(await screen.findByRole('button', { name: 'Add to my sign-off note: The vendor stores patient notes.' }));
    await user.click(screen.getByRole('button', { name: 'Add to my sign-off note: Access is for outside staff.' }));
    expect(comment).toHaveValue('My own words.\nThe vendor stores patient notes.\nAccess is for outside staff.');
    // Beside each button it says who can read what was added; the requester reads the sign-off comment.
    expect(screen.getAllByRole('status').filter((s) => s.textContent === 'Added. The person who made the request can read your comment once you sign off.')).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'AI draft for: The vendor stores patient notes.' })).toHaveAttribute('data-ai-state', 'kept');
    // The reviewer can still edit it, and nothing was sent.
    await user.type(comment, ' Edited.');
    expect(comment).toHaveValue('My own words.\nThe vendor stores patient notes.\nAccess is for outside staff. Edited.');
    expect(within(screen.getByRole('region', { name: 'Your sign-off' })).queryByRole('checkbox')).toBeNull();
    expect(fake.writes().some((c) => /sign-off/.test(c.path))).toBe(false);
  });

  it('a comparison with a past request goes into the comment without naming that request, because the requester reads the comment', async () => {
    const user = userEvent.setup();
    const req = doors.overview.requirements[0]!;
    req.draftContext = { mode: 'retrieval', reason: 'retrieval', refs: [{ id: 'p1', reference: 'INN-2026-0003', title: 'Badge printers', stageLabel: 'Decided', outcome: 'Approved' }] };
    doors.suggestions.push(comparisonSuggestion('c1', 'sec.q', { requestId: 'p1', point: 'Also stored visit notes with a vendor.', quoteHere: 're-enter the same steps', quoteThere: 'keeps notes' }));
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    const comment = await screen.findByRole('textbox', { name: /Comment \(optional\)/ });
    await user.type(comment, 'My own words.');
    await user.click(await screen.findByText(/Compared with past requests/));
    await user.click(screen.getByRole('button', { name: /^Add to my sign-off note: comparison with INN-2026-0003 Badge printers/ }));
    expect((comment as HTMLTextAreaElement).value).toBe('My own words.\nCompared with a past request: Also stored visit notes with a vendor.');
    expect((comment as HTMLTextAreaElement).value).not.toMatch(/INN-2026-0003|Badge printers/);
    expect(screen.getByText('Added. Check it before you sign: it is about another request, and the person who made this one can read your comment.')).toBeInTheDocument();
    expect(fake.writes().some((c) => /sign-off/.test(c.path))).toBe(false);
  });

  it('while sign-off is blocked: the comment box is editable and the button is there and blocked; the note stays', async () => {
    const user = userEvent.setup();
    fake.of('security').signOffBlocked = ['Security sign-off needs: the questions answered'];
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    const panel = await screen.findByRole('region', { name: 'Your sign-off' });
    const comment = within(panel).getByRole('textbox', { name: /Comment \(optional\)/ });
    expect(comment).toBeEnabled();
    expect(within(panel).queryByRole('checkbox')).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Sign off for Security' })).toHaveAttribute('aria-disabled', 'true');
    await user.type(comment, 'Typed first.');
    await user.click(await screen.findByRole('button', { name: 'Add to my sign-off note: The vendor stores patient notes.' }));
    expect(comment).toHaveValue('Typed first.\nThe vendor stores patient notes.');
    // Clicking the blocked button changes nothing and sends nothing; the note is still there.
    await user.click(within(panel).getByRole('button', { name: 'Sign off for Security' }));
    expect(comment).toHaveValue('Typed first.\nThe vendor stores patient notes.');
    expect(fake.writes()).toHaveLength(0);
  });

  it('Dismiss on a brief point is saved as a dismissal of that suggestion (and nothing else)', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Dismiss brief point: The vendor stores patient notes.' }));
    await waitFor(() => expect(doors.writes().some((c) => /ai-suggestions\/b1\/decision$/.test(c.path))).toBe(true));
    const decision = doors.writes().find((c) => /ai-suggestions\/b1\/decision$/.test(c.path))!;
    expect(decision.body).toEqual({ decision: 'reject' });
    expect(doors.writes().some((c) => /ai-suggestions\/b2\//.test(c.path))).toBe(false);
    expect(doors.suggestions.find((x) => x.id === 'b1')?.status).toBe('rejected');
  });

  it('offers no such button when the review is already signed off', async () => {
    const user = userEvent.setup();
    Object.assign(fake.of('security'), { status: 'signedOff', reviewer: 'Rae Security', signedOffAt: '2026-01-02T00:00:00.000Z' });
    renderApp('/submissions/r1/domains/security');
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    await user.click(await screen.findByRole('button', { name: 'Draft answers with AI' }));
    await screen.findByText('Brief');
    expect(screen.queryByRole('button', { name: /sign-off note/ })).toBeNull();
  });
});
