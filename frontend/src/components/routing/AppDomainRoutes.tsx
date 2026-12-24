/**
 * AppDomainRoutes: the IT domains this request needs, each with its name (press it: why, who has it, what it said), its state, the reason
 * in pressable words, and the steps the coordinator may take, in place (ARCH-all-screens screen 2, ADR-S6).
 *
 * - Before the request is sent a domain is "Not sent yet"; after, it says its state. A flagged one says "Says it is not for them".
 * - A press on a reason goes to the page (`onReason`, which marks the answer in the request pane) or, in one column, opens the words under
 *   the line (`wordsUnder`).
 * - Remove, Route to, Do not route to, and taking back an override or decision each open ONE reason step in place. The sentence is built
 *   from the values that are sent, and is true for the stage. The page holds `step`, so only one step is ever open.
 * - Every row is an `AppMovingRow`: the page moves rows only for the person's own step, with `useOwnAction`.
 * The part calls back to the page; it calls no server, and a failed callback keeps the typed reason.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { DomainState, RoutingDomainRow } from '@intake/shared/api/workspace';
import type { DomainDeciders } from '@intake/shared/engine/routing/index';
import { density, media, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import {
  AppDomainName,
  decisionOf,
  ReasonWords,
  staffFactsOf,
  useOpenerFocus,
  useReasonPress,
  type ReasonPress,
} from '../domainFacts/index.ts';
import { AppMovingRow } from '../motion/index.ts';
import { AppStateMark } from '../progress/AppStateMark.tsx';
import { domainWord } from '../progress/stateWords.ts';
import { AppAiAddedReason } from './AppAiAddedNote.tsx';
import { AppRouteReasons } from './AppRouteReasons.tsx';
import type { RoutingWhatIf } from './routingEffect.ts';
import { AppRouteSteps, stageTail } from './AppRouteSteps.tsx';

export type RoutingStep =
  | { kind: 'none' }
  | { kind: 'settle'; domains: readonly string[] }
  | { kind: 'flag'; flagId: string; resolution: 'keep' | 'remove' }
  | { kind: 'add'; domains: readonly string[] }
  | { kind: 'decide'; domain: string; routed: boolean }
  | { kind: 'clear'; domain: string };
export const NO_STEP: RoutingStep = { kind: 'none' };

export interface AppDomainRoutesProps extends ReasonPress {
  rows: readonly RoutingDomainRow[];
  /** From `decidingAnswers`: why each rule-routed domain is routed. */
  deciders: readonly DomainDeciders[];
  /** The server's states, once the request is sent. */
  states?: readonly DomainState[] | undefined;
  /** The request has gone to the IT domains. Before that, a domain is "Not sent yet". */
  sent: boolean;
  /** The IT domains are reviewing: a change is read by the requester. */
  reviewing: boolean;
  requesterName?: string | undefined;
  canChange: boolean;
  /** Said once when `canChange` is false ("The IT domains are reviewing it."). */
  blockedReason?: string | undefined;
  /** Domains with an open flag: their steps wait for the settle box. */
  flagged: ReadonlySet<string>;
  now?: Date | undefined;
  step: RoutingStep;
  onStep: (step: RoutingStep) => void;
  onDecide: (domain: string, kind: 'override' | 'manual', routed: boolean, reason: string) => Promise<void>;
  /** Who else joins or goes by the rule with a change, said in the step's sentence before it is sent. */
  whatIf?: RoutingWhatIf | undefined;
  onClear: (domain: string, kind: 'override' | 'manual', reason: string) => Promise<void>;
  onDone?: ((text: string) => void) | undefined;
  describeError: (error: unknown) => string;
}

const useStyles = makeStyles({
  list: {
    listStyleType: 'none',
    margin: 0,
    paddingTop: density.gap.field,
    paddingRight: 0,
    paddingBottom: 0,
    paddingLeft: 0,
    display: 'flex',
    flexDirection: 'column',
    // Inside a row the lines stand close; between two rows there is a clear gap.
    rowGap: density.gap.section,
  },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  // One line where it fits: mark, name, state, then the reasons (and a quiet Remove at the end). Narrow: mark, then everything under the name.
  line: {
    display: 'grid',
    gridTemplateColumns: `${tokens.spacingHorizontalL} minmax(0, 1fr)`,
    columnGap: density.gap.inline,
    alignItems: 'center',
    // About 34 px a row in every stage, so five domains read at one look.
    [media.wide]: {
      gridTemplateColumns: `${tokens.spacingHorizontalL} ${density.width.term} ${density.width.term} minmax(0, 1fr)`,
      minHeight: `calc(${density.size.control} + ${tokens.strokeWidthThick})`,
    },
  },
  mark: { display: 'flex', alignItems: 'center' },
  name: { ...textStyle.body, minWidth: 0 },
  state: { ...textStyle.small, color: text.muted, gridColumnStart: 2, [media.wide]: { gridColumnStart: 'auto' } },
  // The reasons' column: the reasons wrap under each other beside the quiet Remove, which keeps the end of the first line.
  reasons: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    rowGap: density.gap.tight,
    gridColumnStart: 2,
    minWidth: 0,
    [media.wide]: { gridColumnStart: 'auto' },
  },
  buttons: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  quiet: { fontWeight: tokens.fontWeightRegular, whiteSpace: 'nowrap' },
  blocked: { paddingTop: density.gap.section },
  muted: { ...textStyle.small, color: text.muted, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

const rank = (r: RoutingDomainRow): number => (r.routed === null ? 0 : 1);

export function AppDomainRoutes(props: AppDomainRoutesProps) {
  const styles = useStyles();
  const {
    rows,
    deciders,
    states,
    sent,
    reviewing,
    requesterName,
    canChange,
    blockedReason,
    flagged,
    now = new Date(),
    step,
    onStep,
    onDecide,
    onClear,
    whatIf,
    onDone,
    describeError,
  } = props;
  const press = useReasonPress(props);
  const opener = useOpenerFocus(step.kind === 'decide' || step.kind === 'clear');
  const open = (key: string, next: RoutingStep): void => {
    opener.mark(key);
    onStep(next);
  };
  const shown = [...rows].filter((r) => r.routed !== false).sort((a, b) => rank(a) - rank(b));
  if (shown.length === 0) return null;
  const done = (words: string): void => (onStep(NO_STEP), onDone?.(words));
  return (
    <>
      <ul className={styles.list} aria-label="IT domains">
        {shown.map((r) => {
          const decider = deciders.find((d) => d.domain === r.domain);
          const decision = decisionOf(r);
          const kind = r.mode === 'manual' ? 'manual' : 'override';
          const aiAdded = decision?.source === 'ai' && r.routed === true;
          const isFlagged = flagged.has(r.domain);
          const server = sent ? states?.find((s) => s.domain === r.domain) : undefined;
          const state = server === undefined ? undefined : isFlagged ? { ...server, flagged: true as const } : server;
          const facts = staffFactsOf(r, decider, state, undefined);
          const word =
            r.routed === null
              ? r.mode === 'manual'
                ? 'Needs your decision'
                : `Cannot be decided yet.${r.missingFacts.length > 0 ? ` Waiting for: ${r.missingFacts.join('; ')}.` : ''}`
              : isFlagged
                ? 'Says it is not for them'
                : state === undefined
                  ? 'Not sent yet'
                  : !reviewing && state.state !== 'signedOff'
                    ? ''
                    : domainWord(state, { now });
          const why = facts.why;
          const onReason = press.handler(r.domain);
          const mayAct = canChange && !isFlagged;
          const decideOpen = step.kind === 'decide' && step.domain === r.domain ? step : null;
          const clearOpen = step.kind === 'clear' && step.domain === r.domain;
          const quiet = mayAct && decideOpen === null && !clearOpen;
          return (
            <AppMovingRow key={r.domain} id={r.domain}>
              <li className={styles.row}>
                <div data-row-line="" className={styles.line}>
                  <span className={styles.mark}>
                    <AppStateMark state={state?.state ?? 'waiting'} flagged={isFlagged} />
                  </span>
                  <span className={styles.name}>
                    <AppDomainName
                      facts={{ ...facts, ...(isFlagged ? { state: { ...facts.state, flagged: true as const } } : {}) }}
                      now={now}
                      onReason={onReason}
                    />
                  </span>
                  <span className={styles.state}>{word}</span>
                  <span className={styles.reasons}>
                    <AppRouteReasons why={why} onReason={onReason} />
                    <span className={styles.buttons}>
                      {quiet && r.mode !== 'manual' && r.routed === true ? (
                        <AppButton
                          data-opener={`remove-${r.domain}`}
                          variant="ghost"
                          className={styles.quiet}
                          aria-label={`Remove ${r.label}\u2026`}
                          onClick={() => open(`remove-${r.domain}`, { kind: 'decide', domain: r.domain, routed: false })}
                        >
                          {'Remove\u2026'}
                        </AppButton>
                      ) : null}
                      {quiet && decision !== undefined && !aiAdded ? (
                        <AppButton
                          data-opener={`clear-${r.domain}`}
                          variant="ghost"
                          className={styles.quiet}
                          aria-label={`${kind === 'manual' ? 'Remove decision for' : 'Back to the rule for'} ${r.label}\u2026`}
                          onClick={() => open(`clear-${r.domain}`, { kind: 'clear', domain: r.domain })}
                        >
                          {kind === 'manual' ? 'Remove decision\u2026' : 'Back to the rule\u2026'}
                        </AppButton>
                      ) : null}
                    </span>
                  </span>
                </div>
                {r.mode === 'manual' && r.notice ? <p className={styles.muted}>{r.notice}</p> : null}
                {aiAdded && decision?.ai ? (
                  <AppDisclosure title="Why">
                    <AppAiAddedReason evidence={decision.ai.evidence} inference={decision.ai.inference} criterionShort={decision.ai.criterionShort} />
                    {canChange ? null : <p className={styles.muted}>To take it off, the domain flags it as misrouted.</p>}
                  </AppDisclosure>
                ) : null}
                <ReasonWords words={press.shown?.key === r.domain ? press.shown.words : undefined} />
                {quiet && r.mode === 'manual' ? (
                  <div className={styles.actions}>
                    <AppButton
                      data-opener={`route-${r.domain}`}
                      variant="secondary"
                      onClick={() => open(`route-${r.domain}`, { kind: 'decide', domain: r.domain, routed: true })}
                    >{`Route to ${r.label}\u2026`}</AppButton>
                    <AppButton
                      data-opener={`not-${r.domain}`}
                      variant="secondary"
                      onClick={() => open(`not-${r.domain}`, { kind: 'decide', domain: r.domain, routed: false })}
                    >{`Do not route to ${r.label}\u2026`}</AppButton>
                  </div>
                ) : null}
                <AppRouteSteps
                  row={r}
                  deciding={decideOpen}
                  clearing={clearOpen}
                  tail={stageTail(reviewing, requesterName)}
                  whatIf={whatIf}
                  describeError={describeError}
                  onDecide={async (routed, reason) => {
                    await onDecide(r.domain, kind, routed, reason);
                    done(
                      kind === 'manual'
                        ? `Recorded: ${r.label} ${routed ? 'reviews' : 'does not review'} this request.`
                        : `${routed ? 'Added' : 'Removed'} ${r.label}.`,
                    );
                  }}
                  onClear={async (reason) => {
                    await onClear(r.domain, kind, reason);
                    done(kind === 'manual' ? `Removed the decision for ${r.label}.` : `${r.label} is back to what the rule says.`);
                  }}
                  onCancel={() => onStep(NO_STEP)}
                />
              </li>
            </AppMovingRow>
          );
        })}
      </ul>
      {!canChange && blockedReason ? <p className={mergeClasses(styles.muted, styles.blocked)}>{blockedReason}</p> : null}
    </>
  );
}
