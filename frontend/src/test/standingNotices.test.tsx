/**
 * Concise and clear (D-55): a standing notice is said once per screen, never once per box or once per region.
 * Each screen is rendered with the test double and every notice is counted in what a person can read.
 */
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMPLETE_ROUND1, FakeSubmissionApi } from './fakeSubmissionApi.ts';
import { renderApp } from './renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const NOTICES: readonly [string, RegExp][] = [
  ['patient details', /Do not enter patient details/],
  ['saved as you go', /Your answers are saved as you go/],
  ['no email', /We do not send email/],
  ['draft state', /^Draft, not sent$/],
  ['nothing is filled in', /nothing is filled in until you accept it/i],
  ['switch at any time', /You can switch at any time/],
];

const SCREENS: readonly [string, string, (f: FakeSubmissionApi) => void][] = [
  ['Home', '/', (f) => f.addDraft({ 'basics.title': 'Half' }, 'd1')],
  ['start', '/new/innovation', () => {}],
  ['one question per page', '/submissions/d1/edit?step=2', (f) => f.addDraft({ 'basics.title': 'T' }, 'd1')],
  ['follow-up page', '/submissions/d1/edit?step=6', (f) => f.addDraft({ ...COMPLETE_ROUND1, 'basics.usesAI': true, 'basics.involvesPHI': true }, 'd1')],
  ['check', '/submissions/d1/review', (f) => f.addDraft(COMPLETE_ROUND1, 'd1')],
  ['one-screen AI', '/submissions/d1/describe', (f) => f.addDraft({}, 'd1')],
  ['request, draft', '/submissions/d1', (f) => f.addDraft({ 'basics.title': 'Half' }, 'd1')],
  ['request, sent', '/submissions/a1', (f) => f.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 })],
  ['sent', '/submissions/d1/sent', (f) => f.add({ id: 'd1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 })],
];

describe('standing notices are said once per screen (D-55)', () => {
  it.each(SCREENS)('%s', async (_name, path, seed) => {
    seed(fake);
    renderApp(path);
    // wait for the screen to settle on its own heading, whatever it is
    await screen.findByRole('heading', { level: 1 });
    await new Promise((r) => setTimeout(r, 50));
    for (const [what, re] of NOTICES) {
      const found = screen.queryAllByText(re);
      expect(found.length, `"${what}" appears ${found.length} times`).toBeLessThanOrEqual(1);
    }
  });

  it('the question page says the patient-details reminder once, even with three free-text boxes on it', async () => {
    fake.addDraft({ ...COMPLETE_ROUND1, 'basics.usesAI': true, 'basics.involvesPHI': true }, 'd1');
    renderApp('/submissions/d1/edit?step=6');
    await screen.findByRole('radiogroup', { name: /artificial intelligence/i });
    expect(screen.getAllByText(/Do not enter patient details/)).toHaveLength(1);
  });
});
