/**
 * AppDoorChecklist: what an IT domain needs on a request, one line each (ARCH-door-requirements section 10).
 * Every state is in words plus an icon, never colour alone. A requirement that is not open yet, not needed or
 * waived is listed with its reason, so nothing is hidden. What the person may not do says why, in the server's
 * words. The work itself (questions, the outside form, the document) is supplied by the page through `renderWork`,
 * so a review page can reuse this list with its own work area. A required document's slot is shown in the item itself,
 * not behind a disclosure: adding the file is the whole task.
 * HCI: Perceptibility, Discoverability, Constraints, Learned helplessness, Equity.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkCircle16Regular, Circle16Regular, Clock16Regular, Info16Regular, Subtract16Regular, Warning16Regular } from '@fluentui/react-icons';
import type { DoorActionName, DoorRequirementView } from '@intake/shared/api/doors';
import type { RequirementState } from '@intake/shared/engine/doors/index';
import type { ReactElement, ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppDisclosure, AppMessageBar } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { formatWhen } from '../submission/format.ts';
import { AppSampleSetup } from './AppSampleSetup.tsx';
import { KIND_WORDS, STATE_WORDS, whyNot } from './doorWords.ts';

export interface AppDoorChecklistProps {
  requirements: readonly DoorRequirementView[];
  /** The reference (or title) of the request; the waive button names it. */
  requestName: string;
  /** The work area of one requirement. Shown inside the item while the requirement can be worked on. */
  renderWork?: ((r: DoorRequirementView) => ReactNode) | undefined;
  /** Waive or undo a waiver. Shown only where the server says the person may. */
  onWaive?: ((r: DoorRequirementView, mode: 'waive' | 'unwaive') => void) | undefined;
  /** Why a sign-off or step is blocked by these requirements, in words ("Security sign-off needs: HECVAT attached"). */
  blockedReasons?: readonly string[] | undefined;
  /** Level of each requirement's name; pick the one that fits the page outline. */
  headingLevel?: 2 | 3 | 4 | undefined;
}

const ICONS: Record<RequirementState, ReactElement> = {
  inactive: <Subtract16Regular aria-hidden />,
  notApplicable: <Subtract16Regular aria-hidden />,
  mayApply: <Info16Regular aria-hidden />,
  notOpenYet: <Clock16Regular aria-hidden />,
  notStarted: <Circle16Regular aria-hidden />,
  inProgress: <Clock16Regular aria-hidden />,
  complete: <CheckmarkCircle16Regular aria-hidden />,
  outOfDate: <Warning16Regular aria-hidden />,
  waived: <Subtract16Regular aria-hidden />,
};

/** The states where there is work to do now. */
const WORKABLE: ReadonlySet<RequirementState> = new Set(['mayApply', 'notStarted', 'inProgress', 'complete', 'outOfDate']);

const BLOCKING_VERBS: Partial<Record<DoorActionName, string>> = {
  saveAnswers: 'save these answers',
  updateExternalForm: 'update the form status',
  issue: 'issue the document',
};

const useStyles = makeStyles({
  list: {
    margin: 0,
    paddingLeft: 0,
    listStyleType: 'none',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...textStyle.body,
  },
  item: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: brand.white,
  },
  head: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  name: { margin: 0, ...textStyle.labelDense },
  kind: { ...textStyle.small, color: brand.slateGray },
  muted: { color: brand.slateGray },
  purpose: { margin: 0, color: brand.slateGray },
  line: { margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    columnGap: density.gap.inline,
    rowGap: density.gap.inline,
  },
  work: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    minWidth: 0,
    paddingTop: density.gap.inline,
  },
});

export function AppDoorChecklist({ requirements, requestName, renderWork, onWaive, blockedReasons = [], headingLevel = 2 }: AppDoorChecklistProps) {
  const styles = useStyles();
  const Heading = `h${headingLevel}` as const;
  if (requirements.length === 0) return <p className={styles.muted}>No IT domain needs anything from this request.</p>;
  return (
    <div>
      {blockedReasons.length > 0 ? (
        <div role="status">
          <AppMessageBar intent="warning" title="Not ready yet">
            {blockedReasons.join(' ')}
          </AppMessageBar>
        </div>
      ) : null}
      <ul className={styles.list} aria-label="What the IT domains need">
        {requirements.map((r) => {
          const word = STATE_WORDS[r.state];
          const workable = WORKABLE.has(r.state) && renderWork !== undefined;
          const blocked = (Object.keys(BLOCKING_VERBS) as DoorActionName[]).flatMap((name) => {
            const why = whyNot(name, r.actions[name]);
            return why ? [{ name, why }] : [];
          });
          const waive = r.actions.waive?.allowed === true && r.state !== 'waived';
          const unwaive = r.actions.unwaive?.allowed === true && r.state === 'waived';
          return (
            <li key={r.requirementId} className={styles.item} aria-label={r.label}>
              <div className={styles.head}>
                <Heading className={styles.name}>{r.label}</Heading>
                <AppBadge variant={word.variant} icon={ICONS[r.state]}>
                  {word.label}
                </AppBadge>
                <span className={styles.kind}>{KIND_WORDS[r.kind]}</span>
              </div>
              {r.sampleSetup === true ? <AppSampleSetup openQuestions={r.openQuestions} /> : null}
              {r.reason ? <p className={styles.line}>{r.reason}</p> : null}
              <p className={styles.purpose}>{r.purpose}</p>
              {r.waiver ? <p className={styles.line}>{`Waived by ${r.waiver.by}, ${formatWhen(r.waiver.at)}: “${r.waiver.reason}”`}</p> : null}
              {r.recordedElsewhere ? <p className={styles.line}>{`Kept outside the app: ${r.recordedElsewhere.location}. Reason: “${r.recordedElsewhere.reason}”`}</p> : null}
              {blocked.length > 0 ? (
                <p className={styles.muted}>{`You cannot ${blocked.map((b) => BLOCKING_VERBS[b.name]).join(' or ')} now. ${[...new Set(blocked.map((b) => b.why))].join(' ')}`}</p>
              ) : null}
              {waive || unwaive ? (
                <div className={styles.actions}>
                  <AppButton variant="ghost" aria-label={`${waive ? 'Waive' : 'Undo the waiver of'} ${r.label}`} onClick={() => onWaive?.(r, waive ? 'waive' : 'unwaive')}>
                    {waive ? 'Waive…' : 'Undo waiver…'}
                  </AppButton>
                </div>
              ) : null}
              {workable && r.kind === 'requiredDocument' ? <div className={styles.work}>{renderWork(r)}</div> : null}
              {workable && r.kind !== 'requiredDocument' ? (
                <AppDisclosure title={`Work on ${r.label}`} defaultOpen={r.state !== 'complete'}>
                  <div className={styles.work}>{renderWork(r)}</div>
                </AppDisclosure>
              ) : null}
              <span className={styles.kind}>{`For ${requestName}`}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
