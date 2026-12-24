import { configure, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { draftScore, FakeAiStaffApi } from '../../../test/fakeAiStaffApi.ts';
import { has } from '../../../test/cssOf.ts';
import { renderAi } from '../../../test/renderAi.tsx';
import { EvidenceProvider, RequestTextProvider, useEvidence } from '../../evidence/index.ts';
import { AppDraftAnalysis } from './AppDraftAnalysis.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const open = () => renderAi(<AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" />);
const draftNow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
  await screen.findByText('Draft, not confirmed');
};

describe('a draft score is not a score until a reviewer confirms it (AI-3)', () => {
  it('asks the AI for a draft, waits in words, then shows "Draft, not confirmed" with the number and the words', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    expect(await screen.findByText(/Preparing a draft/)).toBeInTheDocument();
    expect(await screen.findByText('Draft, not confirmed')).toBeInTheDocument();
    expect(fake.writes()[0]).toMatchObject({ method: 'POST', path: '/submissions/r1/ai-jobs', body: { task: 'domainScore', domain: 'security' } });
    // number and text, never colour alone
    expect(screen.getByText('3 of 5')).toBeInTheDocument();
    expect(screen.getByText('Partly meets the need')).toBeInTheDocument();
    expect(screen.getByText('The idea fits the security need but does not describe where data goes.')).toBeInTheDocument();
    expect(screen.queryByText(/Confirmed by/)).toBeNull();
  });

  it('shows each criterion with its note and the words of the request it rests on, and says what the AI did not rate', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByText('Data protection')).toBeInTheDocument();
    expect(screen.getByText('No patient data is stored.')).toBeInTheDocument();
    expect(screen.getByText('We store nothing about patients.')).toBeInTheDocument();
    expect(screen.getByText(/Not rated by the AI: Vendor risk/)).toBeInTheDocument();
  });

  it('says which attached documents were read, where each quote came from, and what could not be read, in the server\'s words', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByText('Documents read: HECVAT file 1.')).toBeInTheDocument();
    expect(screen.getByText('Security plan file 1 was not read: it is a scanned image.')).toBeInTheDocument();
    expect(screen.getByText('Only named staff can sign in.')).toBeInTheDocument();
    expect(screen.getByText(/From HECVAT file 1, page 2/)).toBeInTheDocument();
    expect(screen.getByText(/From the request: The problem/)).toBeInTheDocument();
  });

  it('confirming by the reviewer sends the draft and the review version, then names who confirmed it and drops the draft label', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    await waitFor(() => expect(fake.writes().some((c) => c.path.endsWith('/score/decision'))).toBe(true));
    expect(fake.writes().find((c) => c.path.endsWith('/score/decision'))).toMatchObject({ method: 'POST', body: { suggestionId: 'sg-score-1', decision: 'accept', expectedVersion: 3 } });
    expect(await screen.findByText(/Confirmed by Rae Security/)).toBeInTheDocument();
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
    expect(screen.getByText('3 of 5')).toBeInTheDocument();
  });

  it('the confirm button is never the first thing in focus', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByRole('button', { name: 'Confirm the score for Security' })).not.toHaveFocus();
  });

  it('lets the reviewer change the score and the words, and sends what they wrote', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Edit the score for Security' }));
    const score = await screen.findByRole('spinbutton', { name: /Your score/ });
    await user.clear(score);
    await user.type(score, '4');
    const why = screen.getByRole('textbox', { name: /Your reasons/ });
    await user.clear(why);
    await user.type(why, 'Better than the draft says.');
    await user.click(screen.getByRole('button', { name: 'Confirm my edited score for Security' }));
    await waitFor(() => expect(fake.writes().some((c) => c.path.endsWith('/score/decision'))).toBe(true));
    expect(fake.writes().find((c) => c.path.endsWith('/score/decision'))?.body).toMatchObject({ decision: 'edit', editedScore: 4, editedRationale: 'Better than the draft says.', expectedVersion: 3 });
    expect(await screen.findByText(/Edited by the reviewer/)).toBeInTheDocument();
    expect(screen.getByText('4 of 5')).toBeInTheDocument();
  });

  it('rejecting drops the draft and offers a new one; nothing is confirmed', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Reject the draft score for Security' }));
    await screen.findByRole('button', { name: 'Draft a score for Security with AI' });
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
    expect(screen.queryByText(/Confirmed by/)).toBeNull();
  });

  it('a person who may not confirm (the analyst) sees the draft, the reason in words, and no confirm control', async () => {
    fake.score.draft = draftScore();
    fake.score.confirm = { allowed: false, reasons: ['Only a reviewer of Security confirms this score.'] };
    open();
    expect(await screen.findByText('Draft, not confirmed')).toBeInTheDocument();
    expect(screen.getByText('Only a reviewer of Security confirms this score.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirm the score/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Reject the draft/ })).toBeNull();
  });

  it('says the draft changed when someone else decided first, and reads it again', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    fake.score.version = 9;
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    expect(await screen.findByText(/changed since you opened it/)).toBeInTheDocument();
  });
});

describe('a sample rubric is labelled SAMPLE to staff (D-5, D-49)', () => {
  it('shows the SAMPLE banner above the draft and on the confirmed score', async () => {
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('SAMPLE RUBRIC — not for decisions')).toBeInTheDocument();
    await draftNow(user);
    expect(screen.getByText('SAMPLE RUBRIC — not for decisions')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    await screen.findByText(/Confirmed by Rae Security/);
    expect(screen.getByText('SAMPLE RUBRIC — not for decisions')).toBeInTheDocument();
  });

  it('shows no banner when the rubric is approved', async () => {
    fake.score.rubric = { ...fake.score.rubric!, status: 'approved' };
    delete fake.score.rubric.sampleLabel;
    open();
    await screen.findByRole('button', { name: 'Draft a score for Security with AI' });
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
  });
});

describe('when the AI is not available nothing is lost (AI-5)', () => {
  it('says in words that the service could not be reached, keeps the page, and offers Try again', async () => {
    fake.outcome = 'unreachable';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The AI service could not be reached.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByText('SAMPLE RUBRIC — not for decisions')).toBeInTheDocument();
  });

  it('says in words when the answers changed after the score was confirmed, and still offers a new draft', async () => {
    fake.score.confirmed = { score: 4, rationale: 'Agreed.', rubricId: 'sample-rubric', sampleLabel: 'SAMPLE RUBRIC — not for decisions', confirmedBy: 'Rae Security', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false, outdated: true, outdatedLabel: 'Confirmed before the answers changed' };
    open();
    expect(await screen.findByText('Confirmed before the answers changed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft a new score for Security with AI' })).toBeInTheDocument();
  });

  it('says why a job failed, and a confirmed score stays where it was', async () => {
    const user = userEvent.setup();
    fake.score.confirmed = { score: 4, rationale: 'Agreed.', rubricId: 'sample-rubric', sampleLabel: 'SAMPLE RUBRIC — not for decisions', confirmedBy: 'Rae Security', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    fake.outcome = { failed: 'timeout' };
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a new score for Security with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The AI service took too long to answer.');
    expect(screen.getByText(/Confirmed by Rae Security/)).toBeInTheDocument();
    expect(screen.getByText('4 of 5')).toBeInTheDocument();
  });

  it('says in words when the server refuses to start a draft', async () => {
    fake.requestError = { code: 'WRONG_STAGE', message: 'AI help is not available at this stage of the request.' };
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI help is not available at this stage of the request.');
  });

  it('a button the server says is not allowed explains why instead of doing nothing', async () => {
    fake.score.request = { allowed: false, reasons: ['Scoring is switched off here until an approved rubric is published.'] };
    open();
    expect(await screen.findByText('Scoring is switched off here until an approved rubric is published.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft a score for Security with AI' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('a job that ends without a usable score says so', () => {
  it('shows a visible working state while the job runs', async () => {
    fake.pollsBeforeDone = 3;
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByText(/Preparing a draft/)).toBeInTheDocument();
    await screen.findByText('Draft, not confirmed');
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('says the AI could not make a score when every criterion was dropped, and never invents one', async () => {
    fake.outcome = 'empty';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft a score for Security with AI' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('could not produce a score from this request');
    expect(alert).toHaveTextContent('try again');
    expect(alert).toHaveTextContent('without it');
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Draft a score for Security with AI' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fake.writes().filter((c) => c.path.endsWith('/ai-jobs'))).toHaveLength(2);
  });
});

describe('accessibility', () => {
  it('has no axe violations as a draft, and as a confirmed score', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await draftNow(user);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    await screen.findByText(/Confirmed by Rae Security/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('each rating shows the words it rests on (ADR-E3)', () => {
  const ANSWERS = [{ questionId: 'q.problem', label: 'The problem', text: 'Today. We store nothing about patients. Ever.' }];
  function ActiveProbe() {
    const ev = useEvidence();
    return <p data-testid="active">{ev?.active ? `${ev.active.claimId}|${ev.active.label}|${ev.active.quote}` : 'none'}</p>;
  }
  const onPage = (answers = ANSWERS) =>
    renderAi(
      <main>
        <RequestTextProvider answers={answers}>
          <EvidenceProvider>
            <ActiveProbe />
            <AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" />
          </EvidenceProvider>
        </RequestTextProvider>
      </main>,
    );

  it('a rating from an answer has "Show in the request"; a rating from a file names the file and the place and has no link', async () => {
    const user = userEvent.setup();
    onPage();
    await draftNow(user);
    const list = screen.getByRole('list', { name: 'Draft score by criterion' });
    const [fromAnswer, fromFile] = Array.from(list.querySelectorAll('li'));
    expect(within(fromAnswer!).getByRole('button', { name: 'Show in the request: The problem' })).toBeInTheDocument();
    expect(within(fromFile!).queryByRole('button')).toBeNull();
    expect(fromFile).toHaveTextContent('From HECVAT file 1, page 2:');
    expect(fromFile).toHaveTextContent('Only named staff can sign in.');
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('one press marks that rating\'s words, and confirming still works as before', async () => {
    const user = userEvent.setup();
    onPage();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Show in the request: The problem' }));
    expect(screen.getByTestId('active')).toHaveTextContent(/\|The problem\|We store nothing about patients\.$/);
    await user.click(screen.getByRole('button', { name: 'Confirm the score for Security' }));
    await waitFor(() => expect(fake.writes().some((c) => c.path.endsWith('/score/decision'))).toBe(true));
    expect(fake.writes().find((c) => c.path.endsWith('/score/decision'))).toMatchObject({ body: { suggestionId: 'sg-score-1', decision: 'accept', expectedVersion: 3 } });
    expect(await screen.findByText(/Confirmed by Rae Security/)).toBeInTheDocument();
  });

  it('says once that the words are no longer in the request, and draws no button, when the answer changed', async () => {
    const user = userEvent.setup();
    onPage([{ questionId: 'q.problem', label: 'The problem', text: 'A different answer now.' }]);
    await draftNow(user);
    expect(screen.getByText('These words are no longer in the request.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
  });

  it('draws no icon on the draft, and no control outside the two providers', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    const group = screen.getByRole('group', { name: 'Draft score for Security' });
    expect(group.querySelector('svg')).toBeNull();
    expect(screen.queryByRole('button', { name: /Show in the request/ })).toBeNull();
  });

  it('has no axe violations as a draft with the links, and with the words gone', async () => {
    const user = userEvent.setup();
    const { container } = onPage();
    await draftNow(user);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Show in the request: The problem' }));
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

// T18b point 9: on the review desk only "Sign off" is red.
describe('look="desk": no second red button', () => {
  const deskOpen = () => renderAi(<AppDraftAnalysis submissionId="r1" domain="security" requestName="INN-2026-0007" look="desk" />);

  it('"Confirm score" is a plain (secondary) button on the desk', async () => {
    const user = userEvent.setup();
    deskOpen();
    await draftNow(user);
    expect(screen.getByRole('button', { name: 'Confirm the score for Security' })).toHaveAttribute('data-variant', 'secondary');
  });

  it('and it is still the red one without the option', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByRole('button', { name: 'Confirm the score for Security' })).toHaveAttribute('data-variant', 'primary');
  });

  it('"Confirm my edited score" is plain on the desk too, and no primary button is anywhere in the panel', async () => {
    const user = userEvent.setup();
    const { container } = deskOpen();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Edit the score for Security' }));
    expect(await screen.findByRole('button', { name: 'Confirm my edited score for Security' })).toHaveAttribute('data-variant', 'secondary');
    expect(container.querySelector('[data-variant="primary"]')).toBeNull();
  });

  it('has no box around the panel on the desk, and still passes axe', async () => {
    const user = userEvent.setup();
    const { container } = deskOpen();
    await draftNow(user);
    const panel = screen.getByRole('region', { name: 'Draft score' });
    expect(has(panel, 'border-top-width', '0(px)?(;|$)')).toBe(true);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
