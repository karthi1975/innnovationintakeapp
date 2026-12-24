/**
 * AppAddDomains: "Not needed. Add one:" and the domains it names (ARCH-all-screens screen 2, ADR-S6). Each not-needed domain is a toggle; one
 * or more chosen open ONE reason step in place, so several domains go with one reason. The sentence is built from the values that are sent and
 * is true for the stage: before the request is sent nobody is told; while the IT domains review, the review opens today and the requester
 * can read the reason. The part calls back to the page (`onAdd`); it does not call a server.
 *
 *   <AppAddDomains rows={routing.rows} canAdd={routing.canAdd ?? routing.canChange} reviewing={stageIsReview} requesterName="Sam Ortiz"
 *     step={step} onStep={setStep} describeError={describe} onAdd={(domains, reason) => addRouting({ domains, reason })}
 *     onDone={(text) => setDone(text)} />
 */
import { withEffect, type RoutingEffect, type RoutingWhatIf } from './routingEffect.ts';
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { density, media, textStyle } from '../../theme/density.ts';
import { brand } from '../../theme/colors.ts';
import { action, surface, text } from '../../theme/semantic.ts';
import { border, radius } from '../common/styles.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { AppReasonStep } from '../reviewer/AppReasonStep.tsx';
import { AppRouteSteps, stageTail } from './AppRouteSteps.tsx';
import { dayWords } from '../common/dates.ts';
import { NO_STEP, type RoutingStep } from './AppDomainRoutes.tsx';

/** "Legal", "Legal and Privacy", "Legal, Privacy and Data". */
export const joinNames = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] as string}`);

/** What adding says it records. `requester` is who can read the reason once the review is open. */
export function addSentence(names: readonly string[], reviewing: boolean, requester: string | undefined, effect?: RoutingEffect): string {
  const who = joinNames(names);
  return withEffect(
    reviewing
      ? `Adds ${who} and opens ${names.length > 1 ? 'their reviews' : 'the review'} today. ${requester ?? 'The requester'} can read your reason.`
      : `Adds ${who}. Nobody is told until you send it. Then ${requester ?? 'The requester'} can read your reason.`,
    effect,
  );
}

export interface AppAddDomainsProps {
  /** Who else joins or goes by the rule with a change (Project Management follows the count of other domains), named before the send. Absent: nothing is said. */
  whatIf?: RoutingWhatIf | undefined;
  rows: readonly RoutingDomainRow[];
  canAdd: boolean;
  /** A removal can be taken back (routing may be changed in this stage). Where it cannot (the IT domains are reviewing), a removed domain is offered as a plain add instead. Default true. */
  canChange?: boolean | undefined;
  /** The IT domains are reviewing: an add opens its review at once and the requester can read the reason. */
  reviewing: boolean;
  requesterName?: string | undefined;
  step: RoutingStep;
  onStep: (step: RoutingStep) => void;
  /** One call, with every chosen domain and the one reason. A rejection keeps the typed reason. */
  onAdd: (domains: string[], reason: string) => Promise<void>;
  /** Takes back a person's decision (the override or the hand decision) on a domain. Without it a removal cannot be taken back here. */
  onClear?: ((domain: string, kind: 'override' | 'manual', reason: string) => Promise<void>) | undefined;
  /** What was done, for the page's done note. */
  onDone?: ((text: string) => void) | undefined;
  describeError: (error: unknown) => string;
}

const useStyles = makeStyles({
  line: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  lead: { ...textStyle.body, color: text.muted, margin: 0 },
  toggles: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  why: { ...textStyle.small, color: text.muted, margin: 0 },
  whyList: { listStyleType: 'none', margin: 0, paddingLeft: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  removedRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, ...textStyle.body, color: text.muted, margin: 0 },
  // A domain that can be added: a plus. Chosen: a tick, a solid edge and a bolder name, so colour is never the only sign.
  toggle: {
    ...textStyle.body,
    display: 'inline-flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    minHeight: density.size.target,
    paddingLeft: density.gap.inline,
    paddingRight: density.pad.controlH,
    ...border('transparent', tokens.strokeWidthThin),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: 'transparent',
    color: action.quiet,
    cursor: 'pointer',
    textAlign: 'start',
    ':hover': { backgroundColor: surface.page, color: action.quietHover },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  chosen: { backgroundColor: surface.chosen, color: text.primary, fontWeight: tokens.fontWeightSemibold },
  title: { ...textStyle.heading, margin: 0 },
  // Nothing is needed yet: every domain to choose from, three to a row (two on a narrow screen).
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    maxWidth: density.width.measure,
    [media.wide]: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  },
});

function Mark({ chosen }: { chosen: boolean }) {
  return (
    <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden="true" focusable="false" data-mark={chosen ? 'tick' : 'plus'}>
      <path d={chosen ? 'M2 6.4l2.6 2.6L10 3.2' : 'M6 1.5v9M1.5 6h9'} fill="none" stroke="currentColor" strokeWidth={1.6} />
    </svg>
  );
}

export function AppAddDomains({ whatIf, rows, canAdd, canChange = true, reviewing, requesterName, step, onStep, onAdd, onClear, onDone, describeError }: AppAddDomainsProps) {
  const styles = useStyles();
  const allNot = rows.filter((r) => r.routed === false);
  // A domain a person took off looks different from one the rules did not need: it is named with who and when, and can be taken back.
  const byHand = (r: RoutingDomainRow) => (r.mode === 'manual' ? r.manualDecision : r.override);
  const removed = canChange ? allNot.filter((r) => byHand(r)?.routed === false) : [];
  const not = allNot.filter((r) => !removed.includes(r));
  if (allNot.length === 0) return null;
  const why = (r: RoutingDomainRow): string => (r.reason || r.computedReason) as string;
  const whyList =
    allNot.length === 0 ? null : (
      <AppDisclosure title="Why not the others?" quiet plain>
        <ul className={styles.whyList}>
          {allNot.map((r) => (
            <li key={r.domain} className={styles.why}>{`${r.label}: ${why(r)}`}</li>
          ))}
        </ul>
      </AppDisclosure>
    );
  if (!canAdd) return whyList;
  const needed = rows.some((r) => r.routed !== false);
  const chosen = step.kind === 'add' ? not.filter((r) => step.domains.includes(r.domain)) : [];
  const names = chosen.map((r) => r.label);
  const clearing = step.kind === 'clear' ? removed.find((r) => r.domain === step.domain) : undefined;
  const toggle = (domain: string): void => {
    const was = step.kind === 'add' ? step.domains : [];
    const next = was.includes(domain) ? was.filter((d) => d !== domain) : [...was, domain];
    onStep(next.length === 0 ? NO_STEP : { kind: 'add', domains: next });
  };
  return (
    <div className={styles.line}>
      {needed ? null : (
        <>
          <h2 className={styles.title}>Who should review it?</h2>
          <p className={styles.lead}>The answers need no IT domain. Add one, ask for more, or end it here.</p>
        </>
      )}
      {not.length === 0 ? null : (
        <div role="group" aria-label="Add an IT domain" className={mergeClasses(styles.toggles, !needed && styles.grid)}>
          {needed ? <p className={styles.lead}>Not needed. Add one:</p> : null}
          {not.map((r) => (
            <button key={r.domain} type="button" aria-pressed={chosen.includes(r)} className={mergeClasses(styles.toggle, chosen.includes(r) && styles.chosen)} onClick={() => toggle(r.domain)}>
              <Mark chosen={chosen.includes(r)} />
              {r.label}
            </button>
          ))}
        </div>
      )}
      {removed.map((r) => (
        <p key={r.domain} className={styles.removedRow}>
          <span>{`Removed by hand: ${r.label}, ${byHand(r)?.by ?? 'the coordinator'}${byHand(r)?.at ? `, ${dayWords(byHand(r)?.at as string)}` : ''}`}</span>
          {onClear && clearing === undefined ? (
            <AppButton data-opener={`takeback-${r.domain}`} variant="ghost" aria-label={`Take back the removal of ${r.label}\u2026`} onClick={() => onStep({ kind: 'clear', domain: r.domain })}>
              {'Take back\u2026'}
            </AppButton>
          ) : null}
        </p>
      ))}
      {clearing !== undefined && onClear ? (
        <AppRouteSteps
          row={clearing}
          deciding={null}
          clearing
          tail={stageTail(reviewing, requesterName)}
          effect={whatIf?.({ clear: [clearing.domain] })}
          describeError={describeError}
          onDecide={async () => {}}
          onClear={async (reason) => {
            await onClear(clearing.domain, clearing.mode === 'manual' ? 'manual' : 'override', reason);
            onStep(NO_STEP);
            onDone?.(`Took back the removal of ${clearing.label}.`);
          }}
          onCancel={() => onStep(NO_STEP)}
        />
      ) : null}
      {chosen.map((r) => (
        <p key={r.domain} className={styles.why}>{`${r.label} was not asked: ${r.reason || r.computedReason}`}</p>
      ))}
      <AppReasonStep
        open={chosen.length > 0}
        keepKey={`add:${step.kind === 'add' ? step.domains[0] : ''}`}
        label={names.length === 1 ? `Why should ${names[0]} review it?` : 'Why should they review it?'}
        sentence={addSentence(names, reviewing, requesterName, whatIf?.({ add: chosen.map((r) => r.domain) }))}
        button={names.length === 1 ? `Add ${names[0]}` : `Add ${names.length} IT domains`}
        unsavedName="reason"
        describeError={describeError}
        onConfirm={async (reason) => {
          await onAdd(
            chosen.map((r) => r.domain),
            reason,
          );
          onStep(NO_STEP);
          onDone?.(`Added ${joinNames(names)}.`);
        }}
        onCancel={() => onStep(NO_STEP)}
      />
      {whyList}
    </div>
  );
}
