import type { TransitionAction } from '@intake/shared/api/submissions';
import type { Transition } from '@intake/shared/definitions/types';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppStepFoot, type AppStepFootProps, stepSentence } from './AppStepFoot.tsx';
import { deskStep, type DeskStepInput } from './useDeskStep.ts';

const act = (transitionId: string, over: Partial<TransitionAction> = {}): TransitionAction => ({ transitionId, label: transitionId, allowed: true, reasons: [], reason: 'none', ...over });
const spec = (id: string, over: Partial<Transition> = {}): Transition =>
  ({ id, label: id, from: [], to: 'x', roles: [], requires: [], reason: 'none', reasonVisibleToSubmitter: true, undoable: false, ...over }) as Transition;
const TRANSITIONS = [
  spec('requestInfo', { undoable: true, reasonVisibleToSubmitter: true }),
  spec('disqualify', { undoable: true, reasonVisibleToSubmitter: true }),
  spec('backToTriage', { reasonVisibleToSubmitter: false }),
  spec('sendToDomains'),
  spec('toGovernance'),
];
const ROUTING = { determined: true, pending: [], routedDomains: ['security'], rows: [{ label: 'Security', routed: true }], confirmation: { state: 'confirmed', reasons: [] } } as never;

const base = (actions: TransitionAction[], over: Partial<DeskStepInput> = {}): DeskStepInput => ({
  stageId: 'triage',
  actions,
  submitterName: 'Sam Ortiz',
  view: { misrouteFlags: [], routing: ROUTING, domains: [] },
  transitions: TRANSITIONS,
  now: new Date('2026-12-24T12:00:00Z'),
  ...over,
});
const TRIAGE = [
  act('sendToDomains', { label: 'Send to domain review' }),
  act('requestInfo', { label: 'Request more information', reason: 'required' }),
  act('disqualify', { label: 'Disqualify', reason: 'required' }),
];

function Foot(over: Partial<AppStepFootProps> & { input?: DeskStepInput }) {
  const [open, setOpen] = useState(over.open ?? 'none');
  const [body, setBody] = useState<string | undefined>(over.body);
  const input = { ...(over.input ?? base(TRIAGE)), body };
  return (
    <AppStepFoot
      submitterName="Sam Ortiz"
      step={deskStep(input)}
      transitions={TRANSITIONS}
      governanceHref="/submissions/s1/governance"
      bodies={[
        { id: 'DEC', label: 'DEC' },
        { id: 'EAC', label: 'EAC' },
      ]}
      body={body}
      onBody={setBody}
      undo={{ available: false, reasons: [] }}
      lastStep={null}
      onRun={vi.fn(async () => undefined)}
      onUndo={vi.fn(async () => undefined)}
      {...over}
      open={open}
      onOpen={(k) => {
        over.onOpen?.(k);
        setOpen(k);
      }}
    />
  );
}

describe('AppStepFoot: the one strong action', () => {
  it('available: one primary button, the sentence of what it records beside it, and a press takes the step', async () => {
    const onRun = vi.fn(async () => undefined);
    renderWithProviders(<Foot onRun={onRun} />);
    const go = screen.getByRole('button', { name: 'Send to domain review' });
    expect(go).toHaveAttribute('aria-describedby');
    expect(document.getElementById(go.getAttribute('aria-describedby') as string)).toHaveTextContent('Sends it to Security today. You cannot undo this.');
    await userEvent.click(go);
    expect(onRun).toHaveBeenCalledWith(TRIAGE[0], undefined);
  });

  it('F12: while the step is being taken the button says so, a second press sends nothing, and the quiet steps cannot be opened', async () => {
    let finish: () => void = () => undefined;
    const onRun = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    renderWithProviders(<Foot onRun={onRun} />);
    const go = screen.getByRole('button', { name: 'Send to domain review' });
    await userEvent.dblClick(go);
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Sending\u2026')).toBeInTheDocument();
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Disqualify\u2026' })).toHaveAttribute('aria-disabled', 'true');
    finish();
    await waitFor(() => expect(screen.queryByText('Sending\u2026')).toBeNull());
  });

  it('not available: the button stays, unavailable, with one sentence beside it, and a press does nothing', async () => {
    const onRun = vi.fn(async () => undefined);
    const input = base(TRIAGE, { view: { misrouteFlags: [], keptChecks: [{}], routing: ROUTING, domains: [] } });
    renderWithProviders(<Foot onRun={onRun} input={input} />);
    const go = screen.getByRole('button', { name: 'Send to domain review' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    expect(document.getElementById(go.getAttribute('aria-describedby') as string)).toHaveTextContent('First, settle the answer above.');
    await userEvent.click(go);
    expect(onRun).not.toHaveBeenCalled();
  });

  it('with many server reasons the full list is one press away', () => {
    const input = base([act('sendToDomains', { label: 'Send to domain review', allowed: false, code: 'REQUIREMENT_UNMET', reasons: ['One.', 'Two.', 'Three.'] })]);
    renderWithProviders(<Foot input={input} />);
    expect(screen.getByText('One. And 2 more.')).toBeInTheDocument();
    expect(screen.getByText(/3 things to finish first/)).toBeInTheDocument();
  });

  it('a step that sends to governance asks which body first, and the choice makes it available', async () => {
    const onRun = vi.fn(async () => undefined);
    const gov = act('toGovernance', { label: 'Send to governance' });
    const input = base([gov], { stageId: 'domainReview', view: { misrouteFlags: [], routing: ROUTING, domains: [{ domain: 'security', label: 'Security', state: 'signedOff', since: '2026-12-01T00:00:00Z' }] } });
    renderWithProviders(<Foot input={input} onRun={onRun} />);
    const go = screen.getByRole('button', { name: 'Send to governance' });
    expect(go).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('radio', { name: 'EAC' }));
    expect(screen.getByRole('button', { name: 'Send to governance' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('Goes to EAC to decide. You cannot undo this.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send to governance' }));
    expect(onRun).toHaveBeenCalledWith(gov, undefined, { governanceBodyId: 'EAC' });
  });

  it('while the requester has it: no button, the sentence says who is awaited', () => {
    renderWithProviders(<Foot input={base([], { stageId: 'moreInfo' })} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Waiting for Sam Ortiz.')).toBeInTheDocument();
  });

  it('in governance the strong action goes to the governance page', async () => {
    renderWithProviders(<Foot input={base([act('recordDecision', { label: 'Record decision' })], { stageId: 'governance' })} />, { route: '/submissions/s1/workspace' });
    const go = screen.getByRole('link', { name: 'Record decision' });
    expect(go).toHaveAttribute('href', '/submissions/s1/governance');
  });
});

describe('AppStepFoot: one red button on the page', () => {
  it('is red by default, and not red while the page has something to settle (the settle block holds the red button then)', () => {
    const { unmount } = renderWithProviders(<Foot />);
    expect(screen.getByRole('button', { name: 'Send to domain review' }).dataset['variant']).toBe('primary');
    unmount();
    renderWithProviders(<Foot settling />);
    expect(screen.getByRole('button', { name: 'Send to domain review' }).dataset['variant']).toBe('secondary');
  });
});

describe('AppStepFoot: one red button while a step is open', () => {
  it('the open step has the red button; the strong button waits as a quiet one', async () => {
    renderWithProviders(<Foot open="step:requestInfo" />);
    const red = screen.getAllByRole('button').filter((b) => b.dataset['variant'] === 'primary');
    expect(red.map((b) => b.textContent)).toEqual(['Request more information']);
  });
});

describe('AppStepFoot: a step with a reason opens in place', () => {
  it('Request more information: the box, a sentence built from the step, the button unavailable until there is a reason, and what is sent', async () => {
    const onRun = vi.fn(async () => undefined);
    renderWithProviders(<Foot onRun={onRun} />);
    await userEvent.click(screen.getByRole('button', { name: 'Request more information…' }));
    const box = await screen.findByRole('textbox', { name: /Your message to Sam Ortiz/ });
    expect(screen.queryByRole('dialog')).toBeNull();
    const send = screen.getByRole('button', { name: 'Request more information' });
    expect(send).toHaveAttribute('aria-disabled', 'true');
    await userEvent.type(box, 'Which clinic?');
    expect(screen.getByText(stepSentence(TRIAGE[1] as TransitionAction, TRANSITIONS[0], 'Sam Ortiz'))).toBeInTheDocument();
    await userEvent.click(send);
    expect(onRun).toHaveBeenCalledWith(TRIAGE[1], 'Which clinic?');
  });

  it('the sentence follows the workflow: who reads the reason and whether it can be undone', () => {
    const ask = act('requestInfo');
    expect(stepSentence(ask, spec('requestInfo', { undoable: true, reasonVisibleToSubmitter: true }), 'Sam Ortiz')).toBe(
      'Sam Ortiz reads your message; the request waits for the reply. You can undo this until something else happens.',
    );
    expect(stepSentence(act('disqualify'), spec('disqualify', { undoable: true, reasonVisibleToSubmitter: true }), 'Sam Ortiz')).toBe(
      'Ends the request. Sam Ortiz reads your reason. You can undo this until something else happens.',
    );
    expect(stepSentence(act('backToTriage', { label: 'Back to triage' }), spec('backToTriage', { reasonVisibleToSubmitter: false }), 'Sam Ortiz')).toBe(
      'Back to triage. Sam Ortiz does not read your reason. You cannot undo this.',
    );
  });

  it('Cancel sends nothing and puts the cursor back on the button that opened it; Escape does the same', async () => {
    const onRun = vi.fn(async () => undefined);
    renderWithProviders(<Foot onRun={onRun} />);
    const opener = screen.getByRole('button', { name: 'Disqualify…' });
    await userEvent.click(opener);
    await screen.findByRole('textbox', { name: /Why is it being disqualified/ });
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onRun).not.toHaveBeenCalled();
    // The step was alone in the foot, so the opener is drawn again: the cursor is on it.
    expect(screen.getByRole('button', { name: 'Disqualify…' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Disqualify…' }));
    await screen.findByRole('textbox');
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Disqualify…' })).toHaveFocus();
  });

  it('an open step is alone in the foot: one box, and the other buttons wait until it is closed', async () => {
    renderWithProviders(<Foot open="step:requestInfo" />);
    expect(await screen.findByRole('textbox', { name: /Your message/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Disqualify…' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start assessment' })).toBeNull();
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
  });

  it('a failed step keeps the words and says so in the step', async () => {
    const onRun = vi.fn(async () => {
      throw new Error('The server said no.');
    });
    renderWithProviders(<Foot onRun={onRun} />);
    await userEvent.click(screen.getByRole('button', { name: 'Disqualify…' }));
    await userEvent.type(await screen.findByRole('textbox'), 'Duplicate.');
    await userEvent.click(screen.getByRole('button', { name: 'Disqualify' }));
    expect(await screen.findByText('The server said no.')).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveValue('Duplicate.');
  });

  it('a step that is not allowed is shown unavailable with its reasons, and does not open', async () => {
    const input = base([
      act('sendToDomains'),
      act('requestInfo', { label: 'Request more information', allowed: false, code: 'ROLE_NOT_ALLOWED' as never, reasons: ['Not with this assignee.'], reason: 'required' }),
    ]);
    renderWithProviders(<Foot input={input} />);
    const b = screen.getByRole('button', { name: 'Request more information…' });
    expect(b).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(b);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(/Not with this assignee/)).toBeInTheDocument();
  });
});

describe('AppStepFoot: undo', () => {
  it('is a quiet step while the server allows it; the reason box says what it does; what is sent is the reason', async () => {
    const onUndo = vi.fn(async () => undefined);
    renderWithProviders(<Foot undo={{ available: true, label: 'Start assessment', reasons: [] }} onUndo={onUndo} />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo “Start assessment”…' }));
    await userEvent.type(await screen.findByRole('textbox', { name: /Why are you undoing/ }), 'Wrong request.');
    expect(screen.getByText('Puts the request back. Sam Ortiz sees that it was undone, and your reason. The history keeps both.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Undo Start assessment' }));
    expect(onUndo).toHaveBeenCalledWith('Wrong request.');
  });

  it('when it cannot be undone after a step, the foot says why, once', () => {
    renderWithProviders(<Foot lastStep="Send to domain review" undo={{ available: false, reasons: ['Something else happened since.'] }} />);
    expect(screen.getByText('You took the step “Send to domain review”. Something else happened since.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
  });
});

describe('AppStepFoot: after an undo (QA F13, F16)', () => {
  it('F16: the step that was undone is not described as one that was taken', () => {
    renderWithProviders(<Foot lastStep="Disqualify (undone)" undo={{ available: false, reasons: ['Something else happened since.'] }} />);
    expect(screen.queryByText(/You took the step/)).toBeNull();
    expect(screen.getByText('Something else happened since.')).toBeInTheDocument();
  });

  it('F13: Escape in Undo puts the cursor back on the Undo button', async () => {
    renderWithProviders(<Foot undo={{ available: true, label: 'Start assessment', reasons: [] }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Undo “Start assessment”…' }));
    await screen.findByRole('textbox', { name: /Why are you undoing/ });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Undo “Start assessment”…' })).toHaveFocus());
  });
});

describe('AppStepFoot: accessible', () => {
  it('has no axe violations, closed or with a step open', async () => {
    const { container } = renderWithProviders(<Foot />);
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole('button', { name: 'Request more information…' }));
    await screen.findByRole('textbox');
    expect(await axe(container)).toHaveNoViolations();
  });

  it('the names of the buttons start with their visible words', () => {
    renderWithProviders(<Foot />);
    const foot = screen.getByRole('group', { name: 'Next step' });
    for (const b of within(foot).getAllByRole('button')) expect(b.getAttribute('aria-label') ?? b.textContent).toBe(b.textContent);
  });
});
