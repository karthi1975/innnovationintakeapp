import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const titleBox = () => screen.findByRole('textbox', { name: /short title for your idea/i });
/** The step the bar says is current, by its accessible name ("Step 2: Problem…, current step"). */
const currentStep = () => screen.getByRole('button', { current: 'step' });

describe('IntakeForm: Form mode, one question per page', () => {
  it('opens a new draft on question 1 with the draft statement and the save status in words', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await titleBox();
    expect(currentStep()).toHaveAccessibleName(/^Step 1: .*current step$/);
    // The state is a badge next to the title; the save line says it once (D-55).
    expect(screen.getByText('Draft, not sent')).toBeInTheDocument();
    expect(screen.queryByText('This is a draft. It has not been sent.')).toBeNull();
    expect(screen.getAllByText('Your answers are saved as you go.')).toHaveLength(1);
    // one chunk per page: only this question is on the page
    expect(screen.queryByRole('textbox', { name: /problem or unmet need/i })).toBeNull();
  });

  it('the idea-box question has "Why we ask, and an example" like the others, and its help holds both', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit?question=basics.ideaNarrative');
    const box = await screen.findByRole('textbox', { name: /in your own words/ });
    const holder = box.closest('[data-question-id]') as HTMLElement;
    expect(within(holder).getByText('Why we ask, and an example')).toBeInTheDocument();
    expect(within(holder).queryByText('See an example')).toBeNull();
  });

  it('offers the AI way in only when the type offers AI drafting', async () => {
    fake.addDraft({}, 'd1');
    const { unmount } = renderApp('/submissions/d1/edit');
    await titleBox();
    expect(await screen.findByRole('button', { name: 'Describe it and let AI draft the answers instead' })).toBeInTheDocument();
    unmount();
    // The layout still asks for the link (data seeded before the fix), but the type has no AI drafting.
    fake.types = fake.types.map((t) => (t.id === 'innovation' ? { ...t, aiDraft: false } : t));
    fake.calls.length = 0;
    renderApp('/submissions/d1/edit');
    await titleBox();
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/types')).toBe(true));
    expect(screen.queryByRole('button', { name: 'Describe it and let AI draft the answers instead' })).toBeNull();
  });

  it('resumes at the first unanswered required question (Ease)', async () => {
    fake.addDraft({ 'basics.title': 'T', 'strat.problem': 'P', 'basics.description': 'D' }, 'd1');
    renderApp('/submissions/d1/edit');
    expect(await screen.findByRole('textbox', { name: /Who would benefit/i })).toBeInTheDocument();
    expect(currentStep()).toHaveAccessibleName(/^Step 4: /);
  });

  it('opens on the check page when every required question is answered', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/edit');
    expect(await screen.findByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
  });

  it('autosaves a typed answer and the status goes Saving… / Saved hh:mm as text', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await user.type(await titleBox(), 'Bedside checklist');
    await waitFor(() => expect(screen.getByText(/^Saved \d{1,2}:\d{2}/)).toBeInTheDocument());
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Bedside checklist');
  });

  it('shows "Not saved. Trying again…" with the count, keeps the answer, and recovers', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit', { retryDelaysMs: [1000, 1000, 1000] });
    fake.failSaves = 2;
    await user.type(await titleBox(), 'Kept');
    expect(await screen.findByText(/Not saved\. Trying again… \(1 of 3\)/)).toBeInTheDocument();
    expect(screen.getByText('Your last answer is not saved yet.')).toBeInTheDocument();
    expect(screen.getByText(/This site does not keep unsaved answers on your computer/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('Kept');
    await waitFor(() => expect(screen.getByText(/^Saved \d/)).toBeInTheDocument());
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Kept');
  });

  it('when retries stop it says Not saved with Try again, holds Continue on the page, and Try again recovers', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    // A long pause before typing is saved, so the only save is the one the blur asks for (no timing race).
    renderApp('/submissions/d1/edit', { debounceMs: 60_000 });
    fake.failSaves = Infinity;
    await user.type(await titleBox(), 'Still here');
    await user.tab();
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/Not saved\. We could not reach the server\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    // Continue did not move on: still question 1, answer still in the box
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled());
    expect(currentStep()).toHaveAccessibleName(/^Step 1: /);
    expect(screen.getByRole('textbox', { name: /short title/i })).toHaveValue('Still here');
    fake.failSaves = 0;
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    await waitFor(() => expect(screen.getByText(/^Saved \d/)).toBeInTheDocument());
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Still here');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(currentStep()).toHaveAccessibleName(/^Step 2: /));
  });

  it('warns before the browser leaves the page, and in-app, while an answer is unsaved', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/edit');
    fake.failSaves = Infinity;
    await user.type(await titleBox(), 'Unsaved');
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);

    await act(async () => {
      void router.navigate('/');
    });
    expect(await screen.findByText('Leave and lose 1 unsaved answer?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    expect(router.state.location.pathname).toBe('/submissions/d1/edit');
    // Moving to another step of the same form is not leaving, so it is not stopped.
    await act(async () => {
      void router.navigate('/submissions/d1/edit?step=3');
    });
    expect(screen.queryByText('Leave and lose 1 unsaved answer?')).toBeNull();
    await act(async () => {
      void router.navigate('/');
    });
    await user.click(await screen.findByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('does not warn when everything is saved', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await user.type(await titleBox(), 'Saved');
    // "Saved hh:mm" can be left over from an earlier autosave while the last keystrokes are still going to the server, so
    // the line alone does not mean everything is saved. Wait for what does: the server holds the whole answer, and the page
    // has stopped warning (the warning is removed in the render after the last save returns).
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Saved'));
    await waitFor(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
    expect(screen.getByText(/^Saved \d/)).toBeInTheDocument();
  });

  it('"Save and finish later" saves, returns home, and home lists the draft with Continue and where it stopped', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    const { router } = renderApp('/submissions/d1/edit');
    await screen.findByRole('textbox', { name: /problem or unmet need/i });
    await user.type(screen.getByRole('textbox', { name: /problem or unmet need/i }), 'Waste');
    await user.click(screen.getByRole('button', { name: 'Save and finish later' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(fake.submissions.get('d1')?.answers['strat.problem']).toBe('Waste');
    const waiting = await screen.findByRole('region', { name: /Needs you/ });
    expect(within(waiting).getByText('Half done')).toBeInTheDocument();
    // Changed on purpose (D-96): a draft row says "Draft. N questions left." and no longer where it stopped; Continue goes there.
    expect(await within(waiting).findByText(/^Draft\. \d+ questions? left\./)).toBeInTheDocument();
    expect(within(waiting).queryByText(/Stopped at/)).toBeNull();
    await user.click(within(waiting).getByRole('button', { name: 'Continue: Half done' }));
    expect(await screen.findByRole('textbox', { name: /Describe your idea in a few sentences/ })).toBeInTheDocument();
  });

  it('passes axe on a question page', async () => {
    fake.addDraft({}, 'd1');
    const { container } = renderApp('/submissions/d1/edit');
    await titleBox();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('IntakeForm: version conflict (409 with currentAnswers)', () => {
  async function conflicted() {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    // Typing is saved only when the box loses focus, so the clear and the typing are one change (no timing race).
    renderApp('/submissions/d1/edit', { debounceMs: 60_000 });
    const box = await titleBox();
    fake.externalEdit('d1', { 'basics.title': 'Their title' });
    await user.clear(box);
    await user.type(box, 'My title');
    await user.tab();
    const dialog = await screen.findByRole('alertdialog');
    return { user, dialog };
  }

  it('opens "Keep theirs / Keep mine" showing both answers', async () => {
    const { dialog } = await conflicted();
    expect(within(dialog).getByText(/Someone else changed "What is a short title/)).toBeInTheDocument();
    expect(within(dialog).getByText('Their title')).toBeInTheDocument();
    expect(within(dialog).getByText('My title')).toBeInTheDocument();
  });

  it('Keep mine saves my answer over theirs', async () => {
    const { user } = await conflicted();
    await user.click(screen.getByRole('button', { name: 'Keep mine' }));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('My title'));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByRole('textbox', { name: /short title/i })).toHaveValue('My title');
  });

  it('Keep theirs puts their answer in the box and sends nothing more', async () => {
    const { user } = await conflicted();
    const before = fake.patches().length;
    await user.click(screen.getByRole('button', { name: 'Keep theirs' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(await screen.findByRole('textbox', { name: /short title/i })).toHaveValue('Their title');
    await new Promise((r) => setTimeout(r, 50));
    expect(fake.patches()).toHaveLength(before);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Their title');
  });
});

describe('IntakeForm: check your answers and send', () => {
  it('lists every answer with a Change link, and Change returns to the check page afterwards', async () => {
    const user = userEvent.setup();
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    for (const label of ['What is a short title for your idea?', 'Who would benefit from this idea?']) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getAllByText('Bedside discharge checklist').length).toBeGreaterThan(0);
    expect(screen.getByText('Maria Gomez · m.gomez@example.org')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change, What is a short title for your idea?' }));
    const box = await titleBox();
    await user.clear(box);
    await user.type(box, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Back to check your answers' }));
    expect(await screen.findByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    expect(screen.getAllByText('Renamed').length).toBeGreaterThan(0);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Renamed');
  });

  it('blocks Send with the reason and lists what is missing; nothing is sent', async () => {
    const user = userEvent.setup();
    const { 'strat.sponsor': _s, ...rest } = COMPLETE_ROUND1;
    void _s;
    fake.addDraft({ ...rest }, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Send to the intake team is unavailable until one question is answered.')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'There is a problem' })).toBeInTheDocument();
    await user.click(send);
    expect(fake.calls.some((c) => c.path.endsWith('/transitions'))).toBe(false);
  });

  it('Send to the intake team goes to the confirmation with the reference and what happens next, each said once', async () => {
    const user = userEvent.setup();
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { router } = renderApp('/submissions/d1/review');
    await user.click(await screen.findByRole('button', { name: 'Send to the intake team' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/submissions/d1/sent');
    expect(screen.getByText('INN-2026-0007')).toBeInTheDocument();
    expect(screen.getByText('Reference number')).toBeInTheDocument();
    expect(screen.queryByText('Who has it now')).toBeNull();
    expect(screen.getByText('A business analyst reviews your idea and may ask you for more information.')).toBeInTheDocument();
    expect(screen.getByText('We do not send email. If we have a question, it appears on your Home page.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument();
    expect(fake.submissions.get('d1')?.stage).toBe('triage');
  });

  it('the confirmation passes axe and moves focus to its heading', async () => {
    const user = userEvent.setup();
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { container } = renderApp('/submissions/d1/review');
    await user.click(await screen.findByRole('button', { name: 'Send to the intake team' }));
    const h = await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    await waitFor(() => expect(h).toHaveFocus());
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('the check page passes axe', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    const { container } = renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a request that was already sent opens read-only with a way to its page', async () => {
    fake.add({ id: 'x1', stage: 'triage', answers: COMPLETE_ROUND1, reference: 'INN-2026-0003' });
    renderApp('/submissions/x1/edit');
    expect(await screen.findByText('This request can no longer be edited here.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open this request' })).toBeInTheDocument();
  });

  it('says plainly when the request cannot be read, with Try again and a way home', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    fake.failReads = 1;
    renderApp('/submissions/d1/edit');
    expect(await screen.findByText('We could not load your request.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await titleBox();
  });

  it("denies someone else's request in words", async () => {
    fake.add({ id: 'o1', forbidden: true });
    renderApp('/submissions/o1/edit');
    expect(await screen.findByText('You do not have access to this request.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the start page' })).toBeInTheDocument();
  });
});

describe('IntakeForm: answers never reach web storage (D-38)', () => {
  it('typing, saving, failing and recovering writes no answer text to localStorage, sessionStorage or IndexedDB', async () => {
    const user = userEvent.setup();
    const secret = 'Zebra-quartz-4417 idea text';
    const writes: string[] = [];
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k: string, v: string) => {
      writes.push(`${k}=${v}`);
    });
    const idbOpen = vi.fn();
    vi.stubGlobal('indexedDB', { open: idbOpen });
    try {
      fake.addDraft({}, 'd1');
      renderApp('/submissions/d1/edit');
      fake.failSaves = 2;
      await user.type(await titleBox(), secret);
      // Wait for the server to hold the whole text: "Saved" can come from a save made while typing, with only part of it.
      await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe(secret));
      expect(writes.filter((w) => w.includes('Zebra'))).toEqual([]);
      for (const store of [window.localStorage, window.sessionStorage]) {
        for (let i = 0; i < store.length; i += 1) expect(store.getItem(store.key(i) ?? '') ?? '').not.toContain('Zebra');
      }
      expect(idbOpen).not.toHaveBeenCalled();
    } finally {
      setItem.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe('IntakeForm: the step bar and the step in the address (D-52)', () => {
  const bar = () => screen.getByRole('navigation', { name: 'Your idea: steps' });

  it('shows every step of round 1 plus Check as a numbered, clickable item, with the first one current', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await titleBox();
    const items = within(bar()).getAllByRole('listitem');
    expect(items).toHaveLength(8);
    expect(within(items[7]!).getByText('Check')).toBeInTheDocument();
    expect(currentStep()).toHaveAccessibleName(/^Step 1: .*current step$/);
  });

  it('puts the step in the address from the start, so a reload stays where the person was', async () => {
    fake.addDraft({ 'basics.title': 'T', 'strat.problem': 'P' }, 'd1');
    const { router } = renderApp('/submissions/d1/edit');
    await screen.findByRole('textbox', { name: /Describe your idea in a few sentences/ });
    expect(router.state.location.search).toBe('?step=3');
  });

  it('opens at the step named in the address, whatever the person had answered', async () => {
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit?step=5');
    expect(await screen.findByRole('group', { name: /sponsor/i })).toBeInTheDocument();
    expect(currentStep()).toHaveAccessibleName(/^Step 5: /);
  });

  it('a step past the last question is the check page, and one past that is still the check page', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/edit?step=99');
    expect(await screen.findByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    expect(currentStep()).toHaveAccessibleName(/^Step 8: Check/);
  });

  it('choosing a step saves what was typed first, then goes there; Back returns to the step before', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/edit');
    await user.type(await titleBox(), 'Typed then jumped');
    await user.click(within(bar()).getByRole('button', { name: /^Step 4: / }));
    await screen.findByRole('textbox', { name: /Who would benefit/i });
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed then jumped');
    expect(router.state.location.search).toBe('?step=4');
    expect(currentStep()).toHaveAccessibleName(/^Step 4: /);
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await titleBox()).toHaveValue('Typed then jumped');
    expect(currentStep()).toHaveAccessibleName(/^Step 1: /);
  });

  it('a step can be chosen even when the page has a question unanswered (no validation on a jump)', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await titleBox();
    await user.click(within(bar()).getByRole('button', { name: /^Step 6: / }));
    expect(await screen.findByRole('radiogroup', { name: /artificial intelligence/i })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'There is a problem' })).toBeNull();
  });

  it('marks a step done once it is answered, and says Needs attention only for a step that was visited and is still missing something', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'Done one' }, 'd1');
    renderApp('/submissions/d1/edit?step=1');
    await titleBox();
    // Never visited and unanswered: not started, and no warning yet.
    expect(within(bar()).queryByText('Needs attention')).toBeNull();
    expect(within(bar()).getByRole('button', { name: /^Step 2: .*not started/ })).toBeInTheDocument();
    expect(within(bar()).getByRole('button', { name: /^Step 1: .*current step/ })).toBeInTheDocument();
    // Visit step 2, leave it blank, move on: now it needs attention, in words.
    await user.click(within(bar()).getByRole('button', { name: /^Step 2: / }));
    await screen.findByRole('textbox', { name: /problem or unmet need/i });
    await user.click(within(bar()).getByRole('button', { name: /^Step 3: / }));
    await screen.findByRole('textbox', { name: /Describe your idea in a few sentences/ });
    expect(within(bar()).getByText('Needs attention')).toBeVisible();
    expect(within(bar()).getByRole('button', { name: /^Step 2: .*needs attention/i })).toBeInTheDocument();
    expect(within(bar()).getByRole('button', { name: /^Step 1: .*done/ })).toBeInTheDocument();
  });

  it('after the check page has been seen, every step still missing a required answer needs attention, and Check says so too', async () => {
    const user = userEvent.setup();
    fake.addDraft({ 'basics.title': 'T' }, 'd1');
    renderApp('/submissions/d1/review?step=8');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    await user.click(within(bar()).getByRole('button', { name: /^Step 2: / }));
    await screen.findByRole('textbox', { name: /problem or unmet need/i });
    expect(within(bar()).getByRole('button', { name: /^Step 3: .*needs attention/i })).toBeInTheDocument();
    expect(within(bar()).getByRole('button', { name: /^Step 8: Check.*needs attention/i })).toBeInTheDocument();
  });

  it('puts Continue first, then Back, then Save and finish later; the first page has no Back', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await titleBox();
    const names = () =>
      screen
        .getAllByRole('button')
        .map((b) => b.textContent)
        .filter((t) => ['Continue', 'Back', 'Save and finish later'].includes(t ?? ''));
    expect(names()).toEqual(['Continue', 'Save and finish later']);
    await user.click(within(bar()).getByRole('button', { name: /^Step 2: / }));
    await screen.findByRole('textbox', { name: /problem or unmet need/i });
    expect(names()).toEqual(['Continue', 'Back', 'Save and finish later']);
  });

  it('says the patient-details reminder once on a page, not under each box', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderApp('/submissions/d1/edit');
    await titleBox();
    expect(screen.getAllByText('Do not enter patient details.')).toHaveLength(1);
    await user.click(within(bar()).getByRole('button', { name: /^Step 6: / }));
    await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
    // Yes/no questions alone: nothing to type, so no reminder.
    expect(screen.queryByText('Do not enter patient details.')).toBeNull();
  });

  it('the page with the bar passes axe', async () => {
    fake.addDraft({}, 'd1');
    const { container } = renderApp('/submissions/d1/edit?step=3');
    await screen.findByRole('textbox', { name: /Describe your idea in a few sentences/ });
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('IntakeForm: the approved-sponsor rule uses the list (ARCH-approved-sponsors 3.6)', () => {
  const riley = { sponsorId: 'sp-old', displayName: 'Riley Chen', mail: 'r.chen@example.org', title: 'Dean', department: 'Surgery' };
  const listed = { items: [{ id: 'sp-1', name: 'Maria Gomez', email: 'm.gomez@example.org', department: 'Nursing', title: 'CNO' }], contact: null };
  const MESSAGE = 'Riley Chen is no longer an approved sponsor. Choose another sponsor from the list.';

  it('blocks Check and send in a draft when the chosen sponsor is not active, with the message', async () => {
    const user = userEvent.setup();
    fake.sponsors = listed;
    fake.addDraft({ ...COMPLETE_ROUND1, 'strat.sponsor': riley }, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    await waitFor(() => expect(send).toHaveAttribute('aria-disabled', 'true'));
    await user.click(send);
    expect(within(screen.getByRole('group', { name: 'There is a problem' })).getByRole('link', { name: new RegExp(MESSAGE) })).toBeInTheDocument();
    expect(fake.calls.some((c) => c.path.endsWith('/transitions'))).toBe(false);
  });

  it('does not block when the sponsor is on the list', async () => {
    fake.sponsors = listed;
    fake.addDraft({ ...COMPLETE_ROUND1, 'strat.sponsor': { ...riley, sponsorId: 'sp-1', displayName: 'Maria Gomez' } }, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/sponsors')).toBe(true));
    expect(send).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('does not falsely block when the list cannot be loaded (the server still checks)', async () => {
    fake.sponsors = 'fail';
    fake.addDraft({ ...COMPLETE_ROUND1, 'strat.sponsor': riley }, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/sponsors')).toBe(true));
    expect(send).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('does not block a reply to an analyst, and does not even ask for the list', async () => {
    fake.sponsors = listed;
    fake.add({ id: 'm1', stage: 'moreInfo', reference: 'INN-2026-0004', answers: { ...COMPLETE_ROUND1, 'strat.sponsor': riley } });
    renderApp('/submissions/m1/review');
    const done = await screen.findByRole('button', { name: 'Done, back to the questions' });
    expect(done).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText(MESSAGE)).toBeNull();
  });
});

describe('IntakeForm and Sent: where the request went', () => {
  it("a type whose definition does not route by the requester's answers shows no routing block and the usual Send words", async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/edit');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(screen.queryByText('Where your request will go')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send to the intake team' })).toBeInTheDocument();
  });

  it('the Sent page names the IT domains the request went to, once, as a list a screen reader hears with its count', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: ['Data', 'AI', 'Project Management'] } }));
    const list = await screen.findByRole('list', { name: 'Sent to 3 IT domains' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Data', 'AI', 'Project Management']);
    expect(screen.queryByText(/Your request was sent to/)).toBeNull();
  });

  it('the Sent page says so when one domain is routed (singular)', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: ['Data'] } }));
    const list = await screen.findByRole('list', { name: 'Sent to 1 IT domain' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Data']);
  });

  it('the Sent page says the intake coordinator has it when no domain was routed', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'ITR-2026-0001', answers: COMPLETE_ROUND1 });
    const { router } = renderApp('/');
    await act(() => router.navigate('/submissions/p1/sent', { state: { routedTo: [] } }));
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    expect(screen.queryByRole('list', { name: /IT domain/ })).toBeNull();
  });

  it('the Sent page of a request without that information reads as before', async () => {
    fake.add({ id: 'p1', stage: 'triage', reference: 'INN-2026-0001', answers: COMPLETE_ROUND1 });
    renderApp('/submissions/p1/sent');
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    expect(screen.queryByText(/IT domain/)).toBeNull();
  });
});

describe("IntakeForm: the requester's routing summary for the IT request, through the projected definition", () => {
  // The fake serves the submitter projection the server builds (projectDefinitionForSubmitter), not the full definition.
  const IT_ANSWERS = {
    'basics.title': 'Faster badge printing',
    'strat.problem': 'New staff wait days for a badge.',
    'basics.beneficiaries': 'New staff and the badge office.',
    'basics.expectedOutcome': 'Badges ready on the first day.',
    'basics.successMeasure': 'Share of badges ready on day one.',
    'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
    'route.existingService': 'yes',
    'route.agreement': 'no',
    'route.newDesign': 'no',
    'route.nonPublicData': 'yes',
    'basics.involvesPHI': 'no',
    'route.application': 'no',
    'route.newProduct': 'no',
    'route.usesAI': 'unsure',
    'route.safety': 'no',
    'route.effort': 'le80',
  };

  it('names the browser tab by the part, from the definition, for an IT request; never "Your idea"', async () => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.types = [
      {
        id: IT_REQUEST_DEFINITION.typeId,
        label: 'IT request',
        description: '',
        referencePrefix: 'ITR',
        order: 2,
        publishedVersion: 1,
        startable: true,
        aiDraft: false,
      },
    ];
    fake.addDraft(IT_ANSWERS, 'it1');
    renderApp('/submissions/it1/edit?step=2');
    await waitFor(() => expect(document.title).toContain('Outcome · '));
    expect(document.title).not.toContain('Faster badge printing'); // the words a person typed stay out of the browser's history
    expect(document.title).not.toContain('Your idea');
  });

  const setUpIt = (answers: Record<string, unknown>) => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.types = [
      {
        id: IT_REQUEST_DEFINITION.typeId,
        label: 'IT request',
        description: '',
        referencePrefix: 'ITR',
        order: 2,
        publishedVersion: 1,
        startable: true,
        aiDraft: false,
      },
    ];
    fake.addDraft(answers as never, 'it1');
  };

  it('names the pages by what is on them, and the check page last (UX-7)', async () => {
    setUpIt(IT_ANSWERS);
    renderApp('/submissions/it1/edit?step=1');
    await screen.findByRole('textbox', { name: /name of your request/i });
    const list = screen.getByRole('navigation', { name: 'Parts of your request' });
    const names = within(list)
      .getAllByRole('button')
      .map((b) => (b.textContent ?? '').replace(/, (not )?(answered|done).*$/, ''));
    expect(names).toEqual(['Your request', 'Outcome', 'IT services', 'Design and data', 'New work, AI and effort', 'Check and send']);
  });

  it('asks the optional narrative last on the Outcome page as "Anything else the reviewers should know?" (UX-7)', async () => {
    setUpIt(IT_ANSWERS);
    renderApp('/submissions/it1/edit?step=2');
    const narrative = await screen.findByRole('textbox', { name: /Anything else the reviewers should know\?/ });
    const boxes = screen.getAllByRole('textbox');
    expect(boxes[boxes.length - 1]).toBe(narrative);
    expect(screen.queryByRole('textbox', { name: /in your own words/i })).toBeNull();
    expect(narrative).not.toBeRequired();
  });

  it('says the Unsure note once at the top of each routing page and in no question help (UX-7)', async () => {
    setUpIt(IT_ANSWERS);
    renderApp('/submissions/it1/edit?step=3');
    await screen.findByRole('radiogroup', { name: /existing, approved IT service/ });
    expect(screen.getAllByText('Choose Unsure if you do not know. A specialist will check.')).toHaveLength(1);
    const first = screen.getByRole('group', { name: /^Part 3 of 5: IT services$/ });
    expect(first.firstElementChild).toHaveTextContent('Choose Unsure if you do not know. A specialist will check.');
    // the first page has no such note
  });

  it('names no intake team on the Send button of an IT request, before or after the routing is known (UX-7)', async () => {
    setUpIt({ ...IT_ANSWERS, 'route.usesAI': undefined, 'route.effort': undefined });
    renderApp('/submissions/it1/review');
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    expect(screen.queryByRole('button', { name: /intake team/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Send the request' })).toBeInTheDocument();
  });

  it('shows one line for the IT domains that cannot be shown yet, not one block per domain (UX-8)', async () => {
    setUpIt({ ...IT_ANSWERS, 'route.effort': undefined, 'route.newProduct': undefined });
    renderApp('/submissions/it1/review');
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    expect(await screen.findByText(/We cannot show \d+ IT domains? yet\. Answer what is missing and (they|it) will appear here\./)).toBeInTheDocument();
    expect(screen.queryByText(/Cannot decide yet for/)).toBeNull();
  });

  it('names each IT domain with the answer that brings it in, and the Send button counts them', async () => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.types = [
      {
        id: IT_REQUEST_DEFINITION.typeId,
        label: 'IT request',
        description: '',
        referencePrefix: 'ITR',
        order: 2,
        publishedVersion: 1,
        startable: true,
        aiDraft: false,
      },
    ];
    fake.addDraft(IT_ANSWERS, 'it1');
    renderApp('/submissions/it1/review');
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    const lines = within(screen.getByRole('list', { name: 'IT domains it goes to' })).getAllByRole('listitem');
    expect(lines).toHaveLength(3);
    expect(lines.find((l) => l.textContent?.startsWith('Data'))).toHaveTextContent(/Yes/);
    expect(lines.find((l) => l.textContent?.startsWith('AI'))).toHaveTextContent('Artificial intelligence: Unsure');
    expect(lines.find((l) => l.textContent?.startsWith('Project Management'))).toHaveTextContent('Because of the 2 others');
    expect(screen.getByRole('button', { name: 'Send to 3 IT domains' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send to the intake team' })).toBeNull();
  });
});

describe('IntakeForm: check these answers before sending (C2, S-A1)', () => {
  const ML = 'The vendor says it uses machine learning to rank results.';
  const IT = {
    'basics.title': 'Faster badge printing',
    'strat.problem': ML,
    'basics.beneficiaries': 'New staff and the badge office.',
    'basics.expectedOutcome': 'Badges ready on the first day.',
    'basics.successMeasure': 'Share of badges ready on day one.',
    'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
    'route.existingService': 'yes',
    'route.agreement': 'no',
    'route.newDesign': 'no',
    'route.nonPublicData': 'no',
    'route.application': 'no',
    'route.newProduct': 'no',
    'route.healthSystemValue': 'no',
    'route.insideOutsideOrMarket': 'unsure',
    'route.usesAI': 'no',
    'route.safety': 'no',
    'route.effort': 'le80',
  };
  const AI_QUESTION = 'Will the solution use artificial intelligence or machine learning?';
  const setUp = (answers: Record<string, unknown>) => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.types = [
      {
        id: IT_REQUEST_DEFINITION.typeId,
        label: 'IT request',
        description: '',
        referencePrefix: 'ITR',
        order: 2,
        publishedVersion: 1,
        startable: true,
        aiDraft: false,
      },
    ];
    fake.addDraft(answers as never, 'it1');
  };
  const checkBlock = () => screen.findByRole('region', { name: 'Check these answers before you send' });

  it("shows one check with the requester's own sentence quoted, and holds Send with the reason in words", async () => {
    setUp(IT);
    renderApp('/submissions/it1/review');
    const block = await checkBlock();
    expect(within(block).getByText(`Your description says “${ML}” You answered No to “${AI_QUESTION}”. Is No right?`)).toBeInTheDocument();
    expect(within(block).getAllByRole('listitem')).toHaveLength(1);
    const send = screen.getByRole('button', { name: 'Answer 1 check to send' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(send).toHaveAccessibleDescription('First, check the answer above.');
    await userEvent.setup().click(send);
    expect(fake.calls.some((c) => c.path.endsWith('/transitions'))).toBe(false);
  });

  it('Change my answer opens the question in place; after Yes and Done the check is gone and AI is where it goes', async () => {
    const user = userEvent.setup();
    setUp(IT);
    renderApp('/submissions/it1/review');
    const block = await checkBlock();
    const goesTo = () => screen.getByRole('region', { name: 'Where it goes' });
    expect(within(goesTo()).queryByText('AI')).toBeNull();
    await user.click(within(block).getByRole('button', { name: `Change my answer to: ${AI_QUESTION}` }));
    await user.click(within(await screen.findByRole('radiogroup', { name: new RegExp(AI_QUESTION.slice(0, 30)) })).getByRole('radio', { name: 'Yes' }));
    await user.type(await screen.findByRole('textbox', { name: /What would the AI do/ }), 'Rank results.');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    expect(screen.queryByRole('region', { name: 'Check these answers before you send' })).toBeNull();
    expect(within(goesTo()).getByText('AI')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Send to \d+ IT domains?$/ })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('keeping the answer releases Send, and Send carries the kept check', async () => {
    const user = userEvent.setup();
    setUp(IT);
    renderApp('/submissions/it1/review');
    const block = await checkBlock();
    await user.click(within(block).getByRole('button', { name: `No is right for: ${AI_QUESTION}` }));
    expect(screen.getByText(`You kept No for “${AI_QUESTION}”. It stays as your answer.`)).toBeInTheDocument();
    expect(screen.queryByText(/still needs your answer/)).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Send to / }));
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    const sent = fake.calls.find((c) => c.path.endsWith('/transitions'))!;
    expect((sent.body as { keptChecks?: unknown }).keptChecks).toEqual([{ questionId: 'route.usesAI', phrase: 'machine learning' }]);
  });

  it('says in words when the server refuses Send because a check has no answer', async () => {
    const user = userEvent.setup();
    setUp(IT);
    fake.submitRefusal = { code: 'CHECKS_UNANSWERED', message: 'Answer the checks first.' };
    renderApp('/submissions/it1/review');
    const block = await checkBlock();
    await user.click(within(block).getByRole('button', { name: `No is right for: ${AI_QUESTION}` }));
    await user.click(screen.getByRole('button', { name: /^Send to / }));
    expect(await screen.findByText(/Nothing was sent\. One or more checks on the check page have no answer yet/)).toBeInTheDocument();
  });

  it('raises no check for a Yes or Unsure answer, and a plain description sends without any', async () => {
    setUp({ ...IT, 'route.usesAI': 'yes', 'basics.aiPurpose': 'Ranking results.' });
    renderApp('/submissions/it1/review');
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    expect(screen.queryByRole('region', { name: 'Check these answers before you send' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Send to / })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('raises no check for Unsure, and sends no keptChecks when nothing was shown', async () => {
    const user = userEvent.setup();
    setUp({ ...IT, 'route.usesAI': 'unsure' });
    renderApp('/submissions/it1/review');
    await screen.findByRole('heading', { level: 1, name: 'Check and send' });
    expect(screen.queryByRole('region', { name: 'Check these answers before you send' })).toBeNull();
    await user.click(screen.getByRole('button', { name: /^Send to / }));
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    expect(fake.calls.find((c) => c.path.endsWith('/transitions'))!.body).not.toHaveProperty('keptChecks');
  });

  it('Innovation shows no checks', async () => {
    fake.addDraft(COMPLETE_ROUND1, 'd1');
    renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(screen.queryByRole('region', { name: 'Check these answers before you send' })).toBeNull();
  });

  it('the check page with a check passes axe', async () => {
    setUp(IT);
    const { container } = renderApp('/submissions/it1/review');
    await checkBlock();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
