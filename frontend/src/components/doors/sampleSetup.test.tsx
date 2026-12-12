// L06: every IT domain item that comes from the local sample set-up says so, in words, with the open questions it stands in for.
import type { SubmitterDoorRequirement } from '@intake/shared/api/types';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { requirementView } from '../../test/fakeDoorsApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppContacts, AppDoorChecklist, AppExternalFormTracker } from './index.ts';
import { AppSampleSetup } from './AppSampleSetup.tsx';
import { SAMPLE_BADGE_TEXT, openQuestionWords } from './doorWords.ts';

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const marked = requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'IRQ form', sampleSetup: true });
const plain = requirementView({ requirementId: 'sec.other', kind: 'questions', label: 'Other questions' });

describe('doorWords', () => {
  it('uses the exact badge wording', () => expect(SAMPLE_BADGE_TEXT).toBe('SAMPLE SET-UP — not a decision'));
  it('names the open questions in words, and the whole range when none are given', () => {
    expect(openQuestionWords(['O-22'])).toMatch(/O-22/);
    expect(openQuestionWords(['O-22'])).toMatch(/IRQ/);
    expect(openQuestionWords(undefined)).toMatch(/O-19 to O-32/);
  });
});

describe('AppDoorChecklist: sample marker', () => {
  it('shows the badge text and the open questions in words on a marked item only', () => {
    renderWithProviders(<AppDoorChecklist requirements={[marked, plain]} requestName="INN-1" />);
    const markedItem = screen.getByRole('listitem', { name: 'IRQ form' });
    expect(within(markedItem).getByText(SAMPLE_BADGE_TEXT)).toBeInTheDocument();
    expect(within(markedItem).getByText(/O-19 to O-32/)).toBeInTheDocument();
    const plainItem = screen.getByRole('listitem', { name: 'Other questions' });
    expect(within(plainItem).queryByText(/SAMPLE/)).toBeNull();
    expect(within(plainItem).queryByText(/O-\d+/)).toBeNull();
  });
  it('names the item\'s own open questions instead of the whole range when it carries them', () => {
    const withOpen = requirementView({ requirementId: 'sec.irq', kind: 'externalForm', label: 'IRQ form', sampleSetup: true, openQuestions: ['O-22'] });
    renderWithProviders(<AppDoorChecklist requirements={[withOpen]} requestName="INN-1" />);
    const item = screen.getByRole('listitem', { name: 'IRQ form' });
    expect(within(item).getByText(/O-22/)).toHaveTextContent(/IRQ/);
    expect(within(item).queryByText(/O-19 to O-32/)).toBeNull();
  });
  it('shows nothing new when no item is marked', () => {
    renderWithProviders(<AppDoorChecklist requirements={[plain]} requestName="INN-1" />);
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
  });
  it('is axe clean', async () => {
    const { container } = renderWithProviders(<AppDoorChecklist requirements={[marked, plain]} requestName="INN-1" />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('AppSampleSetup', () => {
  it('lists the given open questions in words', () => {
    render(<AppSampleSetup openQuestions={['O-23']} />);
    expect(screen.getByText(SAMPLE_BADGE_TEXT)).toBeInTheDocument();
    expect(screen.getByText(/O-23/)).toHaveTextContent(/vendor/i);
  });
});

describe('AppContacts: made-up contacts', () => {
  const c = { name: 'Sample Desk', email: 'desk@example.org' };
  it('carries the badge when sample', () => {
    renderWithProviders(<AppContacts label="Help" contacts={[c]} sample />);
    expect(screen.getByText(SAMPLE_BADGE_TEXT)).toBeInTheDocument();
  });
  it('shows nothing new otherwise, and no badge on "Contact not set yet"', () => {
    const { rerender } = renderWithProviders(<AppContacts label="Help" contacts={[c]} />);
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
    rerender(<AppContacts label="Help" contacts={[null]} sample />);
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
  });
});

describe('AppExternalFormTracker: sample marker', () => {
  const form = {
    id: 'sec.irq', kind: 'externalForm', system: 'ServiceNow', formOwner: 'Security office', ownerContact: { name: 'Sample Owner', email: 'owner@example.org' }, helpContact: { name: 'Sample Help', email: 'help@example.org' },
    formUrl: null, referenceLabel: 'Number', statusOptions: [{ id: 'open', label: 'Open' }], completeStatusIds: [], carryOver: [],
  } as unknown as Extract<SubmitterDoorRequirement, { kind: 'externalForm' }>;
  const props = { form, questions: [], answers: {}, onSave: async () => undefined };
  it('labels the form and its made-up contacts', () => {
    renderWithProviders(<AppExternalFormTracker requirement={marked} {...props} />);
    expect(screen.getAllByText(SAMPLE_BADGE_TEXT).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('list', { name: 'Form owner' }).parentElement).toHaveTextContent(SAMPLE_BADGE_TEXT);
    expect(screen.getByRole('list', { name: 'Help' }).parentElement).toHaveTextContent(SAMPLE_BADGE_TEXT);
  });
  it('names the form\'s own open questions on the badge line', () => {
    renderWithProviders(<AppExternalFormTracker requirement={{ ...marked, openQuestions: ['O-22'] }} {...props} />);
    expect(screen.getAllByText(/O-22/).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/O-19 to O-32/)).toBeNull();
  });
  it('shows nothing new on an unmarked form', () => {
    renderWithProviders(<AppExternalFormTracker requirement={{ ...marked, sampleSetup: undefined } as never} {...props} />);
    expect(screen.queryByText(/SAMPLE/)).toBeNull();
  });
  it('is axe clean', async () => {
    const { container } = renderWithProviders(<AppExternalFormTracker requirement={marked} {...props} />);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});
