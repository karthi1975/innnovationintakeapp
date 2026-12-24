/** The two steps that open in place under a row of `AppDomainRoutes`: decide (route, do not route, remove, add) and take back a decision or override. */
import type { RoutingDomainRow } from '@intake/shared/api/workspace';
import { withEffect, type RoutingEffect, type RoutingWhatIf } from './routingEffect.ts';
import { AppReasonStep } from '../reviewer/AppReasonStep.tsx';

export const stageTail = (reviewing: boolean, requester: string | undefined): string =>
  reviewing ? `${requester ?? 'The requester'} can read your reason.` : `Nobody is told until you send it. Then ${requester ?? 'The requester'} can read your reason.`;

/** Taking a change back is kept in the history for the intake team; the requester is not shown it (checked against what the server returns to them). */
const clearTail = (tail: string): string =>
  tail.startsWith('Nobody is told until you send it.') ? 'Nobody is told until you send it. Only the intake team can read your reason.' : 'Only the intake team can read your reason.';

export interface AppRouteStepsProps {
  row: RoutingDomainRow;
  /** Which way the open decide step goes; null when it is closed. */
  deciding: { routed: boolean } | null;
  clearing: boolean;
  tail: string;
  /** Who else joins or goes by the rule with this change, asked per way (decide in, decide out, clear). */
  whatIf?: RoutingWhatIf | undefined;
  /** Used where the caller has already asked (the add line's take back). */
  effect?: RoutingEffect | undefined;
  describeError: (error: unknown) => string;
  onDecide: (routed: boolean, reason: string) => Promise<void>;
  onClear: (reason: string) => Promise<void>;
  onCancel: () => void;
}

export function AppRouteSteps({ row: r, deciding, clearing, tail, whatIf, effect, describeError, onDecide, onClear, onCancel }: AppRouteStepsProps) {
  const manual = r.mode === 'manual';
  const noWay = deciding?.routed === false;
  return (
    <>
      <AppReasonStep
        open={deciding !== null}
        keepKey={`decide:${r.domain}:${noWay ? 'out' : 'in'}`}
        label={noWay ? `Why should ${r.label} not review it?` : `Why should ${r.label} review it?`}
        sentence={
          noWay
            ? withEffect(`${manual ? `Records that ${r.label} does not review this request.` : `Takes ${r.label} off this request.`} ${tail}`, whatIf?.({ remove: [r.domain] }))
            : withEffect(`${manual ? `Records that ${r.label} reviews this request.` : `Adds ${r.label}.`} ${tail}`, whatIf?.({ add: [r.domain] }))
        }
        button={manual ? (noWay ? `Do not route to ${r.label}` : `Route to ${r.label}`) : noWay ? `Remove ${r.label}` : `Add ${r.label}`}
        describeError={describeError}
        onConfirm={(reason) => onDecide(deciding?.routed ?? false, reason)}
        onCancel={onCancel}
      />
      <AppReasonStep
        open={clearing}
        keepKey={`clear:${r.domain}`}
        label={manual ? 'Why are you removing it?' : 'Why are you going back to the rule?'}
        sentence={withEffect(
          `${manual ? `${r.label} goes back to waiting for your decision.` : `${r.label} goes back to what the rule says.`} ${clearTail(tail)}`,
          effect ?? whatIf?.({ clear: [r.domain] }),
        )}
        button={manual ? `Remove decision for ${r.label}` : `Back to the rule for ${r.label}`}
        describeError={describeError}
        onConfirm={onClear}
        onCancel={onCancel}
      />
    </>
  );
}
