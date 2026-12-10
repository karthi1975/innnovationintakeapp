import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { FIELD_TYPES, FREE_TEXT_FIELD_TYPES } from '@intake/shared/definitions/registries';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockDirectory } from '../../platform/mock/directory.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DEMO_DEFINITION, DEMO_QUESTIONS, OPTIONAL_IDS } from './demo.fixture.ts';
import { AppFormRenderer } from './AppFormRenderer.tsx';
import { FormPreview } from './FormPreview.tsx';

const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };

function holder(container: HTMLElement, id: string): HTMLElement {
  const el = container.querySelector<HTMLElement>(`[data-question-id="${id}"]`);
  if (!el) throw new Error(`no question ${id} on screen`);
  return el;
}

/** What a field's control is made of, ignoring ids. */
function signature(el: HTMLElement): string {
  const control = el.querySelector('[data-field-control]');
  return Array.from(control?.querySelectorAll('*') ?? [])
    .map((e) => `${e.tagName}:${e.getAttribute('role') ?? ''}:${e.getAttribute('type') ?? ''}`)
    .join(' ');
}

afterEach(() => {
  mockDirectory.setDown(false);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The step the bar says is current ("Step 2: …, current step") and how many steps it shows (the last is Check). */
const stepIs = (n: number): void => expect(screen.getByRole('button', { current: 'step' })).toHaveAccessibleName(new RegExp(`^Step ${n}: `));
const stepCount = (): number => within(screen.getByRole('navigation', { name: /: steps$/ })).getAllByRole('listitem').length;

const preview = (viewId: string, extra: Partial<React.ComponentProps<typeof FormPreview>> = {}) => (
  <FormPreview definition={DEMO_DEFINITION} viewId={viewId} {...extra} />
);

describe('same control in both layouts (Affordances, Consistency)', () => {
  it('renders each field type with the same control in paged and in sectioned', async () => {
    const user = userEvent.setup();
    const sectioned = renderWithProviders(preview('optionalSectioned'));
    const expected = new Map(OPTIONAL_IDS.map((id) => [id, signature(holder(sectioned.container, id))] as const));
    sectioned.unmount();

    const { container } = renderWithProviders(preview('optionalPaged'));
    for (const id of OPTIONAL_IDS) {
      expect(signature(holder(container, id)), id).toBe(expected.get(id));
      await user.click(screen.getByRole('button', { name: 'Continue' }));
    }
    const types = new Set(OPTIONAL_IDS.map((id) => DEMO_QUESTIONS.find((q) => q.id === id)?.type));
    expect(types.size).toBeGreaterThanOrEqual(9); // all but the required-only shapes
    // every type is covered across the optional and required questions
    expect(new Set(DEMO_QUESTIONS.map((q) => q.type))).toEqual(new Set(FIELD_TYPES));
  });
});

describe('dynamic behaviour (Dyn-1, Dyn-2, Dyn-3)', () => {
  it('announces a revealed question, marks it, and updates the step bar', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('pagedSingles'));
    await user.type(screen.getByRole('textbox', { name: /short title/ }), 'Bedside checklist');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    stepIs(2);
    expect(stepCount()).toBe(4);

    await user.click(screen.getByRole('radio', { name: 'Yes' }));
    stepIs(2);
    expect(stepCount()).toBe(5); // Dyn-3: the new page is in the step bar
    const notice = screen.getByText('One more question was added: Which AI tool would it use?'); // Dyn-1
    expect(notice.closest('[role="status"]')).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Continue' }));
    stepIs(3);
    expect(screen.getByText('New question')).toBeInTheDocument();
    expect(screen.getByText('Shown because: you said the idea uses AI.')).toBeInTheDocument();
  });

  it('keeps a hidden answer, says so, and restores it when the trigger flips back', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const uses = holder(container, 'q.usesAI');
    await user.click(within(uses).getByRole('radio', { name: 'Yes' }));
    const detail = within(holder(container, 'q.aiDetail')).getByRole('textbox');
    await user.type(detail, 'Azure OpenAI');

    await user.click(within(uses).getByRole('radio', { name: 'No' }));
    expect(container.querySelector('[data-question-id="q.aiDetail"]')).toBeNull();
    expect(screen.getByText(/Your answer to "Which AI tool would it use\?" is kept but will not be sent\./)).toBeInTheDocument();

    await user.click(within(uses).getByRole('radio', { name: 'Yes' }));
    expect(within(holder(container, 'q.aiDetail')).getByRole('textbox')).toHaveValue('Azure OpenAI');
  });

  it('leaves hidden answers out of check-your-answers', () => {
    renderWithProviders(preview('pagedSingles', { initialPage: 99, initialAnswers: { 'q.title': 'T', 'q.usesAI': false, 'q.aiDetail': 'secret detail' } }));
    expect(screen.getByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    expect(screen.queryByText('secret detail')).toBeNull();
    expect(screen.queryByText('Which AI tool would it use?')).toBeNull();
  });
});

describe('errors (Feedback)', () => {
  it('shows inline errors and a linked, focusable summary on a sectioned form, and passes axe', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const { container } = renderWithProviders(preview('sectioned', { onSubmit }));
    await user.click(screen.getByRole('button', { name: 'Save and continue' }));
    expect(onSubmit).not.toHaveBeenCalled();

    const summary = screen.getByRole('group', { name: 'There is a problem' });
    expect(summary).toHaveFocus();
    const links = within(summary).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(
      expect.arrayContaining(['Answer "What is a short title for your idea?" to continue.', 'Answer "Who is the executive sponsor?" to continue.']),
    );
    expect(within(holder(container, 'q.title')).getByText(/Error:/)).toBeInTheDocument();
    expect(within(holder(container, 'q.title')).getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');

    await user.click(links[0] as HTMLElement);
    expect(within(holder(container, 'q.title')).getByRole('textbox')).toHaveFocus();
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });

  it('shows the page summary on Continue in a paged form and links to the field', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('pagedSingles'));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    const summary = screen.getByRole('group', { name: 'There is a problem' });
    expect(summary).toHaveFocus();
    stepIs(1); // did not advance
    await user.click(within(summary).getByRole('link'));
    expect(within(holder(container, 'q.title')).getByRole('textbox')).toHaveFocus();
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });

  it('shows a server-side error beside the field', () => {
    renderWithProviders(preview('sectioned', { fieldErrors: { 'q.cost': 'The amount must be 0 or more. Enter a larger number.' } }));
    expect(screen.getByText(/The amount must be 0 or more/)).toBeInTheDocument();
  });

  it('shows a shape error after leaving a field, without waiting for Continue', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('sectioned'));
    const hours = screen.getByRole('spinbutton', { name: /hours/ });
    await user.type(hours, '5000');
    await user.tab();
    expect(screen.getByText(/must be 1000 hours or less/)).toBeInTheDocument();
  });
});

describe('yes/no where unanswered is not No (Constraints)', () => {
  it('starts with neither radio chosen and records No as a real answer', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const flag = holder(container, 'q.hasPilot');
    const radios = within(flag).getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(radios.every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    await user.click(within(flag).getByRole('radio', { name: 'No' }));
    expect(within(flag).getByRole('radio', { name: 'No' })).toBeChecked();
    expect(within(flag).getByRole('radio', { name: 'Yes' })).not.toBeChecked();
  });

  it('reports unanswered as "Not answered" on check-your-answers and No as "No"', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('optionalPaged', { initialAnswers: { 'q.hasPilot': false } }));
    for (let i = 0; i < OPTIONAL_IDS.length; i += 1) await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    const pilot = screen.getByText('Has a pilot already run?').closest('div') as HTMLElement;
    expect(within(pilot).getByText('No')).toBeInTheDocument();
    const nick = screen.getByText('Does it have a nickname?').closest('div') as HTMLElement;
    expect(within(nick).getByText('Not answered')).toBeInTheDocument();
  });

  it('keeps the describe text when the answer flips to No and brings it back on Yes', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const phi = holder(container, 'q.phi');
    await user.click(within(phi).getByRole('radio', { name: 'Yes' }));
    await user.type(within(phi).getByRole('textbox'), 'lab results');
    await user.click(within(phi).getByRole('radio', { name: 'No' }));
    expect(within(phi).queryByRole('textbox')).toBeNull();
    await user.click(within(phi).getByRole('radio', { name: 'Yes' }));
    expect(within(phi).getByRole('textbox')).toHaveValue('lab results');
  });
});

describe('beforeContinue (paged)', () => {
  it('holds Continue while it runs, says so, and stays on the page when it answers false', async () => {
    const user = userEvent.setup();
    let finish: (ok: boolean) => void = () => undefined;
    renderWithProviders(
      <AppFormRenderer
        definition={DEMO_DEFINITION}
        viewId="pagedSingles"
        answers={{ 'q.title': 'Checklist' }}
        onChange={() => undefined}
        beforeContinue={() => new Promise<boolean>((r) => (finish = r))}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('button', { name: 'Saving before moving on…' })).toHaveAttribute('aria-disabled', 'true');
    finish(false);
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeInTheDocument();
    stepIs(1);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    finish(true);
    await waitFor(() => stepIs(2));
  });
});

describe('check your answers (paged)', () => {
  it('goes to the check page, shows the patient check line, lets Change return to a question, and sends when complete', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithProviders(
      preview('pagedSingles', {
        onSubmit,
        submitLabel: 'Send to the intake team',
        initialAnswers: { 'q.title': 'Checklist', 'q.usesAI': false, 'q.sponsor': { displayName: 'Maria Gomez', mail: 'm.gomez@example.org', manual: true } },
      }),
    );
    for (let i = 0; i < 3; i += 1) await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Check that nothing above identifies a patient.')).toBeInTheDocument();
    expect(screen.getByText('Maria Gomez · m.gomez@example.org (Not checked against the directory)')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change Does this idea use AI?' }));
    stepIs(2);
    // After a Change, one press goes straight back to the check page (T12).
    await user.click(screen.getByRole('button', { name: 'Back to check your answers' }));
    expect(screen.getByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to the intake team' }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('blocks Send with a stated reason and lists what is missing', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithProviders(preview('pagedSingles', { onSubmit, initialPage: 99, initialAnswers: { 'q.usesAI': false } }));
    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Send is unavailable until 2 questions are answered correctly.')).toBeInTheDocument();
    await user.click(send);
    expect(onSubmit).not.toHaveBeenCalled();
    const summary = screen.getByRole('group', { name: 'There is a problem' });
    await user.click(within(summary).getByRole('link', { name: /short title/ }));
    stepIs(1);
    expect(screen.getByRole('textbox', { name: /short title/ })).toHaveFocus();
  });
});

describe('conflict dialog (Learned helplessness)', () => {
  it('offers Keep theirs and Keep mine and shows both answers', async () => {
    const user = userEvent.setup();
    const onResolveConflict = vi.fn();
    renderWithProviders(
      <AppFormRenderer
        definition={DEMO_DEFINITION}
        viewId="sectioned"
        answers={{ 'q.title': 'My title' }}
        conflicts={{ 'q.title': { theirs: 'Their title', mine: 'My title' } }}
        onChange={() => {}}
        onResolveConflict={onResolveConflict}
      />,
    );
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Their title')).toBeInTheDocument();
    expect(within(dialog).getByText('My title')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Keep theirs' }));
    expect(onResolveConflict).toHaveBeenCalledWith('q.title', 'theirs');
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    expect(onResolveConflict).toHaveBeenLastCalledWith('q.title', 'mine');
  });
});

describe('person field (ADR-9, D-33)', () => {
  it('chooses a person from the directory and shows a removable chip', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const sponsor = holder(container, 'q.sponsor');
    await user.type(within(sponsor).getByRole('combobox'), 'mar');
    expect(await within(sponsor).findByText('Maria Gomez')).toBeInTheDocument();
    expect(within(sponsor).getByText('Sample directory (mock)')).toBeInTheDocument();
    await waitFor(() => expect(within(sponsor).getByText(/people found/)).toBeInTheDocument());
    await user.click(within(sponsor).getByText('Maria Gomez'));
    expect(within(sponsor).getByText('Maria Gomez · m.gomez@example.org')).toBeInTheDocument();
    await user.click(within(sponsor).getByRole('button', { name: 'Remove Maria Gomez' }));
    expect(within(sponsor).getByRole('combobox')).toBeInTheDocument();
  });

  it('supports the keyboard: Down Arrow then Enter', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const sponsor = holder(container, 'q.sponsor');
    await user.type(within(sponsor).getByRole('combobox'), 'rachel');
    await within(sponsor).findByText('Rachel Kim');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(within(sponsor).getByText('Rachel Kim · r.kim@example.org')).toBeInTheDocument();
  });

  it('allows typing and marks it "Not checked against the directory" when the directory is down', async () => {
    const user = userEvent.setup();
    mockDirectory.setDown(true);
    const { container } = renderWithProviders(preview('sectioned', { initialAnswers: {} }));
    const sponsor = holder(container, 'q.sponsor');
    await user.type(within(sponsor).getByRole('combobox'), 'zed');
    expect(await within(sponsor).findByText('The directory search is not working right now.', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(within(sponsor).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await user.type(within(sponsor).getByRole('textbox', { name: 'Name' }), 'Zed Zimmer');
    await user.type(within(sponsor).getByRole('textbox', { name: 'Work email' }), 'zed@example.org');
    expect(within(sponsor).getByText('Not checked against the directory.')).toBeInTheDocument();
  });

  it('offers the typed fallback when there is no match', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    const sponsor = holder(container, 'q.sponsor');
    await user.type(within(sponsor).getByRole('combobox'), 'qqqq');
    await within(sponsor).findByText(/No one found for "qqqq"/);
    await user.click(within(sponsor).getByRole('button', { name: 'Enter a name and email yourself' }));
    await user.type(within(sponsor).getByRole('textbox', { name: 'Name' }), 'Quinn Quill');
    expect(within(sponsor).getByText('Not checked against the directory.')).toBeInTheDocument();
  });
});

describe('patient-details warning (O-5)', () => {
  const freeText = DEMO_QUESTIONS.filter((q) => (FREE_TEXT_FIELD_TYPES as readonly string[]).includes(q.type));

  it('covers every free-text field type in the fixture', () => {
    expect(new Set(freeText.map((q) => q.type))).toEqual(new Set(FREE_TEXT_FIELD_TYPES));
  });

  it('paged: says it once on the page and the one visible free-text box points at it', async () => {
    renderWithProviders(preview('pagedSingles'));
    const box = screen.getByRole('textbox', { name: /short title/ });
    // Said once on the page; the box points at it.
    const statement = screen.getByText('Do not enter patient details.');
    expect(screen.getAllByText('Do not enter patient details.')).toHaveLength(1);
    expect(box.getAttribute('aria-describedby') ?? '').toContain(statement.closest('[id]')?.id ?? 'none');
  });

  it('sectioned: shows the statement once, and every free-text box still points at it', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned', { phiWarning: true }));
    await user.click(within(holder(container, 'q.phi')).getByRole('radio', { name: 'Yes' }));
    await user.click(within(holder(container, 'q.usesAI')).getByRole('radio', { name: 'Yes' }));
    const onScreen = freeText.filter((f) => container.querySelector(`[data-question-id="${f.id}"]`));
    expect(new Set(onScreen.map((f) => f.type))).toEqual(new Set(FREE_TEXT_FIELD_TYPES));
    // the visible sentence appears once; the per-box caption is not repeated
    expect(screen.getAllByText('Do not enter patient details.')).toHaveLength(1);
    const statementId = screen.getByText('Do not enter patient details.').closest('[id]')?.id ?? '';
    expect(statementId).toBeTruthy();
    for (const q of onScreen) {
      const el = holder(container, q.id);
      const box = within(el).getAllByRole('textbox').at(-1) as HTMLElement;
      expect(box.getAttribute('aria-describedby') ?? '', q.id).toContain(statementId);
    }
  });

  it('shows no caption when the flag is off', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned', { phiWarning: false }));
    await user.click(within(holder(container, 'q.phi')).getByRole('radio', { name: 'Yes' }));
    expect(screen.queryByText('Do not enter patient details.')).toBeNull();
    expect(screen.queryByText(/Describe the idea without names/)).toBeNull();
  });

  it('shows the once-per-form statement at the top of a sectioned round', () => {
    renderWithProviders(preview('sectioned'));
    expect(screen.getByText(/Describe the idea without names, record numbers/)).toBeInTheDocument();
  });
});

describe('documentation (help on every question)', () => {
  it('offers "Why we ask, and an example" for every question', () => {
    const { container } = renderWithProviders(preview('sectioned', { initialAnswers: { 'q.usesAI': true } }));
    const holders = container.querySelectorAll('[data-question-id]');
    expect(holders.length).toBeGreaterThanOrEqual(14);
    for (const h of Array.from(holders)) expect(within(h as HTMLElement).getByText('Why we ask, and an example')).toBeInTheDocument();
  });
});

describe('required and optional are text (Affordances)', () => {
  it('says (required) or (optional) for each question', () => {
    const { container } = renderWithProviders(preview('sectioned'));
    expect(within(holder(container, 'q.title')).getByText('(required)')).toBeInTheDocument();
    expect(within(holder(container, 'q.nick')).getByText('(optional)')).toBeInTheDocument();
  });
});

describe('shared field states', () => {
  it('shows a carried-forward value to confirm, and counts it only after confirming', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('sectioned'));
    await user.click(within(holder(container, 'q.usesAI')).getByRole('radio', { name: 'Yes' }));
    const phi = holder(container, 'q.phi');
    expect(within(phi).getByText('Carried forward, to confirm')).toBeInTheDocument();
    expect(within(phi).getByText('From your earlier answer: Yes')).toBeInTheDocument();
    expect(within(phi).getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    await user.click(within(phi).getByRole('button', { name: 'Confirm this answer' }));
    expect(within(phi).getByRole('radio', { name: 'Yes' })).toBeChecked();
    expect(within(phi).queryByText('Carried forward, to confirm')).toBeNull();
    expect(within(phi).getByText(/Carried forward from your earlier answer/)).toBeInTheDocument();
  });

  it('shows an AI suggestion as text that is not saved, and never fills the field', () => {
    const { container } = renderWithProviders(preview('sectioned', { extraMeta: { 'q.story': { suggestion: { text: 'Nurses re-enter the same steps.' } } } }));
    const story = holder(container, 'q.story');
    expect(within(story).getByText('Suggested by AI, not saved')).toBeInTheDocument();
    expect(within(story).getByRole('textbox')).toHaveValue('');
  });

  it('shows a read-only answer as focusable text with the reason, not a disabled box', () => {
    const { container } = renderWithProviders(
      preview('sectioned', { initialAnswers: { 'q.title': 'Locked title' }, extraMeta: { 'q.title': { readOnly: { reason: 'The submitter wrote this.' } } } }),
    );
    const title = holder(container, 'q.title');
    expect(within(title).getByText('Locked title')).toHaveAttribute('tabindex', '0');
    expect(within(title).getByText('Read-only. The submitter wrote this.')).toBeInTheDocument();
    expect(within(title).queryByRole('textbox')).toBeNull();
  });

  it('marks an answer edited from an AI suggestion', () => {
    const { container } = renderWithProviders(preview('sectioned', { initialAnswers: { 'q.story': 'Edited text' }, extraMeta: { 'q.story': { origin: 'aiEdited' } } }));
    expect(within(holder(container, 'q.story')).getByText('Suggested by AI, edited by you')).toBeInTheDocument();
  });

  it('puts earlier answers from context views in a read-only list', () => {
    renderWithProviders(preview('sectioned', { initialAnswers: { 'q.context': 'On the ward' } }));
    expect(screen.getByText(/Earlier answers \(1\)/)).toBeInTheDocument();
  });
});

describe('sectioned outline (Discoverability, Perceptibility)', () => {
  it('lists every section with its progress in words', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('sectioned'));
    const nav = screen.getByRole('navigation', { name: 'Qualify the idea: sections' });
    expect(within(nav).getByText('About the idea')).toBeInTheDocument();
    expect(within(nav).getByText('People, money and timing')).toBeInTheDocument();
    expect(within(nav).getAllByText(/required to answer/).length).toBeGreaterThan(0);
    await user.type(screen.getByRole('textbox', { name: /short title/ }), 'T');
    expect(within(nav).getAllByText(/answered/).length).toBeGreaterThan(0);
  });

  it('shows a status word on each item, with the count as secondary text under it', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('sectioned'));
    const nav = screen.getByRole('navigation', { name: 'Qualify the idea: sections' });
    const items = within(nav).getAllByRole('button');
    expect(items.length).toBeGreaterThanOrEqual(2);
    for (const b of items) expect(within(b).getByText(/^(Not started|In progress|Complete)/)).toBeInTheDocument();
    const first = items[0] as HTMLElement;
    const spans = Array.from(first.querySelectorAll('span')).map((e) => e.textContent ?? '');
    const word = spans.findIndex((t) => /Not started|In progress|Complete/.test(t));
    const count = spans.findIndex((t) => /\d+ of \d+ answered/.test(t));
    expect(word).toBeGreaterThan(0);
    expect(count).toBeGreaterThan(word); // the count sits under the status word
    expect(within(nav).getAllByText(/Not started/).length).toBeGreaterThan(0);
    await user.type(screen.getByRole('textbox', { name: /short title/ }), 'T');
    expect(within(nav).getAllByText(/In progress/).length).toBeGreaterThan(0);
  });

  it('marks the current section with aria-current and the words "You are here", and updates when one is chosen', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('sectioned'));
    const nav = screen.getByRole('navigation', { name: 'Qualify the idea: sections' });
    const items = within(nav).getAllByRole('button');
    expect(items[0]).toHaveAttribute('aria-current', 'location');
    expect(within(items[0] as HTMLElement).getByText(/You are here/)).toBeInTheDocument();
    expect(items.filter((b) => b.hasAttribute('aria-current'))).toHaveLength(1);
    await user.click(items[1] as HTMLElement);
    expect(items[1]).toHaveAttribute('aria-current', 'location');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(within(items[1] as HTMLElement).getByText(/You are here/)).toBeInTheDocument();
  });
});

describe('paged layout: one question gets the weight of the page (Simplicity, Perceptibility)', () => {
  it('puts a numbered step bar over the page, one step per page and Check last, with the first step current', () => {
    renderWithProviders(preview('pagedSingles'));
    const bar = screen.getByRole('navigation', { name: /: steps$/ });
    const items = within(bar).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(within(items.at(-1) as HTMLElement).getByText('Check')).toBeInTheDocument();
    stepIs(1);
    // There is one count and it is the bar: no second progress bar above it.
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('sizes the title box to the answer: the full column, not Fluent\'s 180px default', () => {
    renderWithProviders(preview('pagedSingles'));
    const input = screen.getByRole('textbox', { name: /short title/ });
    const style = getComputedStyle(input.parentElement as HTMLElement);
    expect(style.width).toBe('100%');
  });

  it('keeps Continue (the one primary action), Back and Save and finish later in the same order and place', async () => {
    const user = userEvent.setup();
    renderWithProviders(preview('optionalPaged', { onSaveForLater: () => {} }));
    const order = () => screen.getAllByRole('button').map((b) => b.textContent).filter((t) => t && /Back|Continue|Save and finish later/.test(t));
    expect(order()).toEqual(['Continue', 'Save and finish later']);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(order()).toEqual(['Continue', 'Back', 'Save and finish later']);
  });
});

describe('help text that the source does not have (Documentation, Consistency)', () => {
  it('shows no "Why we ask" and leaves no empty box when a question has no help', () => {
    const noHelp = { ...DEMO_DEFINITION, questions: DEMO_DEFINITION.questions.map((q) => {
        if (q.id !== 'q.nick') return q;
        const rest: Record<string, unknown> = { ...q };
        delete rest['help'];
        return rest as unknown as typeof q;
      }) };
    const { container } = renderWithProviders(<FormPreview definition={noHelp} viewId="sectioned" />);
    const nick = holder(container, 'q.nick');
    expect(within(nick).queryByText('Why we ask, and an example')).toBeNull();
    expect(nick.querySelector('details')).toBeNull();
    const other = holder(container, 'q.hours');
    expect(within(other).getByText('Why we ask, and an example')).toBeInTheDocument();
    // same vertical rhythm: the frame's direct children are the same kinds, minus the help
    expect(nick.children.length).toBe(other.children.length - 1);
  });
});

describe('answers never reach browser storage (D-38)', () => {
  it('writes no answer text to localStorage, sessionStorage or IndexedDB', async () => {
    const user = userEvent.setup();
    const idbOpen = vi.fn();
    vi.stubGlobal('indexedDB', { open: idbOpen, deleteDatabase: vi.fn(), databases: vi.fn() });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { container } = renderWithProviders(preview('sectioned'));
    const SECRET = 'SECRET-ANSWER-7741';
    await user.type(screen.getByRole('textbox', { name: /short title/ }), SECRET);
    await user.type(within(holder(container, 'q.story')).getByRole('textbox'), `${SECRET} story`);
    await user.click(within(holder(container, 'q.usesAI')).getByRole('radio', { name: 'Yes' }));
    await user.type(within(holder(container, 'q.aiDetail')).getByRole('textbox'), SECRET);
    await user.type(within(holder(container, 'q.sponsor')).getByRole('combobox'), 'mar');
    await within(holder(container, 'q.sponsor')).findByText('Maria Gomez');
    await user.click(within(holder(container, 'q.sponsor')).getByText('Maria Gomez'));
    await user.tab();

    expect(setItem).not.toHaveBeenCalled();
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(SECRET);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(idbOpen).not.toHaveBeenCalled();
  });
});

describe('the renderer is controlled', () => {
  it('reports changes through callbacks and shows only what it is given', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn<(id: string, v: AnswerValue | undefined) => void>();
    renderWithProviders(<AppFormRenderer definition={DEMO_DEFINITION} viewId="sectioned" answers={{ 'q.title': 'Given' }} onChange={onChange} />);
    const title = screen.getByRole('textbox', { name: /short title/ });
    expect(title).toHaveValue('Given');
    await user.type(title, '!');
    expect(onChange).toHaveBeenLastCalledWith('q.title', 'Given!');
    expect(title).toHaveValue('Given'); // not stored by the renderer
  });

  it('says plainly when the view does not exist', () => {
    renderWithProviders(<AppFormRenderer definition={DEMO_DEFINITION} viewId="nope" answers={{}} onChange={() => {}} />);
    expect(screen.getByRole('alert')).toHaveTextContent('not available');
  });
});

describe('axe on both layouts (Equity)', () => {
  it('passes for the sectioned form with every field type', async () => {
    const { container } = renderWithProviders(preview('sectioned', { initialAnswers: { 'q.usesAI': true } }));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
  it('passes for the paged form and its check page', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(preview('optionalPaged'));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    for (let i = 0; i < OPTIONAL_IDS.length; i += 1) await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
});
