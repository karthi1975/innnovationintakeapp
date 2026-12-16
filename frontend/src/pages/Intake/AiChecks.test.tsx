// IR-A16: the AI layer of "check before Send" on the check page (ARCH-ai-assistance 2.2, S-A1). The word checks show at once; an AI check
// appears as one more item, "Found by: AI"; a running or failed AI read never holds Send.
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { descriptionHash, type AiCheckItem } from '@intake/shared/engine/checks/index';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { httpAiPrefillClient, type AiChecks, type AiPrefillClient } from '../../services/aiService.ts';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  fake.uninstall();
  vi.restoreAllMocks();
});

const ML = 'The vendor says it uses machine learning to rank results.';
const IT = {
  'basics.title': 'Faster badge printing',
  'strat.problem': ML,
  'basics.beneficiaries': 'New staff and the badge office.',
  'basics.expectedOutcome': 'Badges ready on the first day.',
  'basics.successMeasure': 'Share of badges ready on day one.',
  'strat.sponsor': COMPLETE_ROUND1['strat.sponsor']!,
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
// No cue phrase here, so only the AI can raise a check on this question.
const DESIGN_QUOTE = 'Two systems need a new technical design for how they exchange files.';
const DESIGN_LABEL = IT_REQUEST_DEFINITION.questions.find((q) => q.id === 'route.newDesign')!.label;
const AI_LABEL = 'Will the solution use artificial intelligence or machine learning?';
const hash = descriptionHash(IT_REQUEST_DEFINITION, IT as never);
const ITEM: AiCheckItem = { questionId: 'route.newDesign', answer: 'no', suggested: 'yes', quote: DESIGN_QUOTE, sourceQuestionId: 'strat.problem', descriptionHash: hash };
const ANSWERS_WITH_DESIGN = { ...IT, 'strat.problem': `${ML} ${DESIGN_QUOTE}` };

const setUp = (answers: Record<string, unknown> = IT) => {
  fake.def = IT_REQUEST_DEFINITION;
  fake.types = [{ id: IT_REQUEST_DEFINITION.typeId, label: 'IT request', description: '', referencePrefix: 'ITR', order: 2, publishedVersion: 1, startable: true, aiDraft: false }];
  fake.addDraft(answers as never, 'it1');
};

const client = (over: Partial<AiPrefillClient>): AiPrefillClient => ({ ...httpAiPrefillClient, ...over });
const enabled = (items: AiCheckItem[]): AiChecks => ({ enabled: true, items });
const block = () => screen.findByRole('region', { name: 'Check these answers before you send' });

describe('IntakeForm: AI checks on the check page', () => {
  it('shows the AI check after the word check, says "Found by: AI", and holds Send until both have an answer', async () => {
    const answers = ANSWERS_WITH_DESIGN;
    const item = { ...ITEM, descriptionHash: descriptionHash(IT_REQUEST_DEFINITION, answers as never) };
    setUp(answers);
    const ai = client({ listChecks: async () => enabled([item]), requestChecks: vi.fn(async () => 'running' as const) });
    renderApp('/submissions/it1/review', { ai });
    const region = await block();
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(2));
    const items = within(region).getAllByRole('listitem');
    expect(within(items[0]!).getByText('Found by: a keyword in the answer')).toBeInTheDocument();
    expect(within(items[1]!).getByText('Found by: AI')).toBeInTheDocument();
    expect(within(items[1]!).getByText(`Your description says “${DESIGN_QUOTE}” You answered No to “${DESIGN_LABEL}”. Is No right?`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Answer 2 checks to send' })).toHaveAttribute('aria-disabled', 'true');
    expect(await axe(region, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('keeping both lets Send through, and Send names the AI check by its stable id', async () => {
    const user = userEvent.setup();
    const answers = ANSWERS_WITH_DESIGN;
    const item = { ...ITEM, descriptionHash: descriptionHash(IT_REQUEST_DEFINITION, answers as never) };
    setUp(answers);
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([item]), requestChecks: async () => 'running' }) });
    const region = await block();
    await waitFor(() => expect(within(region).getAllByRole('listitem')).toHaveLength(2));
    await user.click(within(region).getByRole('button', { name: `No is right for: ${AI_LABEL}` }));
    await user.click(within(region).getByRole('button', { name: `No is right for: ${DESIGN_LABEL}` }));
    await user.click(screen.getByRole('button', { name: /^Send to / }));
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
    const sent = fake.calls.find((c) => c.path.endsWith('/transitions'))!;
    expect((sent.body as { keptChecks?: unknown }).keptChecks).toEqual([
      { questionId: 'route.usesAI', phrase: 'machine learning' },
      { questionId: 'route.newDesign', phrase: 'ai:route.newDesign' },
    ]);
  });

  it('an AI check for a description that has since changed is not shown (hash)', async () => {
    setUp();
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([{ ...ITEM, descriptionHash: 'an-older-description' }]), requestChecks: async () => 'running' }) });
    const region = await block();
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByText('Found by: AI')).toBeNull();
  });

  it('while the AI read runs, the word check shows at once with a quiet line, and Send is not held by the read', async () => {
    const user = userEvent.setup();
    setUp();
    const requestChecks = vi.fn(() => new Promise<{ jobId: string }>(() => undefined)); // never answers
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([]), requestChecks }) });
    const region = await block();
    expect(await within(region).findByText('A second check with AI is running. You can send now; if it finds something, it will appear here.')).toBeInTheDocument();
    expect(requestChecks).toHaveBeenCalledTimes(1);
    await user.click(within(region).getByRole('button', { name: `No is right for: ${AI_LABEL}` }));
    const send = screen.getByRole('button', { name: /^Send to / });
    expect(send).not.toHaveAttribute('aria-disabled', 'true');
    await user.click(send);
    await screen.findByRole('heading', { level: 1, name: 'Your request was sent' });
  });

  it('when the AI read fails, a line says so, the word checks still stand, and Send works', async () => {
    const user = userEvent.setup();
    setUp();
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([]), requestChecks: async () => Promise.reject(new Error('down')) }) });
    const region = await block();
    expect(await within(region).findByText('We could not check with AI. The word checks still ran.')).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: `No is right for: ${AI_LABEL}` }));
    expect(screen.getByRole('button', { name: /^Send to / })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('a job that finishes failed says the same, once, and does not read again for the same description', async () => {
    setUp();
    const requestChecks = vi.fn(async () => ({ jobId: 'j1' }));
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([]), requestChecks, getJobStatus: async () => ({ state: 'failed' as const, cause: 'The AI service could not be reached.' }) }) });
    const region = await block();
    expect(await within(region).findByText('We could not check with AI. The word checks still ran.')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 80));
    expect(requestChecks).toHaveBeenCalledTimes(1);
  });

  it('with AI checks off for this request type, nothing is requested and no line is shown', async () => {
    setUp();
    const requestChecks = vi.fn(async () => ({ jobId: 'j1' }));
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => ({ enabled: false, items: [] }), requestChecks }) });
    const region = await block();
    expect(within(region).queryByText(/second check|could not check with AI/)).toBeNull();
    expect(requestChecks).not.toHaveBeenCalled();
    expect(screen.queryByText('Found by: AI')).toBeNull();
  });

  it('a finished read that finds nothing leaves the word checks as they were, with no line', async () => {
    setUp();
    const requestChecks = vi.fn(async () => ({ jobId: 'j1' }));
    renderApp('/submissions/it1/review', { ai: client({ listChecks: async () => enabled([]), requestChecks, getJobStatus: async () => ({ state: 'done' as const, kept: 0 }) }) });
    const region = await block();
    await waitFor(() => expect(requestChecks).toHaveBeenCalled());
    await waitFor(() => expect(within(region).queryByText(/second check with AI is running/)).toBeNull());
    expect(within(region).getAllByRole('listitem')).toHaveLength(1);
  });
});
