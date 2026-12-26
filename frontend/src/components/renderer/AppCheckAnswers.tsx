/**
 * AppCheckAnswers: the last page of a `paged` form (DESIGN-intake-ux A2). Every answer in words with
 * a Change action; required answers still missing are listed and Send says why it is blocked. Send is the
 * one primary action, bottom-left, with Back and Save and finish later to its right (D-55).
 *
 * Where answers are changed in place (`CheckChangesProvider`, S27) this holds the other answers: one that already stands under an IT
 * domain is not repeated, a missing question that stands open on the page is gone to there, and the page starts at "Where it goes".
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useId, useImperativeHandle, useRef, type Ref } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad } from '../common/styles.ts';
import { ReloadFirst } from '../reviewer/ReloadFirst.tsx';
import { useCheckChanges } from '../routing/checkChangesContext.ts';
import { AppErrorSummary } from './AppErrorSummary.tsx';
import type { CheckRow, ErrorItem } from './types.ts';

export interface AppCheckAnswersProps {
  rows: readonly CheckRow[];
  missing: readonly ErrorItem[];
  /** A reason Send waits that is not a missing answer ("Confirm or change 3 suggested answers"). */
  holdReason?: string | undefined;
  /** It is not known whether an earlier Send was taken: Send waits until Reload was pressed. */
  reloadFirst?: boolean | undefined;
  phiWarning: boolean;
  onChange: (questionId: string) => void;
  onSend?: (() => void) | undefined;
  sendLabel?: string | undefined;
  onBack?: (() => void) | undefined;
  onSaveForLater?: (() => void) | undefined;
  headingRef?: Ref<HTMLHeadingElement>;
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  heading: { ...textStyle.heading },
  pending: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  pendingList: { margin: 0, paddingLeft: density.gap.page },
  list: { margin: 0, display: 'flex', flexDirection: 'column' },
  row: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr) auto',
    columnGap: density.gap.section,
    alignItems: 'center',
    ...pad(density.gap.tight, '0'),
    ...border(tokens.colorNeutralStroke2),
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
  },
  term: { fontWeight: tokens.fontWeightSemibold },
  value: { margin: 0, overflowWrap: 'anywhere' },
  note: { ...textStyle.small, display: 'block', color: tokens.colorNeutralForeground2 },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
});

export function AppCheckAnswers({
  rows: all,
  missing,
  holdReason,
  reloadFirst = false,
  phiWarning,
  onChange,
  onSend,
  sendLabel = 'Send',
  onBack,
  onSaveForLater,
  headingRef,
}: AppCheckAnswersProps) {
  const styles = useStyles();
  const changes = useCheckChanges();
  const rows = changes ? all.filter((r) => !changes.shown.has(r.questionId)) : all;
  const ownHeading = useRef<HTMLHeadingElement>(null);
  useImperativeHandle(headingRef, () => (changes?.heading() ?? ownHeading.current) as HTMLHeadingElement);
  const goTo = (id: string): void => {
    if (changes?.focusInPlace(id) !== true) onChange(id);
  };
  const waitId = useId();
  const blocked = reloadFirst || missing.length > 0 || holdReason !== undefined;
  const pending = rows.filter((r) => r.suggestionPending === true);
  const pendingId = useId();
  return (
    <div className={styles.root}>
      <h2 ref={ownHeading} tabIndex={-1} className={styles.heading}>
        {changes ? 'Your other answers' : 'Check your answers before sending'}
      </h2>
      <AppErrorSummary errors={missing} onSelect={goTo} withMessage />
      {pending.length > 0 ? (
        <section className={styles.pending} aria-labelledby={pendingId}>
          <strong id={pendingId}>{`${pending.length} AI ${pending.length === 1 ? 'suggestion is' : 'suggestions are'} still to check`}</strong>
          <ul className={styles.pendingList}>
            {pending.map((r) => (
              <li key={r.questionId}>
                {`${r.label} `}
                <AppButton variant="ghost" aria-label={`Check suggestion, ${r.label}`} onClick={() => onChange(r.questionId)}>
                  Check suggestion
                </AppButton>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <dl className={styles.list}>
        {rows.map((r) => (
          <div key={r.questionId} className={styles.row}>
            <dt className={styles.term}>{r.label}</dt>
            <dd className={styles.value}>
              {r.display}
              {r.note ? <span className={styles.note}>{r.note}</span> : null}
            </dd>
            <dd className={styles.value}>
              <AppButton variant="ghost" aria-label={`Change, ${r.label}`} onClick={() => onChange(r.questionId)}>
                Change
              </AppButton>
            </dd>
          </div>
        ))}
      </dl>
      {phiWarning ? <div>Check that nothing above identifies a patient.</div> : null}
      <div className={styles.actions}>
        <AppButton variant="primary" disabledFocusable={blocked} aria-describedby={reloadFirst ? waitId : undefined} onClick={blocked ? undefined : onSend}>
          {sendLabel}
        </AppButton>
        {onBack ? (
          <AppButton variant="secondary" onClick={onBack}>
            Back
          </AppButton>
        ) : null}
        {onSaveForLater ? (
          <AppButton variant="ghost" onClick={onSaveForLater}>
            Save and finish later
          </AppButton>
        ) : null}
        {reloadFirst ? (
          <span id={waitId}>
            <ReloadFirst />
          </span>
        ) : null}
        {!reloadFirst && holdReason !== undefined ? <span>{`${holdReason}. ${sendLabel} is unavailable until then.`}</span> : null}
        {!reloadFirst && missing.length > 0 ? (
          <span>{`${sendLabel} is unavailable until ${missing.length === 1 ? 'one question is' : `${missing.length} questions are`} ${missing.some((m) => m.reason === 'invalid') ? 'answered correctly' : 'answered'}.`}</span>
        ) : null}
      </div>
    </div>
  );
}
