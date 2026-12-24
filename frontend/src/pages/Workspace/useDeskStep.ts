/**
 * useDeskStep: the one strong action of the coordinator page, and the sentence beside it when it cannot be used yet (ARCH-all-screens
 * screen 2, ADR-S5). A pure rule, `deskStep`, over what the page already holds; `useDeskStep` only memoises it. It reads nothing and says
 * only what the data says.
 *
 * The first thing that is due is shown first. Settle, else the step of the stage:
 *   1. an answer the requester kept that disagrees with their own text    "First, settle the answer above."
 *   2. an open flag: a domain says it is not for them                       "First, decide about Legal."
 *   3. a domain nobody has decided (Innovation)                              "First, decide about Innovation."
 *   4. nobody is routed (triage)                                             "First, choose who reviews it."
 *   5. routing that a type asks to confirm and nobody confirmed              "First, confirm the routing."
 *   6. IT domains that have not signed off                                   "Waiting for Security and 2 others, 5 days."
 *   7. the server's own reasons                                              the first, and how many more
 *   8. governance: no body chosen yet                                        "First, choose which body decides."
 * The strong step is the furthest forward step that applies in this stage. In the stage with governance the strong action is the link to
 * the governance page, where the decision is recorded (its unmet answers are asked for there, they do not block the link). While the
 * requester has the request nobody has a step, and the sentence says who is awaited. A stage that is over has neither.
 *
 * Request more information and Disqualify are the quiet steps of the foot. Every other step the server allows (Back to the intake
 * coordinator, Back to assessment, Reopen) is `other`, for the corner box.
 */
import type { TransitionAction } from '@intake/shared/api/submissions';
import type { DomainState, MisrouteFlagView, RoutingPreview } from '@intake/shared/api/workspace';
import type { Transition } from '@intake/shared/definitions/types';
import { useMemo } from 'react';
import { daysWords, openDomains as openNames } from '../../components/queue/waitWords.ts';

export interface DeskStepInput {
  stageId: string;
  /** What the server says this person may do: `StaffSubmissionResponse.actions`. */
  actions: readonly TransitionAction[];
  view: {
    misrouteFlags: readonly Pick<MisrouteFlagView, 'status' | 'domainLabel'>[];
    keptChecks?: readonly unknown[] | undefined;
    routing: Pick<RoutingPreview, 'determined' | 'pending' | 'routedDomains' | 'confirmation' | 'confirmationNeeded'> & { rows: readonly { domain: string; label: string; routed: boolean | null }[] };
    domains?: readonly Pick<DomainState, 'domain' | 'label' | 'state' | 'since'>[] | undefined;
  };
  submitterName: string;
  /** When the request entered this stage; only said for the stage where the requester has it. */
  stageSince?: string | undefined;
  /** The governance body chosen in the foot (the step that sends to governance only). */
  body?: string | undefined;
  /** The workflow's steps, to say whether a step can be undone. Absent: the step is taken as one that cannot. */
  transitions?: readonly Transition[] | undefined;
  now?: Date | undefined;
}

export interface DeskStep {
  /** `step`: a button that takes the step here. `link`: a link to the governance page. `waiting`: somebody else has it. `none`: over. */
  kind: 'step' | 'link' | 'waiting' | 'none';
  /** The one strong action; null when there is none. */
  action: TransitionAction | null;
  available: boolean;
  /** Said beside the button when it cannot be used, or who is awaited. One sentence; null when there is nothing to say. */
  sentence: string | null;
  /** What the step records, said beside the button while it is available. Null when it needs no words. */
  records: string | null;
  /** All the reasons it cannot be used, for a list behind a count. */
  reasons: string[];
  /** The step sends the request to a governance body: the foot asks which, first. */
  needsBody: boolean;
  /** The quiet steps of the foot, in this order: Request more information, Disqualify. */
  quiet: TransitionAction[];
  /** Every other step this person may take now: the corner box. */
  other: TransitionAction[];
}

const FORWARD = ['toGovernance', 'sendToDomains', 'startAssessment'] as const;
const QUIET = ['requestInfo', 'disqualify'] as const;
/** The steps of the corner box, first. Others follow in the server's order. */
const CORNER_FIRST = ['backToTriage', 'backToAssessment'] as const;
/** Steps that belong to other pages or to the requester. */
const NOT_HERE: readonly string[] = ['toGovernance', 'recordDecision', 'submit', 'withdraw', 'respondInfo'];

const join = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] as string}`);
const sentenceOf = (text: string): string => (/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

const none = (over: Partial<DeskStep> = {}): DeskStep => ({
  kind: 'none',
  action: null,
  available: false,
  sentence: null,
  records: null,
  reasons: [],
  needsBody: false,
  quiet: [],
  other: [],
  ...over,
});

export function deskStep(input: DeskStepInput): DeskStep {
  const { actions, view, now = new Date() } = input;
  const applies = (a: TransitionAction | undefined): a is TransitionAction => a !== undefined && a.code !== 'WRONG_STAGE';
  const find = (id: string): TransitionAction | undefined => actions.find((a) => a.transitionId === id);

  const strong = FORWARD.map(find).find(applies);
  const record = applies(find('recordDecision')) ? find('recordDecision') : undefined;
  const quiet = QUIET.map(find).filter(applies);
  const chosen = strong ?? record;
  const shown = new Set<string>([...quiet.map((a) => a.transitionId), ...(chosen ? [chosen.transitionId] : [])]);
  const listed = actions.filter((a) => a.allowed && !shown.has(a.transitionId) && !NOT_HERE.includes(a.transitionId));
  const rank = (a: TransitionAction): number => {
    const at = (CORNER_FIRST as readonly string[]).indexOf(a.transitionId);
    return at < 0 ? CORNER_FIRST.length : at;
  };
  const other = [...listed].sort((a, b) => rank(a) - rank(b));
  const common = { quiet, other };

  const openFlag = view.misrouteFlags.find((f) => f.status === 'open');
  const openDomains = (view.domains ?? []).filter((d) => d.state !== 'signedOff');

  if (strong) {
    const id = strong.transitionId;
    const reasons = [...strong.reasons];
    let sentence: string | null = null;
    let needsBody = false;
    // The coordinator's own work comes first and is said alone: the server's list of what the domains still owe is not more work for them.
    if ((view.keptChecks?.length ?? 0) > 0) {
      sentence = 'First, settle the answer above.';
      reasons.length = 0;
    } else if (openFlag) {
      sentence = `First, decide about ${openFlag.domainLabel}.`;
      reasons.length = 0;
    } else if (id === 'sendToDomains' && !view.routing.determined) {
      const next = view.routing.pending[0];
      sentence = next ? `First, decide about ${next.label}.` : 'First, decide who reviews it.';
      reasons.length = 0;
    } else if (id === 'sendToDomains' && view.routing.routedDomains.length === 0) {
      sentence = 'First, choose who reviews it.';
      reasons.length = 0;
    } else if (id === 'sendToDomains' && view.routing.confirmationNeeded !== false && view.routing.confirmation.state !== 'confirmed') {
      sentence = 'First, confirm the routing.';
      for (const r of view.routing.confirmation.reasons) if (!reasons.includes(r)) reasons.push(r);
    } else if (id === 'toGovernance' && openDomains.length > 0) {
      const oldest = openDomains.reduce((a, b) => (Date.parse(a.since) <= Date.parse(b.since) ? a : b));
      sentence = `Waiting for ${openNames(openDomains)}, ${daysWords(oldest.since, now)}.`;
      reasons.length = 0;
    } else if (!strong.allowed || strong.reasons.length > 0) {
      const [first, ...rest] = strong.reasons;
      sentence = first === undefined ? 'It cannot be taken yet.' : rest.length === 0 ? sentenceOf(first) : `${sentenceOf(first)} And ${rest.length} more.`;
    } else if (id === 'toGovernance') {
      needsBody = true;
      if (input.body === undefined) sentence = 'First, choose which body decides.';
    }
    const undoable = input.transitions?.find((t) => t.id === id)?.undoable === true;
    const cannotUndo = undoable ? '' : ' You cannot undo this.';
    let records: string | null = null;
    if (sentence === null) {
      if (id === 'sendToDomains') {
        // A domain that has signed off is kept and is not asked again.
        const signed = new Set((view.domains ?? []).filter((d) => d.state === 'signedOff').map((d) => d.domain));
        const routed = view.routing.rows.filter((r) => r.routed === true && !signed.has(r.domain)).map((r) => r.label);
        records = `Sends it to ${routed.length > 0 ? join(routed) : 'the IT domains'} today.${cannotUndo}`;
      } else if (id === 'toGovernance') records = `Goes to ${input.body as string} to decide.${cannotUndo}`;
      else if (id === 'startAssessment') records = `Starts the assessment.${undoable ? ' You can undo this until something else happens.' : ''}`;
    }
    return { kind: 'step', action: strong, available: sentence === null, sentence, records, reasons, needsBody, ...common };
  }

  if (record) {
    // Unmet answers of the decision form are asked for on the governance page: they do not mean this person is blocked.
    const reasons = record.code === 'REQUIREMENT_UNMET' ? [] : [...record.reasons];
    const sentence = openFlag
      ? `First, decide about ${openFlag.domainLabel}.`
      : !record.allowed && record.code !== 'REQUIREMENT_UNMET'
        ? reasons[0]
          ? sentenceOf(reasons[0])
          : 'It cannot be taken yet.'
        : null;
    return { kind: 'link', action: record, available: sentence === null, sentence, records: null, reasons, needsBody: false, ...common };
  }

  if (input.stageId === 'moreInfo') {
    const days = input.stageSince === undefined ? '' : `, ${daysWords(input.stageSince, now)}`;
    return none({ kind: 'waiting', sentence: `Waiting for ${input.submitterName}${days}.`, ...common });
  }
  return none(common);
}

export function useDeskStep(input: DeskStepInput): DeskStep {
  const { stageId, actions, view, submitterName, stageSince, body, transitions, now } = input;
  return useMemo(() => deskStep({ stageId, actions, view, submitterName, stageSince, body, transitions, now }), [stageId, actions, view, submitterName, stageSince, body, transitions, now]);
}
