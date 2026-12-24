/**
 * T20: `AppFormRenderer plain` lets the shared form speak once, for the domain review desk (ARCH-evidence-desk ADR-E9):
 * the first section's title is kept for screen readers but not drawn, no section intro, earlier answers come after the questions
 * under "Earlier answers (read only)", and a draft stands under its box. "Do not enter patient details." stays under every
 * text box, and in its description, with the option on. With it off nothing changes.
 */
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFormRenderer } from './AppFormRenderer.tsx';
import type { FormDefinition } from './types.ts';

const definition: FormDefinition = {
  sections: [
    { id: 's1', title: 'Security', order: 1, intro: 'Can we safely deploy it?' },
    { id: 's2', title: 'More questions (optional)', order: 2, intro: 'These are optional.' },
  ],
  questions: [
    { id: 'a.risk', sectionId: 's1', label: 'What is the biggest risk?', help: 'Think of data leaving the building.', type: 'longText', groups: [1], required: true },
    { id: 'a.notes', sectionId: 's2', label: 'Anything else?', type: 'shortText', groups: [1] },
    { id: 'a.where', sectionId: 's1', label: 'Where is it hosted?', type: 'shortText', groups: [1] },
  ],
  views: [
    {
      id: 'desk',
      title: 'Security review',
      questionIds: ['a.risk', 'a.notes'],
      contextQuestionIds: ['a.where'],
      layout: { kind: 'sectioned', chunkSize: 5, outline: 'side', context: [], density: 'compact', aiEntry: 'none' },
    },
  ],
};

const DRAFT = 'A draft: Data stays inside the building.';
const draft = (q: { id: string }) => (q.id === 'a.risk' ? <div role="group" aria-label="Draft for risk">{DRAFT}</div> : null);

function renderForm(extra: { plain?: boolean; embedded?: boolean } = {}) {
  return renderWithProviders(
    <AppFormRenderer
      definition={definition}
      viewId="desk"
      answers={{ 'a.where': 'In the university data centre' }}
      meta={{ 'a.risk': { suggestion: { text: DRAFT } } }}
      suggestionSlot={draft}
      embedded
      onChange={() => undefined}
      {...extra}
    />,
  );
}

const PHI = 'Do not enter patient details.';
const before = (a: Element, b: Element): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
/** The ids in a string, made equal, so two renders can be compared. */
const plainHtml = (el: HTMLElement): string => el.innerHTML.replace(/_r_[a-z0-9]+_/g, 'ID').replace(/:r[a-z0-9]+:/g, 'ID');
const hiddenFromEyes = (el: Element): boolean => rulesFor(el).some((r) => /clip-path:\s*inset\(50%\)/.test(r.css));

describe('AppFormRenderer, option off: as before', () => {
  it('draws the first title, the intros and the earlier answers above the questions, and the draft above its box', () => {
    renderForm();
    const first = screen.getByRole('heading', { name: 'Security' });
    expect(hiddenFromEyes(first)).toBe(false);
    expect(hiddenFromEyes(first.querySelector('span') ?? first)).toBe(false);
    expect(screen.getByText('Can we safely deploy it?')).toBeInTheDocument();
    expect(screen.getByText('These are optional.')).toBeInTheDocument();
    const earlier = screen.getByRole('region', { name: 'From your request' });
    expect(within(earlier).getByRole('heading', { name: 'From your request (read only)' })).toBeInTheDocument();
    expect(before(earlier, screen.getByRole('textbox', { name: /biggest risk/ }))).toBe(true);
    expect(before(screen.getByRole('group', { name: 'Draft for risk' }), screen.getByRole('textbox', { name: /biggest risk/ }))).toBe(true);
  });

  it('explicitly off is the same page, element for element', () => {
    const a = renderForm();
    const html = plainHtml(a.container);
    a.unmount();
    const b = renderForm({ plain: false });
    expect(plainHtml(b.container)).toBe(html);
  });
});

describe('AppFormRenderer plain', () => {
  it('keeps the first section title as the section\'s name for screen readers, but does not draw it; the later title stays', () => {
    renderForm({ plain: true });
    const first = screen.getByRole('heading', { name: 'Security' });
    expect(rulesFor(first).some((r) => /clip-path:\s*inset\(50%\)/.test(r.css))).toBe(true);
    expect(screen.getByRole('region', { name: 'Security' })).toBeInTheDocument();
    const later = screen.getByRole('heading', { name: 'More questions (optional)' });
    expect(rulesFor(later).some((r) => /clip-path:\s*inset\(50%\)/.test(r.css))).toBe(false);
  });

  it('draws no section intro', () => {
    renderForm({ plain: true });
    expect(screen.queryByText('Can we safely deploy it?')).toBeNull();
    expect(screen.queryByText('These are optional.')).toBeNull();
  });

  it('puts earlier answers after the questions, under "Earlier answers (read only)"', () => {
    renderForm({ plain: true });
    expect(screen.queryByText('From your request (read only)')).toBeNull();
    const earlier = screen.getByRole('region', { name: 'Earlier answers' });
    expect(within(earlier).getByRole('heading', { name: 'Earlier answers (read only)' })).toBeInTheDocument();
    expect(within(earlier).getByText('In the university data centre')).toBeInTheDocument();
    expect(before(screen.getByRole('textbox', { name: /Anything else/ }), earlier)).toBe(true);
  });

  it('puts a draft under its box', () => {
    renderForm({ plain: true });
    const box = screen.getByRole('textbox', { name: /biggest risk/ });
    expect(before(box, screen.getByRole('group', { name: 'Draft for risk' }))).toBe(true);
  });

  it('keeps "Do not enter patient details." under every text box and in each box\'s description', () => {
    const { container } = renderForm({ plain: true });
    const boxes = screen.getAllByRole('textbox');
    expect(boxes).toHaveLength(2);
    expect(screen.getAllByText(PHI)).toHaveLength(2);
    for (const box of boxes) {
      expect(box).toHaveAccessibleDescription(new RegExp(PHI));
      const holder = box.closest('[data-question-id]') as HTMLElement;
      const caption = within(holder).getByText(PHI);
      expect(before(box, caption)).toBe(true);
    }
    // The caption is straight under the box; the draft comes after it.
    const risk = screen.getByRole('textbox', { name: /biggest risk/ }).closest('[data-question-id]') as HTMLElement;
    expect(before(within(risk).getByText(PHI), within(risk).getByRole('group', { name: 'Draft for risk' }))).toBe(true);
    expect(container.querySelectorAll('[data-question-id]')).toHaveLength(2);
  });

  it('keeps the caption on a form that is not embedded too (the statement stands in for the repeated lines)', () => {
    renderForm({ plain: true, embedded: false });
    expect(screen.getAllByText(PHI).length).toBeGreaterThanOrEqual(1);
    for (const box of screen.getAllByRole('textbox')) expect(box).toHaveAccessibleDescription(new RegExp(PHI));
  });

  it('passes axe', async () => {
    const { container } = renderForm({ plain: true });
    expect(await axe(container)).toHaveNoViolations();
  });
});
