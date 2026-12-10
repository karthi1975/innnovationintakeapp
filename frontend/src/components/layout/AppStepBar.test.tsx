import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppStepBar, type StepBarStep } from './AppStepBar.tsx';

const steps: StepBarStep[] = [
  { id: 's1', name: 'Idea title', state: 'done' },
  { id: 's2', name: 'Problem', fullName: 'What problem does this solve for patients or staff?', state: 'attention' },
  { id: 's3', name: 'Sponsor', state: 'current' },
  { id: 's4', name: 'AI and patient data', state: 'todo' },
  { id: 'check', name: 'Check', state: 'todo' },
];

afterEach(() => vi.unstubAllGlobals());

describe('AppStepBar: numbered, clickable steps (D-52)', () => {
  it('is one list of numbered items, one per step, with a short name', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps in your request" onSelect={() => {}} />);
    const list = within(screen.getByRole('navigation', { name: 'Steps in your request' })).getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    // A done step shows a check mark and a not-done one its number; the number is in every step's name.
    expect(within(items[2]!).getByText('3', { selector: 'span[aria-hidden]' })).toBeInTheDocument();
    expect(within(items[0]!).getByRole('button', { name: /^Step 1: Idea title/ })).toBeInTheDocument();
    expect(within(items[4]!).getByText('Check')).toBeInTheDocument();
  });

  it('marks exactly the current step with aria-current="step"', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    const current = screen.getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'step');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent('Sponsor');
  });

  it('says each state in words, not by colour or icon alone', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /Idea title.*done/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI and patient data.*not started/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sponsor.*current step/ })).toBeInTheDocument();
    // Needs attention is written on the screen, not only read aloud.
    expect(screen.getByText('Needs attention')).toBeVisible();
    expect(screen.getAllByText('Needs attention')).toHaveLength(1);
  });

  it('keeps the whole name of a cut step in its tooltip and name', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /Problem/ })).toHaveAttribute('title', 'What problem does this solve for patients or staff?');
  });

  it('any step can be chosen by pointer or keyboard, whatever its state', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: /AI and patient data/ }));
    expect(onSelect).toHaveBeenLastCalledWith(3);
    screen.getByRole('button', { name: /Idea title/ }).focus();
    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenLastCalledWith(0);
    await user.tab();
    await user.keyboard(' ');
    expect(onSelect).toHaveBeenLastCalledWith(1);
  });

  it('announces the current step politely', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('Step 3 of 5: Sponsor');
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppStepBar: narrow screens collapse to "Step 3 of 8 · name" with a menu of steps', () => {
  const narrow = () =>
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));

  it('shows one button with the position and the name, and no row of steps', () => {
    narrow();
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} />);
    expect(screen.getByRole('button', { name: /Step 3 of 5/ })).toHaveTextContent('Step 3 of 5 · Sponsor');
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('opens a menu of every step, says each state, and chooses one', async () => {
    narrow();
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={onSelect} />);
    await user.click(screen.getByRole('button', { name: /Step 3 of 5/ }));
    const items = await screen.findAllByRole('menuitem');
    expect(items).toHaveLength(5);
    expect(items[1]).toHaveTextContent('2. What problem does this solve for patients or staff? (needs attention)');
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    await user.click(items[1]!);
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});
