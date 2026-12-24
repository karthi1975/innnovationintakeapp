import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import type { MeasureLabels } from '../../hooks/useLabelsFit.ts';
import { rulesFor } from '../../test/cssOf.ts';
import { AppStageStrip, type StageStripItem } from './AppStageStrip.tsx';

const stages: StageStripItem[] = [
  { id: 'draft', label: 'Draft', state: 'done' },
  { id: 'triage', label: 'First review', state: 'current' },
  { id: 'assessment', label: 'Assessment', state: 'upcoming' },
  { id: 'domainReview', label: 'Domain review', state: 'unavailable', reason: 'Only requests that need an expert check go here.' },
];

describe('AppStageStrip: one line of dots (D-55, Discoverability)', () => {
  it('shows every stage, including ones not reachable yet, as a single list', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    const list = screen.getByRole('list', { name: /stages/i });
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    for (const s of stages) expect(within(list).getByText(s.label)).toBeInTheDocument();
  });

  it('is one row, not a grid of boxes', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    expect(getComputedStyle(screen.getByRole('list', { name: /stages/i })).display).toBe('flex');
  });


  it('draws the line between two circles from edge to edge: it ends at the circle, not behind it', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    const item = within(screen.getByRole('list', { name: /stages/i })).getAllByRole('listitem')[1]!;
    const before = rulesFor(item).filter((r) => /::before/.test(r.selector));
    expect(before.some((r) => /content/.test(r.css))).toBe(true);
    // The old line was the whole width of the item and ended at the middle of the circle, so it ran under it.
    expect(before.some((r) => /width:\s*calc\(100% - /.test(r.css))).toBe(true);
    expect(before.some((r) => /right:\s*calc\(50% \+ /.test(r.css))).toBe(true);
    expect(before.some((r) => /(^|;\s*)width:\s*100%/.test(r.css))).toBe(false);
  });

  it('names the current stage in text and marks it with aria-current', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    const item = screen.getByText('First review').closest('li')!;
    expect(within(item).getByText('Current stage')).toBeInTheDocument();
    expect(item.querySelector('[aria-current="step"]')).not.toBeNull();
    expect(screen.getAllByText('Current stage')).toHaveLength(1);
  });

  it('says done and to come in words for assistive technology, not by colour alone', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    expect(within(screen.getByText('Draft').closest('li')!).getByText('Done')).toBeInTheDocument();
    expect(within(screen.getByText('Assessment').closest('li')!).getByText('Not reached yet')).toBeInTheDocument();
  });

  it('gives a stage that cannot apply a visible reason, tied to the stage by aria-describedby', () => {
    renderWithProviders(<AppStageStrip stages={stages} />);
    const item = screen.getByText('Domain review').closest('li')!;
    expect(within(item).getByText('Only requests that need an expert check go here.')).toBeVisible();
    expect(within(item).getByText('Not available for this request')).toBeInTheDocument();
    expect(item.querySelector('[aria-describedby]')).toHaveAccessibleDescription(/expert check/);
  });

  it('lets only a finished stage be chosen, and nothing else is a dead button', async () => {
    const onSelect = vi.fn();
    renderWithProviders(<AppStageStrip stages={stages} onSelect={onSelect} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Draft/ }));
    expect(onSelect).toHaveBeenCalledWith('draft');
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppStageStrip stages={stages} onSelect={() => {}} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('AppStageStrip: labels are never cut (fit whole, or compact)', () => {
  const tight: MeasureLabels = (_el, labels) => ({ metrics: labels.map((l) => ({ width: l.length * 7, longestWord: 60 })), available: 120, slotExtra: 0 });
  const roomy: MeasureLabels = (_el, labels) => ({ metrics: labels.map((l) => ({ width: l.length * 7, longestWord: 60 })), available: 4000, slotExtra: 0 });

  it('does not break inside a word or ellipsise a label', () => {
    renderWithProviders(<AppStageStrip stages={stages} measureLabels={roomy} />);
    const css = rulesFor(screen.getByText('First review')).map((r) => r.css).join(';');
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere/);
    expect(css).not.toMatch(/text-overflow:\s*ellipsis|line-clamp/);
    expect(screen.getByText('Current stage')).toBeVisible();
  });

  it('goes compact when the labels do not fit: dots only, the current stage written in full under the row', () => {
    renderWithProviders(<AppStageStrip stages={stages} measureLabels={tight} />);
    const line = screen.getByText('Stage 2 of 4: First review. Current stage');
    expect(line).toBeVisible();
    // The items already say it to assistive technology, so the line is not read a second time.
    expect(line).toHaveAttribute('aria-hidden', 'true');
    const item = screen.getByText('First review').closest('li')!;
    expect(item.querySelector('[aria-current="step"]')).not.toBeNull();
    expect(item.querySelector('[aria-current="step"]')).toHaveAttribute('title', 'First review');
    expect(rulesFor(screen.getByText('First review')).some((r) => /clip-path/.test(r.css))).toBe(true);
  });

  it('keeps a stage reason in sight in compact form, with the stage it belongs to', () => {
    renderWithProviders(<AppStageStrip stages={stages} measureLabels={tight} />);
    expect(screen.getByText('Domain review: Only requests that need an expert check go here.')).toBeVisible();
    expect(screen.getByText('Domain review').closest('li')!.querySelector('[aria-describedby]')).toHaveAccessibleDescription(/expert check/);
  });

  it('still lets a finished stage be chosen in compact form, by its whole name', async () => {
    const onSelect = vi.fn();
    renderWithProviders(<AppStageStrip stages={stages} onSelect={onSelect} measureLabels={tight} />);
    await userEvent.click(screen.getByRole('button', { name: /Draft/ }));
    expect(onSelect).toHaveBeenCalledWith('draft');
  });

  it('passes axe in compact form', async () => {
    const { container } = renderWithProviders(<AppStageStrip stages={stages} onSelect={() => {}} measureLabels={tight} />);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});
