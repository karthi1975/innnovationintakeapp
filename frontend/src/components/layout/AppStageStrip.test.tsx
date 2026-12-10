import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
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
