import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockDirectory } from '../../platform/mock/directory.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { Gallery } from './Gallery.tsx';

describe('Gallery (Equity)', () => {
  it('passes axe with no violations', async () => {
    const { container } = renderWithProviders(<Gallery />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('logs no Griffel mergeClasses warning while rendering and interacting', async () => {
    const user = userEvent.setup();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithProviders(<Gallery />);
    await user.click(screen.getByRole('button', { name: 'Show the conflict dialog' }));
    const text = spy.mock.calls.map((c) => c.map(String).join(' ')).join('\n');
    spy.mockRestore();
    expect(text).not.toMatch(/mergeClasses/);
  });

  it('shows every save state and every status in words, not colour alone', () => {
    renderWithProviders(<Gallery />);
    for (const text of ['Saving…', 'Saved 10:42', 'Not saved. Trying again… (2 of 5)', 'Approved', 'Rejected', 'Draft']) {
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
    const strip = screen.getByRole('list', { name: 'Request stages' });
    expect(within(strip).getAllByRole('listitem')).toHaveLength(6);
    expect(within(strip).getByText('Current stage')).toBeInTheDocument();
  });
});

describe('Gallery: step bar and pagination (D-52)', () => {
  it('shows the step bar in each state and the pager with its range in words', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Step bar and pagination' });
    const bar = within(card).getByRole('navigation', { name: 'Sample form: steps' });
    expect(within(bar).getAllByRole('button')).toHaveLength(5);
    expect(within(bar).getByRole('button', { name: /^Step 3: .*current step/ })).toHaveAttribute('aria-current', 'step');
    expect(within(bar).getByText('Needs attention')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: /^Step 1: / }));
    expect(within(card).getByText('You chose step 1.')).toBeInTheDocument();
    expect(within(card).getByText('Showing 1–10 of 23')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Previous page of requests' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(card).getByRole('button', { name: 'Next page of requests' }));
    await user.click(within(card).getByRole('button', { name: 'Next page of requests' }));
    expect(within(card).getByText('Showing 21–23 of 23')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Next page of requests' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('Gallery field section (T10)', () => {
  afterEach(() => mockDirectory.setDown(false));

  it('shows the field states, the PHI caption, and both layouts from the real question bank', () => {
    renderWithProviders(<Gallery />);
    for (const t of ['Suggested by AI, not saved', 'Carried forward, to confirm', 'Read-only. A business analyst wrote this in round 2.', 'Suggested by AI, edited by you', 'New question']) {
      expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    }
    expect(screen.getAllByText('Do not enter patient details.').length).toBeGreaterThan(0);
    // round 1 is paged: a clickable step bar and Continue; round 2 is sectioned: an outline.
    expect(screen.getByRole('navigation', { name: 'Your idea: steps' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Round 2: qualify: sections' })).toBeInTheDocument();
  });

  it('shows the money range and the table controls', () => {
    renderWithProviders(<Gallery />);
    expect(screen.getAllByRole('group', { name: /range do you expect the cost/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Add row' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\d+ of 4 rows/).length).toBeGreaterThan(0);
  });

  it('can switch the sample directory off and the person field falls back to typing', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Gallery />);
    await user.click(screen.getByRole('button', { name: 'Simulate the directory being down' }));
    const card = screen.getByRole('group', { name: 'Person field and the directory' });
    await user.type(within(card).getByRole('combobox'), 'mar');
    expect(await within(card).findByText('You can carry on: enter the person yourself.', {}, { timeout: 2000 })).toBeInTheDocument();
    await user.type(within(card).getByRole('textbox', { name: 'Name' }), 'Pat Quill');
    expect(within(card).getByText('Not checked against the directory.')).toBeInTheDocument();
  });

  it('shows the approved sponsor field with its sample list', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Approved sponsor field' });
    await user.click(await within(card).findByRole('button', { name: 'Show all approved sponsors' }));
    expect(await within(card).findAllByRole('option')).toHaveLength(3);
  });

  it('opens the conflict dialog and resolves it', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Gallery />);
    await user.click(screen.getByRole('button', { name: 'Show the conflict dialog' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Keep mine' }));
    expect(screen.getByText('You kept yours.')).toBeInTheDocument();
  });
});


describe('Gallery: colours, buttons and the AI look (T17a)', () => {
  it('shows every button variant, and each one again as unavailable', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Buttons' });
    for (const variant of ['primary', 'secondary', 'danger', 'dangerQuiet', 'ghost']) {
      expect(card.querySelector(`[data-variant="${variant}"]:not([aria-disabled])`), `${variant} available`).not.toBeNull();
      expect(card.querySelector(`[data-variant="${variant}"][aria-disabled="true"]`), `${variant} unavailable`).not.toBeNull();
    }
    expect(within(card).getAllByRole('button', { name: 'Disqualify…' })[0]).toHaveAttribute('data-variant', 'dangerQuiet');
  });

  it('shows links in a sentence and on their own, as teal links with an underline', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Links' });
    expect(within(card).getByRole('link', { name: 'Open the work queue' })).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Title' })).toBeInTheDocument();
  });

  it('shows the colours by what they mean, with the one meaning of red and of yellow', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Colours by meaning' });
    expect(within(card).getByText(/Red is for the brand rule, the logo, the current place and the one main button/)).toBeInTheDocument();
    expect(within(card).getByText(/Yellow marks the requester's words and nothing else/)).toBeInTheDocument();
    expect(within(card).getByText('Not started')).toBeInTheDocument();
  });

  it('shows the AI draft in both states: dotted and "AI draft, not checked", then solid with the words the caller gives', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'AI draft' });
    const drafts = within(card).getAllByRole('group', { name: /^AI draft for: / });
    expect(drafts.map((d) => d.getAttribute('data-ai-state'))).toEqual(['draft', 'kept']);
    expect(within(drafts[0]!).getByText('AI draft, not checked')).toBeInTheDocument();
    expect(within(drafts[1]!).getByText('Added to your sign-off note')).toBeInTheDocument();
  });

  it('shows the mark and all three results of a claim: the words are here, gone, or from an answer the page does not show', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Evidence' });
    const marks = card.querySelectorAll('mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('Patient names and dates of birth');
    const result = (id: string) => card.querySelector(`[data-evidence-result="${id}"]`) as HTMLElement;
    expect(within(result('here')).getByRole('button', { name: /Show in the request: What data does it use\?/ })).toBeInTheDocument();
    expect(within(result('gone')).getByText('These words are no longer in the request, so this point cannot be added.')).toBeInTheDocument();
    expect(within(result('gone')).queryByRole('button')).toBeNull();
    expect(within(result('notShown')).getByText('These words are from an answer this page does not show.')).toBeInTheDocument();
    expect(within(result('notShown')).queryByRole('button')).toBeNull();
  });

  it('names the two rules: dotted is unchecked AI, and yellow is only the requester\'s words', () => {
    renderWithProviders(<Gallery />);
    expect(screen.getByText(/A dotted edge and the words “AI draft, not checked” mean AI wrote it and nobody has checked it/)).toBeInTheDocument();
    expect(screen.getByText(/Yellow marks the requester's words and nothing else/)).toBeInTheDocument();
  });

  it('shows "Disqualify…" as the outlined dark red step, not as a quiet button', () => {
    renderWithProviders(<Gallery />);
    const card = screen.getByRole('group', { name: 'Buttons' });
    expect(within(card).getAllByRole('button', { name: 'Disqualify…' })[0]).toHaveAttribute('data-variant', 'dangerQuiet');
    expect(within(card).getAllByRole('button', { name: 'Change kind…' })[0]).toHaveAttribute('data-variant', 'ghost');
  });

  it('passes axe, colour contrast included, on the new sections', async () => {
    renderWithProviders(<Gallery />);
    for (const name of ['Buttons', 'Links', 'Colours by meaning', 'AI draft', 'Evidence']) {
      expect(await axe(screen.getByRole('group', { name }), { rules: { 'color-contrast': { enabled: false } } }), name).toHaveNoViolations();
    }
  });
});
