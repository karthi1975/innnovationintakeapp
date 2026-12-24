import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import type { MeasureLabels } from '../../hooks/useLabelsFit.ts';
import { rulesFor } from '../../test/cssOf.ts';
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

  it('draws the line between two circles from edge to edge: it ends at the circle, not behind it', () => {
    renderWithProviders(<AppStepBar steps={steps} label="Steps in your request" onSelect={() => {}} />);
    const item = within(within(screen.getByRole('navigation', { name: 'Steps in your request' })).getByRole('list')).getAllByRole('listitem')[1]!;
    const before = rulesFor(item).filter((r) => /::before/.test(r.selector));
    expect(before.some((r) => /content/.test(r.css))).toBe(true);
    // The old line was the whole width of the item and ended at the middle of the circle, so it ran under it.
    expect(before.some((r) => /width:\s*calc\(100% - /.test(r.css))).toBe(true);
    expect(before.some((r) => /right:\s*calc\(50% \+ /.test(r.css))).toBe(true);
    expect(before.some((r) => /(^|;\s*)width:\s*100%/.test(r.css))).toBe(false);
  });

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

describe('AppStepBar: labels are never cut (fit whole, or compact)', () => {
  const full = (name: string, state: StepBarStep['state'] = 'todo', id = name): StepBarStep => ({ id, name, state });
  const many: StepBarStep[] = [
    full('Title', 'done'),
    full('Description', 'done'),
    full('Does the data include patient information?', 'done', 'a'),
    full('Does the solution have a contract?', 'attention', 'b'),
    full('Who maintains it after launch?', 'current'),
    full('Sponsor'),
    full('Check'),
  ];
  const tooTight: MeasureLabels = (_el, labels) => ({ metrics: labels.map((l) => ({ width: l.length * 7, longestWord: 60 })), available: 300, slotExtra: 0 });
  const roomy: MeasureLabels = (_el, labels) => ({ metrics: labels.map((l) => ({ width: l.length * 7, longestWord: 60 })), available: 4000, slotExtra: 0 });

  it('keeps the row as it is when every label fits whole', () => {
    renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={() => {}} measureLabels={roomy} />);
    expect(screen.getByText('Does the data include patient information?')).toBeVisible();
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Step 5 of 7: Who maintains it after launch?');
    expect(document.querySelector('[data-compact]')).toBeNull();
  });

  it('never clamps or ellipsises a label (no line clamp, no text-overflow)', () => {
    renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={() => {}} measureLabels={roomy} />);
    const name = screen.getByText('Sponsor');
    const css = rulesFor(name).map((r) => r.css).join(';');
    expect(css).not.toMatch(/-webkit-line-clamp/);
    expect(css).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere/);
  });

  it('goes compact when the labels do not fit: markers only, each with its whole label as name and title', () => {
    renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(7);
    const b = within(items[2]!).getByRole('button', { name: /^Step 3:\s*Does the data include patient information\?\s*,\s*done$/ });
    expect(b).toHaveAttribute('title', 'Does the data include patient information?');
    // The label is not drawn in the row (only the number or icon is).
    expect(rulesFor(within(items[2]!).getByText('Does the data include patient information?')).some((r) => /clip-path/.test(r.css))).toBe(true);
  });

  it('writes the current step in full under the row, once, and it is the one live status', () => {
    renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    const line = screen.getByText('Step 5 of 7: Who maintains it after launch?');
    expect(line).toBeVisible();
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status')).toBe(line);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  });

  it('prefers the full name for the line when there is one', () => {
    const steps = [full('Title', 'current'), { id: 'x', name: 'Problem', fullName: 'What problem does this solve for patients or staff?', state: 'todo' as const }];
    renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    expect(screen.getByRole('status')).toHaveTextContent('Step 1 of 2: Title');
  });

  it('shows needs attention by the marker and its name, and says so in the line when the current step needs it', () => {
    const steps = [full('Title', 'done'), full('Department of the sponsor', 'attention')];
    const { rerender } = renderWithProviders(<AppStepBar steps={steps} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    expect(screen.getByRole('button', { name: /Step 2:\s*Department of the sponsor\s*,\s*needs attention/ })).toBeInTheDocument();
    expect(screen.queryByText('Needs attention')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Step 1 of 2: Title');
    rerender(<AppStepBar steps={[full('Title', 'done'), { ...steps[1]!, state: 'current', needsAttention: true }]} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    expect(screen.getByRole('status')).toHaveTextContent('Step 2 of 2: Department of the sponsor. Needs attention');
  });

  it('keeps aria-current and every step clickable in compact form, and the line follows the current step', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const { rerender } = renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={onSelect} measureLabels={tooTight} />);
    expect(screen.getAllByRole('button').filter((x) => x.getAttribute('aria-current') === 'step')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Step 6: Sponsor/ }));
    expect(onSelect).toHaveBeenCalledWith(5);
    rerender(<AppStepBar steps={many.map((s, i) => ({ ...s, state: i === 5 ? 'current' : s.state === 'current' ? 'done' : s.state }))} label="Steps" onSelect={onSelect} measureLabels={tooTight} />);
    expect(screen.getByRole('status')).toHaveTextContent('Step 6 of 7: Sponsor');
  });

  it('passes axe in compact form', async () => {
    const { container } = renderWithProviders(<AppStepBar steps={many} label="Steps" onSelect={() => {}} measureLabels={tooTight} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
