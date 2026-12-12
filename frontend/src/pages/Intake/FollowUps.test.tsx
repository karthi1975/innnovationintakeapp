/**
 * Follow-up questions that appear as the submitter answers (D-54). The definition drives them: "Does this idea use AI?"
 * is followed by "What would the AI do?" on Yes, and the PHI flag by "What patient information…?". The page never
 * decides this itself; what is required and what blocks Send comes from the shared engine.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const BEFORE_FLAGS = { ...COMPLETE_ROUND1 } as Record<string, never>;
delete BEFORE_FLAGS['basics.usesAI'];
delete BEFORE_FLAGS['basics.involvesPHI'];

const usesAi = () => screen.getByRole('radiogroup', { name: /artificial intelligence/i });
const phi = () => screen.getByRole('radiogroup', { name: /Protected Health Information/i });
const yes = (group: HTMLElement) => within(group).getByRole('radio', { name: 'Yes' });
const no = (group: HTMLElement) => within(group).getByRole('radio', { name: 'No' });
const purposeBox = () => screen.queryByRole('textbox', { name: /What would the AI do in this idea/ });
const phiDetailBox = () => screen.queryByRole('textbox', { name: /What patient information would it use/ });
const stepButton = (n: number) => screen.getByRole('button', { name: new RegExp(`^Step ${n}: `) });

async function openFlagsPage(answers: Record<string, unknown> = BEFORE_FLAGS) {
  fake.addDraft(answers as never, 'd1');
  const app = renderApp('/submissions/d1/edit?step=6');
  await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
  return app;
}

describe('a follow-up question appears under its parent when the answer is Yes (D-54)', () => {
  it('fetches the pinned definition by type and version, not a built-in copy', async () => {
    await openFlagsPage();
    expect(fake.calls.some((c) => c.method === 'GET' && c.path === '/types/innovation/definitions/1')).toBe(true);
  });

  it('shows nothing extra before the answer, then adds the follow-up right under the parent, with the reason, announced without moving focus', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    expect(purposeBox()).toBeNull();
    await user.click(yes(usesAi()));
    const box = await screen.findByRole('textbox', { name: /What would the AI do in this idea/ });
    // same page, directly after its parent in the reading order
    expect(usesAi().compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition(phi()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText('New question')).toBeInTheDocument();
    expect(screen.getByText('Shown because: AI is expected.')).toBeInTheDocument();
    // announced in a polite region; the person's place does not move
    const notice = screen.getByText('One more question was added: What would the AI do in this idea?');
    expect(notice.closest('[role="status"], [aria-live]')).not.toBeNull();
    expect(yes(usesAi())).toHaveFocus();
    expect(screen.getByRole('button', { name: /^Step 6: .*current step/ })).toHaveAttribute('aria-current', 'step');
  });

  it('is required: Continue stays on the page and says which question to answer', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(usesAi()));
    await user.click(no(phi()));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('group', { name: 'There is a problem' })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'There is a problem' })).getByText(/What would the AI do in this idea/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Step 6: .*current step/ })).toBeInTheDocument();
    // answering it lets the person go on
    await user.type(purposeBox()!, 'Sort incoming referral letters.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('textbox', { name: /in your own words/i });
    expect(fake.submissions.get('d1')?.answers['basics.aiPurpose']).toBe('Sort incoming referral letters.');
  });

  it('the step bar marks the step as needing attention once the person has been there and left an answer out', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(usesAi()));
    await user.click(no(phi()));
    await user.click(stepButton(7));
    await screen.findByRole('textbox', { name: /in your own words/i });
    const six = stepButton(6);
    expect(six).toHaveAccessibleName(/Needs attention/);
    expect(within(six).getByText('Needs attention')).toBeInTheDocument();
    await user.click(six);
    await user.type(await screen.findByRole('textbox', { name: /What would the AI do in this idea/ }), 'Sort letters.');
    await user.click(stepButton(7));
    await screen.findByRole('textbox', { name: /in your own words/i });
    expect(stepButton(6)).not.toHaveAccessibleName(/Needs attention/);
    expect(stepButton(6)).toHaveAccessibleName(/done/);
  });

  it('the patient-information follow-up carries its caption directly under the box, always visible, and the box points at it', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(phi()));
    const box = await screen.findByRole('textbox', { name: /What patient information would it use/ });
    const caption = screen.getByText('Describe the kinds of information only. Do not enter actual patient details.');
    expect(box.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.getAttribute('aria-describedby') ?? '').toContain(caption.id);
    expect(screen.getByText('Shown because: Patient information is involved.')).toBeInTheDocument();
    // the page still says the standing reminder once
    expect(screen.getAllByText('Do not enter patient details.')).toHaveLength(1);
  });

  it('a question with no caption shows none', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(usesAi()));
    await screen.findByRole('textbox', { name: /What would the AI do in this idea/ });
    expect(screen.queryByText(/Describe the kinds of information only/)).toBeNull();
  });
});

describe('a follow-up goes away when the answer changes back, and its text is kept but not sent (D-54)', () => {
  it('No hides it, says the answer is kept and will not be sent, and Yes brings the same words back', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(usesAi()));
    await user.type(await screen.findByRole('textbox', { name: /What would the AI do in this idea/ }), 'Sort letters.');
    await user.click(no(usesAi()));
    await waitFor(() => expect(purposeBox()).toBeNull());
    expect(screen.getByText('Your answer to "What would the AI do in this idea?" is kept but will not be sent. It comes back if you change your answer back.')).toBeInTheDocument();
    expect(no(usesAi())).toHaveFocus();
    await user.click(yes(usesAi()));
    expect(await screen.findByRole('textbox', { name: /What would the AI do in this idea/ })).toHaveValue('Sort letters.');
  });

  it('the same holds for the patient-information follow-up', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(yes(phi()));
    await user.type(await screen.findByRole('textbox', { name: /What patient information would it use/ }), 'Appointment times; nurses only.');
    await user.click(no(phi()));
    await waitFor(() => expect(phiDetailBox()).toBeNull());
    expect(screen.getByText(/Your answer to "What patient information would it use, and who would see it\?" is kept but will not be sent/)).toBeInTheDocument();
  });

  it('a hidden follow-up does not stop Continue, and is not required on its way to Check', async () => {
    const user = userEvent.setup();
    await openFlagsPage();
    await user.click(no(usesAi()));
    await user.click(no(phi()));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await screen.findByRole('textbox', { name: /in your own words/i });
  });
});

describe('what blocks Send follows the engine (D-54)', () => {
  it('Yes without the follow-up blocks Send and names it; answering it unblocks', async () => {
    const user = userEvent.setup();
    fake.addDraft({ ...COMPLETE_ROUND1, 'basics.usesAI': true } as never, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Send to the intake team is unavailable until one question is answered correctly.')).toBeInTheDocument();
    const problems = screen.getByRole('group', { name: 'There is a problem' });
    expect(within(problems).getByText(/What would the AI do in this idea/)).toBeInTheDocument();
    await user.click(within(problems).getByRole('link', { name: /What would the AI do in this idea/ }));
    await user.type(await screen.findByRole('textbox', { name: /What would the AI do in this idea/ }), 'Sort letters.');
    await user.click(screen.getByRole('button', { name: 'Back to check your answers' }));
    await user.click(await screen.findByRole('button', { name: 'Send to the intake team' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('a stale follow-up answer under a No does not block Send, and is not shown on the check page', async () => {
    const user = userEvent.setup();
    fake.addDraft({ ...COMPLETE_ROUND1, 'basics.aiPurpose': 'Left over from before.' } as never, 'd1');
    renderApp('/submissions/d1/review');
    const send = await screen.findByRole('button', { name: 'Send to the intake team' });
    expect(send).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('Left over from before.')).toBeNull();
    expect(screen.queryByText('What would the AI do in this idea?')).toBeNull();
    await user.click(send);
    expect(await screen.findByRole('heading', { level: 1, name: 'Your request was sent' })).toBeInTheDocument();
  });

  it('an answered follow-up is listed on the check page under Yes', async () => {
    fake.addDraft({ ...COMPLETE_ROUND1, 'basics.usesAI': true, 'basics.aiPurpose': 'Sort letters.' } as never, 'd1');
    renderApp('/submissions/d1/review');
    await screen.findByRole('heading', { name: 'Check your answers before sending' });
    expect(screen.getByText('What would the AI do in this idea?')).toBeInTheDocument();
    expect(screen.getByText('Sort letters.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to the intake team' })).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('follow-ups on the one-screen AI page share the screen with their parent', () => {
  it('Yes adds the follow-up in the same section as its parent, with no page change', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    const { router } = renderApp('/submissions/d1/describe');
    await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
    await user.click(yes(usesAi()));
    const box = await screen.findByRole('textbox', { name: /What would the AI do in this idea/ });
    expect(within(screen.getByRole('region', { name: 'Your answers' })).getByRole('textbox', { name: /What would the AI do/ })).toBe(box);
    expect(router.state.location.pathname).toBe('/submissions/d1/describe');
    // it counts toward "answered" and toward what blocks Check and send
    expect(screen.getByText('1 of 8 answered')).toBeInTheDocument();
    await user.type(box, 'Sort letters.');
    expect(screen.getByText('2 of 8 answered')).toBeInTheDocument();
    await user.click(no(phi()));
    expect(screen.getByText('3 of 8 answered')).toBeInTheDocument();
  });

  it('keeps hidden follow-up answers out of the count and out of what blocks Check and send', async () => {
    const user = userEvent.setup();
    fake.addDraft({ ...COMPLETE_ROUND1, 'basics.aiPurpose': 'Left over from before.' } as never, 'd1');
    renderApp('/submissions/d1/describe');
    // the page opens with answered questions folded to one line; Change opens the one asked about
    await user.click(await screen.findByRole('button', { name: 'Change AI' }));
    await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
    expect(screen.getByText('7 of 7 answered')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check and send' })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('the follow-up reveal passes axe', async () => {
    const user = userEvent.setup();
    const { container } = await openFlagsPage();
    await user.click(yes(usesAi()));
    await user.click(yes(phi()));
    await screen.findByRole('textbox', { name: /What patient information would it use/ });
    await act(async () => {});
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
