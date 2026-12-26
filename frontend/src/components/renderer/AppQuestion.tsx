/**
 * AppQuestion: one question, rendered through the field registry. It adds the shared states around
 * the control and never decides how a field type looks (that is the registry's job):
 *   empty | suggested by AI | edited | error | read-only | carried forward (to confirm / confirmed /
 *   source changed) | newly revealed.
 * Every state has a text marker; colour and icon only reinforce it (Equity).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered, isCannotAnswer, isFollowUpId } from '@intake/shared/engine/answers/index';
import type { ReactNode } from 'react';
import { AppBadge, AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { FieldAsideContext } from '../fields/AppFieldFrame.tsx';
import { HeldWhileReadOnly, useFieldsReadOnly } from '../fields/readOnly.tsx';
import { CANNOT_ANSWER_TEXT, formatAnswer, FIELD_REGISTRY } from '../fields/registry.ts';
import { CANNOT_ANSWER } from '../submission/followUps.ts';
import { AI_ACCEPTED_NOTE, AI_EDITED_NOTE } from './aiNotes.ts';
import type { QuestionMeta } from './types.ts';

export interface AppQuestionProps {
  question: Question;
  value: AnswerValue | undefined;
  required: boolean;
  error?: string | undefined;
  meta?: QuestionMeta | undefined;
  /** Set when this question was revealed by an answer. The text says why. */
  revealedReason?: string | undefined;
  phiWarning: boolean;
  anchorId?: string | undefined;
  onChange: (value: AnswerValue | undefined) => void;
  onBlur?: (() => void) | undefined;
  /** The person confirmed the carried-forward value. */
  onConfirmCarried?: ((value: AnswerValue) => void) | undefined;
  /** T20 fills this with the suggestion card. Without it, a plain "Suggested by AI, not saved" note shows. */
  suggestionSlot?: ReactNode;
  /** A line or a control under the field that belongs to this question (the staff form says who can see the answer). */
  footer?: ReactNode;
}

const useStyles = makeStyles({
  aside: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXS,
    backgroundColor: tokens.colorNeutralBackground3,
    ...border(tokens.colorNeutralStroke2),
    ...radius(tokens.borderRadiusMedium),
    ...pad(tokens.spacingVerticalS, tokens.spacingHorizontalM),
    fontSize: tokens.fontSizeBase300,
  },
  strong: { fontWeight: tokens.fontWeightSemibold },
  readOnly: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXS },
  readOnlyValue: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { fontSize: tokens.fontSizeBase200, color: tokens.colorNeutralForeground2 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: tokens.spacingHorizontalS },
});

export function AppQuestion({
  question,
  value,
  required,
  error,
  meta,
  revealedReason,
  phiWarning,
  anchorId,
  onChange: change,
  onBlur,
  onConfirmCarried,
  suggestionSlot,
  footer,
}: AppQuestionProps) {
  const styles = useStyles();
  const { Control } = FIELD_REGISTRY[question.type];
  // A choice (radio, checkbox) has no read-only state of its own in the browser: its press is not taken, so it keeps its answer.
  const readOnly = useFieldsReadOnly();
  const onChange = (v: AnswerValue | undefined): void => (readOnly ? undefined : change(v));

  if (meta?.readOnly) {
    const text = formatAnswer(question, value);
    return (
      <div className={styles.readOnly} id={anchorId} data-question-id={question.id}>
        <span className={styles.strong}>{question.label}</span>
        <div data-field-control="">
          <div className={styles.readOnlyValue} tabIndex={0}>
            {text || 'Not answered'}
          </div>
        </div>
        <span className={styles.small}>{`Read-only. ${meta.readOnly.reason}`}</span>
      </div>
    );
  }

  // A question the analyst sent (a follow-up) may be answered with "I can't answer this" instead of an answer.
  const followUp = isFollowUpId(question.id);
  if (followUp && isCannotAnswer(value)) {
    return (
      <div className={styles.readOnly} id={anchorId} data-question-id={question.id}>
        <span className={styles.strong}>{question.label}</span>
        {question.caption ? <span className={styles.small}>{question.caption}</span> : null}
        <div data-field-control="">
          <div className={styles.readOnlyValue} tabIndex={0}>{`You said: ${CANNOT_ANSWER_TEXT}.`}</div>
        </div>
        <div>
          <AppButton variant="secondary" disabledFocusable={readOnly} onClick={() => onChange(undefined)}>
            Answer it instead
          </AppButton>
        </div>
      </div>
    );
  }
  const answered = isAnswered(value);
  const carried = meta?.carried;
  const markers: ReactNode[] = [];
  if (revealedReason !== undefined) {
    markers.push(
      <div key="new" className={styles.row}>
        <AppBadge variant="info">New question</AppBadge>
        <span>{revealedReason}</span>
      </div>,
    );
  }
  if (meta?.suggestion && !answered) markers.push(<div key="sug">Suggested by AI, not saved.</div>);
  if (answered && meta?.origin === 'ai') markers.push(<div key="ai">{meta.originLabel ?? AI_ACCEPTED_NOTE}</div>);
  if (answered && meta?.origin === 'aiEdited') markers.push(<div key="ai">{meta.originLabel ?? AI_EDITED_NOTE}</div>);
  if (answered && meta?.origin === 'carried' && carried?.status !== 'confirmed') markers.push(<div key="ref">Refined from the earlier answer.</div>);
  if (carried?.status === 'confirmed') markers.push(<div key="cf">{`Carried forward from your earlier answer. ${carried.note}`}</div>);
  if (carried?.status === 'sourceChanged') markers.push(<div key="cs">{carried.note}</div>);

  // A suggestion is shown whenever the page keeps one (the one-screen AI page keeps it beside an answer the person already typed).
  const showSuggestion = Boolean(meta?.suggestion);
  const suggested = carried?.status === 'suggested' ? carried.suggested : undefined;
  const aside: ReactNode =
    showSuggestion || suggested !== undefined ? (
      <>
        {showSuggestion
          ? (suggestionSlot && <HeldWhileReadOnly label={`Suggestion for: ${question.label}`}>{suggestionSlot}</HeldWhileReadOnly>) || (
              <div className={styles.aside}>
                <span className={styles.strong}>Suggested by AI, not saved</span>
                <span>{meta?.suggestion?.text}</span>
              </div>
            )
          : null}
        {suggested !== undefined ? (
          <div className={styles.aside} role="group" aria-label={`Carried forward, to confirm: ${question.label}`}>
            <span className={styles.strong}>Carried forward, to confirm</span>
            <span>{`From your earlier answer: ${formatAnswer(question, suggested)}`}</span>
            <span className={styles.small}>{`${carried?.note ?? ''} It does not count as your answer until you confirm it.`}</span>
            <div>
              <AppButton variant="secondary" disabledFocusable={readOnly} onClick={() => onConfirmCarried?.(suggested)}>
                Confirm this answer
              </AppButton>
            </div>
          </div>
        ) : null}
      </>
    ) : null;

  return (
    <>
      <FieldAsideContext.Provider value={aside}>
        <Control
          question={question}
          value={value}
          required={required}
          error={error}
          phiWarning={phiWarning}
          status={markers.length > 0 ? <>{markers}</> : undefined}
          anchorId={anchorId}
          onChange={onChange}
          onBlur={onBlur}
        />
      </FieldAsideContext.Provider>
      {followUp ? (
        <div>
          <AppButton variant="secondary" disabledFocusable={readOnly} onClick={() => onChange(CANNOT_ANSWER)}>
            {CANNOT_ANSWER_TEXT}
          </AppButton>
        </div>
      ) : null}
      {footer}
    </>
  );
}
