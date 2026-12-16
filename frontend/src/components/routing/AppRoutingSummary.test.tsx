import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppFormRenderer } from '../renderer/AppFormRenderer.tsx';
import { checkPageRoutingFor } from './checkPageRouting.tsx';
import { CheckPageRoutingContext } from './CheckPageRoutingContext.ts';
import { routingSendLabel, summarizeRouting } from './summarizeRouting.ts';

const NO_COLOUR = { rules: { 'color-contrast': { enabled: false } } };
const preview = { domains: IT_REQUEST_DEFINITION.domains, routing: IT_REQUEST_DEFINITION.routing, questions: IT_REQUEST_DEFINITION.questions };
const NEEDS_NOTHING: Record<string, AnswerValue> = {
  'route.existingService': 'yes',
  'route.agreement': 'no',
  'route.newDesign': 'no',
  'route.nonPublicData': 'no',
  'route.application': 'no',
  'route.newProduct': 'no',
  'route.healthSystemValue': 'no',
  'route.insideOutsideOrMarket': 'unsure',
  'route.usesAI': 'no',
  'route.safety': 'no',
  'route.effort': 'le80',
};
const DATA_AND_AI: Record<string, AnswerValue> = { ...NEEDS_NOTHING, 'route.nonPublicData': 'yes', 'basics.involvesPHI': 'no', 'route.usesAI': 'unsure' };

/** The check page of the IT request's first form, held by a small stateful wrapper, as the app holds it. */
function Check({ initial }: { initial: Record<string, AnswerValue> }) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue | undefined>>(initial);
  return (
    <CheckPageRoutingContext.Provider value={checkPageRoutingFor(preview)}>
      <AppFormRenderer
        definition={IT_REQUEST_DEFINITION}
        viewId="round1"
        answers={answers}
        initialPage={99}
        onChange={(id, v) => setAnswers((a) => ({ ...a, [id]: v }))}
        onSubmit={() => undefined}
        submitLabel="Send to the intake team"
      />
    </CheckPageRoutingContext.Provider>
  );
}

const group = (name: RegExp | string) => screen.getByRole('region', { name });

describe('summarizeRouting', () => {
  it('puts a Yes answer under needed, an Unsure under toCheck, and the rest under not needed', () => {
    const data = summarizeRouting(preview, DATA_AND_AI);
    expect(data.needed.map((l) => l.domain)).toContain('data');
    expect(data.toCheck.map((l) => l.domain)).toContain('ai');
    expect(data.needed.map((l) => l.domain)).not.toContain('ai');
    expect(data.notNeeded.length).toBeGreaterThan(0);
    const dataLine = data.needed.find((l) => l.domain === 'data');
    expect(dataLine?.evidence).toEqual([expect.objectContaining({ questionId: 'route.nonPublicData', answer: 'Yes' })]);
  });

  it('counts Project Management by the number of other domains, under also needed', () => {
    const data = summarizeRouting(preview, { ...DATA_AND_AI, 'route.newDesign': 'yes' });
    expect(data.alsoNeeded.map((l) => l.domain)).toEqual(['projectManagement']);
    expect(data.routedCount).toBe(data.needed.length + data.toCheck.length + data.alsoNeeded.length);
  });

  it('words the Send button by what it does, singular and plural', () => {
    expect(routingSendLabel(summarizeRouting(preview, NEEDS_NOTHING))).toBe('Send to the intake coordinator');
    const one = summarizeRouting(preview, { ...NEEDS_NOTHING, 'route.usesAI': 'yes' });
    expect(one.routedCount).toBe(1);
    expect(routingSendLabel(one)).toBe('Send to 1 IT domain');
    const many = summarizeRouting(preview, DATA_AND_AI);
    expect(routingSendLabel(many)).toBe(`Send to ${many.routedCount} IT domains`);
    expect(many.routedCount).toBeGreaterThan(1);
  });

  it('keeps the default button words while a routing question is unanswered', () => {
    expect(routingSendLabel(summarizeRouting(preview, {}))).toBeUndefined();
  });
});

describe('AppRoutingSummary on the check page', () => {
  it('lists Data under Needed and AI under To check, each with its question and answer and a Change link', async () => {
    renderWithProviders(<Check initial={DATA_AND_AI} />);
    const needed = await screen.findByRole('heading', { name: /^Needed/ });
    expect(needed).toHaveTextContent('Your answers show this team is needed');
    expect(needed).not.toHaveTextContent('you answered Yes');
    const neededBox = needed.closest('section')!;
    expect(within(neededBox).getByText('Data')).toBeInTheDocument();
    expect(within(neededBox).getByText(/Will the solution read, create, change, transfer, or store nonpublic data/)).toHaveTextContent(/Yes$/);
    expect(screen.getByRole('heading', { name: /^To check/ })).toHaveTextContent('You answered Unsure, so the team will confirm');
    const toCheck = screen.getByRole('heading', { name: /^To check/ }).closest('section')!;
    expect(within(toCheck).getByText('AI')).toBeInTheDocument();
    expect(within(toCheck).getByText(/Will the solution use artificial intelligence/)).toHaveTextContent(/Unsure$/);
    expect(within(toCheck).getAllByRole('button', { name: /^Change your answer to:/ })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: /^Also needed/ })).toBeInTheDocument();
    expect(group(/Also needed/)).toHaveTextContent('Project Management');
  });

  it('lists the domains that are not routed under Not needed, with the reason', async () => {
    renderWithProviders(<Check initial={DATA_AND_AI} />);
    const box = (await screen.findByText(/^Not needed \(/)).closest('details')!;
    expect(box).toHaveTextContent('Compliance');
    expect(box).toHaveTextContent('Legal');
    expect(within(box).queryByText('Data')).toBeNull();
  });

  it('Change goes to that question and one press returns to the check page', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Check initial={DATA_AND_AI} />);
    const ai = (await screen.findByRole('heading', { name: /^To check/ })).closest('section')!;
    await user.click(within(ai).getByRole('button', { name: /^Change your answer to:/ }));
    await screen.findByRole('radio', { name: 'Unsure', checked: true });
    const holder = document.querySelector<HTMLElement>('[data-question-id="route.usesAI"]')!;
    await user.click(within(holder).getByRole('radio', { name: 'No' }));
    await user.click(screen.getByRole('button', { name: 'Back to check your answers' }));
    expect(screen.getByRole('heading', { name: 'Check your answers before sending' })).toBeInTheDocument();
    // recomputed: AI is no longer listed, so To check has gone
    await waitFor(() => expect(screen.queryByRole('heading', { name: /^To check/ })).toBeNull());
    expect(screen.getByRole('heading', { name: /^Needed/ }).closest('section')).toHaveTextContent('Data');
  });

  it('with nothing routed says so and offers to send to the intake coordinator', async () => {
    renderWithProviders(<Check initial={NEEDS_NOTHING} />);
    expect(await screen.findByText(/no additional IT domain review is needed\. Your request goes to the intake coordinator/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to the intake coordinator' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Needed/ })).toBeNull();
  });

  it('names the number of domains on the button and the lead line', async () => {
    renderWithProviders(<Check initial={DATA_AND_AI} />);
    const n = summarizeRouting(preview, DATA_AND_AI).routedCount;
    expect(await screen.findByRole('button', { name: `Send to ${n} IT domains` })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(`this request needs review by ${n} IT domains`))).toBeInTheDocument();
  });

  it('shows no routing block, and the given Send words, when the screen provides none', async () => {
    renderWithProviders(
      <AppFormRenderer definition={IT_REQUEST_DEFINITION} viewId="round1" answers={DATA_AND_AI} initialPage={99} onChange={() => undefined} onSubmit={() => undefined} submitLabel="Send to the intake team" />,
    );
    expect(await screen.findByRole('button', { name: 'Send to the intake team' })).toBeInTheDocument();
    expect(screen.queryByText('Where your request will go')).toBeNull();
  });

  it('says once how many domains cannot be shown yet, not one block per domain', async () => {
    const partial = { 'route.usesAI': 'yes' } as Record<string, AnswerValue>;
    const data = summarizeRouting(preview, partial);
    expect(data.waiting.length).toBeGreaterThan(1);
    renderWithProviders(<Check initial={partial} />);
    const line = await screen.findByText(`We cannot show ${data.waiting.length} IT domains yet. Answer the questions listed above and they will appear here.`);
    expect(line).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Not known yet/ })).toBeNull();
    expect(screen.queryByText(/Cannot decide yet for/)).toBeNull();
  });

  it('gives the Project Management reason in plain words, with no nested brackets', async () => {
    const plain = { ...preview, workflow: { routingConfirmation: 'none' as const } };
    const data = summarizeRouting(plain, { ...DATA_AND_AI, 'route.newDesign': 'yes' });
    const pm = data.alsoNeeded.find((l) => l.domain === 'projectManagement');
    expect(pm?.reason).toMatch(/other IT domains are involved, and Project Management is added when 2 or more are/);
    expect(pm?.reason).not.toMatch(/\(\(|adds/);
  });

  it('has no axe violations and says each group in words, not colour', async () => {
    const { container } = renderWithProviders(<Check initial={DATA_AND_AI} />);
    await screen.findByRole('heading', { name: /^Needed/ });
    expect(await axe(container, NO_COLOUR)).toHaveNoViolations();
  });
});
