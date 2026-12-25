import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Definition, View } from '@intake/shared/definitions/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { mediaQuery } from '../../theme/density.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DEMO_DEFINITION } from '../renderer/demo.fixture.ts';
import { FormPreview } from '../renderer/FormPreview.tsx';
import { AppPartsList, type FormPart } from './AppPartsList.tsx';

const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };

const PARTS: FormPart[] = [
  { id: 'a', label: 'The work', state: 'done' },
  { id: 'b', label: 'Hosting', state: 'attention' },
  { id: 'c', label: 'Data', state: 'current' },
  { id: 'd', label: 'People', state: 'todo' },
  { id: 'check', label: 'Check and send', state: 'todo', uncounted: true },
];

/** A window that answers yes to these queries (matchMedia does not exist in jsdom). */
const screenThat = (...queries: string[]) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: queries.includes(query), media: query, addEventListener: () => {}, removeEventListener: () => {} }));

// No movement: a fold that is open or shut is so at once.
beforeEach(() => screenThat('(prefers-reduced-motion: reduce)'));
afterEach(() => vi.unstubAllGlobals());

const nav = () => screen.getByRole('navigation', { name: 'Parts of your request' });

describe('AppPartsList', () => {
  it('is one list of parts, in order, each a button that says its state in words', () => {
    renderWithProviders(<AppPartsList parts={PARTS} onSelect={() => {}} />);
    const items = within(within(nav()).getByRole('list')).getAllByRole('listitem');
    expect(items.map((i) => within(i).getByRole('button').textContent)).toEqual([
      'The work, answered',
      'Hosting, Needs an answer',
      'Data',
      'People, not answered yet',
      'Check and send, not done yet',
    ]);
    expect(within(nav()).getByText('Needs an answer')).toBeVisible();
  });

  it('marks only the current part, with aria-current', () => {
    renderWithProviders(<AppPartsList parts={PARTS} onSelect={() => {}} />);
    expect(within(nav()).getAllByRole('button', { current: 'step' })).toEqual([within(nav()).getByRole('button', { name: 'Data' })]);
  });

  it('counts the parts without the check page, and says where the person is', () => {
    const first = renderWithProviders(<AppPartsList parts={PARTS} onSelect={() => {}} />);
    expect(within(nav()).getByRole('status')).toHaveTextContent(/^Part 3 of 4: Data$/);
    first.unmount();
    renderWithProviders(<AppPartsList parts={PARTS.map((p) => ({ ...p, state: p.id === 'check' ? 'current' : 'done' }))} onSelect={() => {}} />);
    expect(within(nav()).getByRole('status')).toHaveTextContent(/^Check and send$/);
  });

  it('gives the chosen part by its place in the list, by pointer and by keyboard, whatever its state', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<AppPartsList parts={PARTS} onSelect={onSelect} />);
    await user.click(within(nav()).getByRole('button', { name: /^People/ }));
    within(nav())
      .getByRole('button', { name: /^The work/ })
      .focus();
    await user.keyboard('{Enter}');
    expect(onSelect.mock.calls).toEqual([[3], [0]]);
  });

  it('is a menu below 720 px, with the same parts and states', async () => {
    screenThat(mediaQuery.narrow, '(prefers-reduced-motion: reduce)');
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { container } = renderWithProviders(<AppPartsList parts={PARTS} onSelect={onSelect} />);
    expect(screen.queryByRole('list')).toBeNull();
    const button = within(nav()).getByRole('button');
    expect(button).toHaveTextContent('Part 3 of 4 · Data');
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
    await user.click(button);
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual([
      'The work (answered)',
      'Hosting (needs an answer)',
      'Data (you are here)',
      'People (not answered yet)',
      'Check and send (not done yet)',
    ]);
    await user.click(items[3]!);
    expect(onSelect).toHaveBeenCalledWith(3);
  });

  it('has no accessibility failure', async () => {
    const { container } = renderWithProviders(<AppPartsList parts={PARTS} onSelect={() => {}} />);
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
});

const VIEW: View = {
  id: 'labelled',
  title: 'Your request',
  questionIds: ['q.title', 'q.story', 'q.nick'],
  layout: { kind: 'paged', chunkBy: 'pageGroup', outline: 'stepLabel', aiEntry: 'none', pageLabels: { one: 'The work', two: 'Names' } },
};
const GROUPS: Record<string, string> = { 'q.title': 'one', 'q.story': 'one', 'q.nick': 'two' };
const DEFINITION = {
  ...DEMO_DEFINITION,
  questions: DEMO_DEFINITION.questions.map((q) => (GROUPS[q.id] ? { ...q, pageGroup: GROUPS[q.id] } : q)),
  views: [...DEMO_DEFINITION.views, VIEW],
} as Definition;

describe('PagedLayout: a form with page labels', () => {
  it('shows the list of parts and no step bar', async () => {
    const { container } = renderWithProviders(<FormPreview definition={DEFINITION} viewId="labelled" />);
    expect(
      within(nav())
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['The work', 'Names, not answered yet', 'Check and send, not done yet']);
    expect(screen.queryByRole('navigation', { name: /: steps$/ })).toBeNull();
    expect(screen.getByRole('group', { name: 'Part 1 of 2: The work' })).toBeInTheDocument();
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });

  it('lets any part be opened at once; a part left with a gap then says so, and an answered one is done', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FormPreview definition={DEFINITION} viewId="labelled" />);
    await user.click(within(nav()).getByRole('button', { name: /^Names/ }));
    expect(screen.getByRole('group', { name: 'Part 2 of 2: Names' })).toHaveFocus();
    expect(within(nav()).getByRole('button', { name: /^The work/ })).toHaveTextContent('Needs an answer');
    await user.click(within(nav()).getByRole('button', { name: /^The work/ }));
    await user.type(screen.getByRole('textbox', { name: /short title/ }), 'Bedside checklist');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(within(nav()).getByRole('button', { name: /^The work ?, answered$/ })).toBeInTheDocument();
  });

  it('puts "Why we ask" behind an icon named after its question; the text opens in place', async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<FormPreview definition={DEFINITION} viewId="labelled" />);
    const story = container.querySelector<HTMLElement>('[data-question-id="q.story"]')!;
    const label = DEFINITION.questions.find((q) => q.id === 'q.story')!.label;
    const why = within(story).getByRole('button', { name: `Why we ask: ${label}` });
    expect(why).toHaveAttribute('aria-expanded', 'false');
    await user.click(why);
    expect(why).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(document.getElementById(why.getAttribute('aria-controls')!)).toBeVisible());
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });

  it('a form without page labels keeps the step bar and its written "Why we ask, and an example"', () => {
    renderWithProviders(<FormPreview definition={DEFINITION} viewId="paged" />);
    expect(screen.getByRole('navigation', { name: 'Your idea: steps' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Parts of your request' })).toBeNull();
    expect(screen.getAllByText('Why we ask, and an example').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /^Why we ask: / })).toBeNull();
  });
});
