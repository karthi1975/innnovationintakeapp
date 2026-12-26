/** The form page of a request whose definition names its parts (ARCH-all-screens, screen 6; S28). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };

describe('IntakeForm: the form page of an IT request (S28)', () => {
  const start = (answers: Record<string, unknown>, step = 2) => {
    fake.def = IT_REQUEST_DEFINITION;
    fake.addDraft(answers as never, 'it1');
    return renderApp(`/submissions/it1/edit?step=${step}`);
  };
  const outcome = () => screen.findByRole('textbox', { name: /What outcome do you expect/ });
  const list = () => screen.getByRole('navigation', { name: 'Parts of your request' });

  it('is headed by the part, with the place and the request on the line under it, and one h1', async () => {
    const { container } = start({ 'basics.title': 'Faster badge printing' });
    await outcome();
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Outcome']);
    expect(screen.getByText('Part 2 of 5 · Faster badge printing')).toBeInTheDocument();
    expect(screen.getByText('Draft, not sent')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('a chosen part: the heading, the tab and the cursor follow', async () => {
    const user = userEvent.setup();
    start({});
    await outcome();
    expect(screen.getByText('Part 2 of 5 · Untitled request')).toBeInTheDocument();
    await user.click(within(list()).getByRole('button', { name: /^IT services/ }));
    const h1 = await screen.findByRole('heading', { level: 1, name: 'IT services' });
    await waitFor(() => expect(h1).toHaveFocus());
    expect(document.title).toContain('IT services · ');
  });

  it('Continue with answers missing: says how many, says it at each, puts the cursor in the first, and counts down', async () => {
    const user = userEvent.setup();
    const { container } = start({});
    const first = await screen.findByRole('textbox', { name: /Who will use or benefit/ });
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('3 questions still need an answer.')).toBeInTheDocument();
    expect(screen.getAllByText('Answer this question to continue.')).toHaveLength(3);
    // The word is for a screen reader; the eye has the mark, the colour and the sentence.
    for (const word of screen.getAllByText('Error:')) expect(word).toHaveStyle({ position: 'absolute', width: '1px' });
    expect(first).toHaveAccessibleDescription(/Error: Answer this question/);
    expect(first).toHaveFocus();
    expect(first).toHaveAccessibleDescription(/Answer this question to continue\./);
    expect(screen.queryByRole('group', { name: 'There is a problem' })).toBeNull();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.type(first, 'Nurses');
    expect(screen.getByText('2 questions still need an answer.')).toBeInTheDocument();
    await user.type(await outcome(), 'Less waiting');
    expect(screen.getByText('1 question still needs an answer.')).toBeInTheDocument();
  });

  it('the foot is Continue, Back, Finish later, with one main button; the first part has no Back', async () => {
    const user = userEvent.setup();
    start({}, 1);
    await screen.findByRole('textbox', { name: /name of your request/i });
    const foot = () =>
      screen
        .getAllByRole('button')
        .map((b) => b.textContent)
        .filter((t) => /^(Continue|Back|Finish later|Save and finish later)$/.test(t ?? ''));
    expect(foot()).toEqual(['Continue', 'Finish later']);
    await user.click(within(list()).getByRole('button', { name: /^Outcome/ }));
    await outcome();
    expect(foot()).toEqual(['Continue', 'Back', 'Finish later']);
    expect(document.querySelectorAll('main [data-variant="primary"]')).toHaveLength(1);
  });

  it('Finish later saves first, then goes Home', async () => {
    const user = userEvent.setup();
    const { router } = start({});
    await user.type(await outcome(), 'Typed last');
    await user.click(screen.getByRole('button', { name: 'Finish later' }));
    await waitFor(() => expect(router.state.location.pathname).not.toContain('/edit'));
    expect(fake.submissions.get('it1')?.answers['basics.expectedOutcome']).toBe('Typed last');
  });

  it('Finish later that cannot save says so beside the button and stays; Try again saves, and it then leaves', async () => {
    const user = userEvent.setup();
    const { router } = start({});
    const box = await outcome();
    fake.failSaves = Infinity;
    await user.type(box, 'Not lost');
    await user.click(screen.getByRole('button', { name: 'Finish later' }));
    const said = await screen.findByText(/Not saved yet, so you are still on this page\./);
    expect(router.state.location.pathname).toContain('/edit');
    expect(box).toHaveValue('Not lost');
    expect(screen.getByText('Not saved.')).toBeInTheDocument();
    fake.failSaves = 0;
    await user.click(within(said).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^Saved \d{1,2}:\d{2}/)).toBeInTheDocument();
    expect(screen.queryByText(/you are still on this page/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Finish later' }));
    await waitFor(() => expect(router.state.location.pathname).not.toContain('/edit'));
  });

  it('Continue that cannot save stays and says so too', async () => {
    const user = userEvent.setup();
    start({ 'basics.beneficiaries': 'Nurses', 'basics.successMeasure': 'Days' });
    const box = await outcome();
    fake.failSaves = Infinity;
    await user.type(box, 'Less waiting');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText(/Not saved yet, so you are still on this page\./)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Outcome' })).toBeInTheDocument();
  });

  it('the files stay on every part, after the questions and before the buttons', async () => {
    start({});
    const box = await outcome();
    const files = screen.getByText(/^Files/);
    expect(box.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(files.compareDocumentPosition(screen.getByRole('button', { name: 'Continue' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
