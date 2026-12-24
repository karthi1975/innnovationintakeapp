/**
 * The domain review page never loses what a reviewer typed (ARCH-evidence-desk ADR-E5, task T18). The answer box in the work pane and the
 * note box in the sign-off area must be the SAME DOM elements, with their text and their cursor, after each of: a draft arriving, a re-read
 * (also a failed one), assigning, flagging, a second requirement arriving (and going), and the window crossing 1024 x 660 both ways.
 * Each test types in both boxes first, then does one thing, then checks the very same elements.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { briefSuggestion, FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { failGets, reread } from '../../test/rereads.ts';
import { renderApp, type RenderedApp } from '../../test/renderApp.tsx';

const allowed = { allowed: true, reasons: [] };
const TYPED_ANSWER = 'Only the users table.';
const TYPED_NOTE = 'Looks fine to me.';
let fake: FakeReviewApi;
let doors: FakeDoorsApi;

const lone = () =>
  requirementView({
    requirementId: 'sec.q',
    domain: 'security',
    kind: 'questions',
    label: 'Security questions',
    viewId: 'doorv',
    answersFinalOnSave: true,
    actions: { saveAnswers: allowed, aiDraft: allowed },
    draftContext: { mode: 'direct', reason: 'notEnabled', refs: [] },
  });
const second = () => requirementView({ requirementId: 'sec.irq', domain: 'security', kind: 'questions', label: 'IRQ completed', state: 'inProgress', actions: {} });

beforeEach(() => {
  fake = new FakeReviewApi();
  fake.install();
  withDoorView(fake.definition, 'sectioned');
  const r = lone();
  fake.of('security').requirements = [r];
  doors = new FakeDoorsApi([r]);
  doors.suggestions = [briefSuggestion('b1', 'sec.q', 'The users table holds patient names.', 'Nurses re-enter the same steps')];
  doors.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  doors.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

/** A window whose size can change: `matchMedia` answers min-width and min-height queries from it and tells its listeners. */
function windowOf(initialW: number, initialH: number) {
  let w = initialW;
  let h = initialH;
  const listeners = new Set<() => void>();
  const test = (q: string): boolean => {
    const minW = /min-width:\s*(\d+)px/.exec(q);
    const minH = /min-height:\s*(\d+)px/.exec(q);
    const maxW = /max-width:\s*(\d+)px/.exec(q);
    return (!minW || w >= Number(minW[1])) && (!minH || h >= Number(minH[1])) && (!maxW || w <= Number(maxW[1]));
  };
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return test(query);
    },
    media: query,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
  return {
    resize(nw: number, nh: number) {
      w = nw;
      h = nh;
      act(() => listeners.forEach((cb) => cb()));
    },
  };
}

interface Boxes {
  answer: HTMLTextAreaElement;
  note: HTMLTextAreaElement;
}

/** Opens the page, types in the answer box and the note box, and leaves the cursor inside the words of each. */
async function openAndType(user: ReturnType<typeof userEvent.setup>): Promise<{ app: RenderedApp; boxes: Boxes }> {
  const app = renderApp('/submissions/r1/domains/security');
  await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
  const answer = (await screen.findByRole('textbox', { name: /Which tables are needed/ })) as HTMLTextAreaElement;
  const note = (await screen.findByRole('textbox', { name: /Comment \(optional\)/ })) as HTMLTextAreaElement;
  await user.type(answer, TYPED_ANSWER);
  answer.setSelectionRange(5, 10);
  // Leaving the answer box saves it (as it always has); the save must have finished before anything else is done.
  await user.type(note, TYPED_NOTE);
  await waitFor(() => expect(doors.writes().some((c) => c.method === 'PATCH')).toBe(true));
  note.setSelectionRange(3, 3);
  note.focus();
  return { app, boxes: { answer, note } };
}

/** The very same elements, with the same text and the same cursor. */
function expectSame({ answer, note }: Boxes, { focus = true }: { focus?: boolean } = {}): void {
  expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toBe(answer);
  expect(screen.getByRole('textbox', { name: /Comment \(optional\)/ })).toBe(note);
  expect(answer.isConnected && note.isConnected).toBe(true);
  expect(answer.value).toBe(TYPED_ANSWER);
  expect(note.value).toBe(TYPED_NOTE);
  expect([answer.selectionStart, answer.selectionEnd]).toEqual([5, 10]);
  expect([note.selectionStart, note.selectionEnd]).toEqual([3, 3]);
  if (focus) expect(note).toHaveFocus();
}

describe('what is typed stays, in the same elements, with the cursor', () => {
  it('when an AI draft arrives', async () => {
    const user = userEvent.setup();
    const { boxes } = await openAndType(user);
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await screen.findByText('The users table holds patient names.');
    expectSame(boxes, { focus: false });
  });

  it('when the page is read again, and when the read fails (the page stays, with a notice)', async () => {
    const user = userEvent.setup();
    const { app, boxes } = await openAndType(user);
    await reread(app.client);
    expectSame(boxes);
    const undo = failGets(/domains\/security$|\/doors$/);
    await reread(app.client);
    expect(await screen.findByText(/We could not refresh this page/)).toBeInTheDocument();
    expectSame(boxes);
    undo();
    await reread(app.client);
    expectSame(boxes);
  });

  it('when the review is assigned to the reviewer', async () => {
    const user = userEvent.setup();
    const { boxes } = await openAndType(user);
    await user.click(screen.getByRole('button', { name: /^Assign to me, / }));
    await screen.findByText('Assigned to you.');
    expectSame(boxes, { focus: false });
  });

  it('when the misrouted flag is sent', async () => {
    const user = userEvent.setup();
    const { boxes } = await openAndType(user);
    await user.click(screen.getByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'No new access to non-public data.');
    await user.click(within(dialog).getByRole('button', { name: 'Send flag on INN-2026-0007' }));
    expect(await screen.findByText(/Sent to the business analyst/)).toBeInTheDocument();
    await screen.findByRole('textbox', { name: /Which tables are needed/ }); // the page is readable again after the dialog
    expectSame(boxes, { focus: false });
  });

  it('when a second requirement arrives, and when it goes again', async () => {
    const user = userEvent.setup();
    const { app, boxes } = await openAndType(user);
    // one requirement: the name and the "Work on" line are not seen
    expect(screen.getByText('Work on Security questions').closest('summary')).toHaveAttribute('tabindex', '-1');
    const both = [lone(), second()];
    fake.of('security').requirements = both;
    doors.overview.requirements = both;
    await reread(app.client);
    await screen.findByText('IRQ completed');
    expectSame(boxes);
    expect(screen.getByText('Work on Security questions').closest('summary')).not.toHaveAttribute('tabindex');
    const one = [lone()];
    fake.of('security').requirements = one;
    doors.overview.requirements = one;
    await reread(app.client);
    await waitFor(() => expect(screen.queryByText('IRQ completed')).toBeNull());
    expectSame(boxes);
  });

  it('when the window crosses 1024 x 660 and back (each time with the cursor in the same place)', async () => {
    const win = windowOf(1440, 900);
    const user = userEvent.setup();
    const { boxes } = await openAndType(user);
    for (const [w, h] of [[900, 900], [1440, 900], [1440, 659], [1440, 900], [1023, 900], [390, 800], [1440, 900]] as const) {
      win.resize(w, h);
      expectSame(boxes);
    }
  });

  it('the note and the answer are still where they were after everything, in one run', async () => {
    const win = windowOf(1440, 900);
    const user = userEvent.setup();
    const { app, boxes } = await openAndType(user);
    win.resize(800, 900);
    await reread(app.client);
    win.resize(1440, 900);
    await user.click(screen.getByRole('button', { name: 'Draft answers with AI' }));
    await screen.findByText('The users table holds patient names.');
    await reread(app.client);
    expectSame(boxes, { focus: false });
    expect(doors.writes().filter((c) => c.method === 'PATCH')).toHaveLength(1);
  });
});

describe('moving to another request starts a fresh page', () => {
  it('a note typed on one review never shows up under another (the page has a key)', async () => {
    const user = userEvent.setup();
    const { app } = await openAndType(user);
    await act(async () => {
      await app.router.navigate('/submissions/r1/domains/legal');
    });
    // The note would be lost, so the page asks first; the person leaves.
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave' }));
    // the reviewer of Security may not read Legal: nothing of the note is on the page
    await waitFor(() => expect(screen.queryByDisplayValue(TYPED_NOTE)).toBeNull());
    expect(screen.queryByDisplayValue(TYPED_ANSWER)).toBeNull();
  });
});

describe('accessibility', () => {
  it('passes axe with typed text in both boxes', async () => {
    const user = userEvent.setup();
    const { app } = await openAndType(user);
    expect(await axe(app.container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
