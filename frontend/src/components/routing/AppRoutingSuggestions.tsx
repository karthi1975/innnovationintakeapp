/**
 * AppRoutingSuggestions: "Review what we understood" (ARCH-intelligent-routing 3.8 steps 4 and 6, 6.0; IR-10).
 * The requester may press "Suggest answers from my description". AI then proposes an answer for each routing
 * question, and this block lists every one with the question, the suggested answer and the words of the requester's
 * own description it rests on, or "Not stated in your description" when it found nothing (shown as Unsure, which
 * sends the request to the team to check). Each is decided one at a time: Confirm, or Change. There is no
 * "Accept all", nothing is written until the requester acts, and Send waits until every one is decided (the check
 * page says "Confirm or change N suggested answers"). The routing summary reads only answers that were confirmed or changed.
 * When AI fails, the block says why and offers Try again and "Answer the questions myself"; the questions below
 * were on screen the whole time and stay answerable by hand.
 * A suggestion is never an answer that removes an IT domain: when the words may mean one (for example "No artificial
 * intelligence is involved"), the suggested answer is Unsure and the item says what the words may mean, in a sentence, with
 * a "Choose <answer>" button beside Confirm and Change. Choosing records the requester's own answer (as Change does).
 * HCI: Perceptibility (every state is a word, never colour alone), Tolerance (Change on a confirmed answer),
 * Feedback (a polite count that follows each decision), Learned helplessness (a failure names its next step),
 * automation bias (Confirm is never focused on arrival; the evidence sits beside the answer).
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import { isAnswered } from '@intake/shared/engine/answers/index';
import type { AnswerValue } from '@intake/shared/definitions/types';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { useAiJob, useRequestPrefill } from '../../hooks/queries/useAiPrefill.ts';
import { aiFailureCause } from '../../services/aiService.ts';
import { brand, statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { useFieldsReadOnly } from '../fields/readOnly.tsx';
import { formatAnswer } from '../fields/registry.ts';
import { AppQuestion } from '../renderer/AppQuestion.tsx';
import { AppAiTaskStatus, type AppAiTaskState } from '../submission/AppAiTaskStatus.tsx';
import { RoutingReviewContext, type RoutingReview, type RoutingReviewItem } from './RoutingReviewContext.ts';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...border(tokens.colorNeutralStroke2),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  heading: { ...textStyle.heading, margin: 0, display: 'flex', alignItems: 'center', columnGap: density.gap.tight },
  lead: { margin: 0 },
  muted: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  item: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    outlineStyle: 'none',
    ...border(tokens.colorNeutralStroke2),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  itemPending: { backgroundColor: statusTint.info.background, color: statusTint.info.foreground, ...border(statusTint.info.border) },
  question: { margin: 0, fontWeight: tokens.fontWeightSemibold },
  line: { margin: 0, overflowWrap: 'anywhere' },
  quote: { ...textStyle.small, margin: 0, overflowWrap: 'anywhere' },
  answer: { fontWeight: tokens.fontWeightSemibold },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
});

const countText = (n: number): string => `${n} suggested ${n === 1 ? 'answer' : 'answers'}`;

/** The block. It shows nothing when the form has no routing questions (the context is absent). */
export function AppRoutingSuggestions() {
  const review = useContext(RoutingReviewContext);
  return review ? <Block review={review} /> : null;
}

function Block({ review }: { review: RoutingReview }) {
  const styles = useStyles();
  const uid = useId();
  const readOnly = useFieldsReadOnly();
  const { items, pending, narrative, submissionId } = review;
  const request = useRequestPrefill(submissionId);
  const [jobId, setJobId] = useState<string | undefined>(undefined);
  const job = useAiJob(submissionId, jobId);
  const [saveProblem, setSaveProblem] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<AnswerValue | undefined>(undefined);
  const focusRef = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const setFocusId = (id: string): void => {
    focusRef.current = id;
    setFocusTick((t) => t + 1);
  };
  const itemRefs = useRef(new Map<string, HTMLLIElement | null>());

  // After a decision the Confirm or Change button is gone: focus goes to the item, which now says what happened.
  useEffect(() => {
    const id = focusRef.current;
    if (id === null) return;
    focusRef.current = null;
    itemRefs.current.get(id)?.focus({ preventScroll: true });
  }, [focusTick]);

  const hasText = narrative.trim().length > 0;
  const task: AppAiTaskState = request.isPending
    ? { state: 'working' }
    : request.isError
      ? { state: 'failed', cause: aiFailureCause(request.error) }
      : jobId === undefined
        ? { state: 'notStarted' }
        : job.data?.state === 'failed'
          ? { state: 'failed', cause: job.data.cause }
          : job.data?.state === 'done'
            ? { state: 'done', count: pending, found: items.length }
            : { state: 'working' };
  const busy = task.state === 'working';

  const suggest = async (): Promise<void> => {
    setSaveProblem(false);
    setJobId(undefined);
    request.reset();
    if (!(await review.saveFirst())) {
      setSaveProblem(true);
      return;
    }
    request.mutate(narrative, { onSuccess: (r) => setJobId(r.jobId) });
  };
  const answerMyself = (): void => {
    setJobId(undefined);
    request.reset();
  };

  const open = (item: RoutingReviewItem): void => {
    setDraft(item.answer ?? undefined);
    setEditing(item.question.id);
  };
  const confirm = async (item: RoutingReviewItem): Promise<void> => {
    await review.confirm(item);
    setFocusId(item.question.id);
  };
  const choose = async (item: RoutingReviewItem, value: AnswerValue): Promise<void> => {
    await review.change(item, value);
    setEditing(null);
    setFocusId(item.question.id);
  };
  const save = async (item: RoutingReviewItem): Promise<void> => {
    if (!isAnswered(draft) || draft === undefined) return;
    await review.change(item, draft);
    setEditing(null);
    setFocusId(item.question.id);
  };

  const again = items.length > 0;
  const suggestLabel = again ? 'Suggest answers again' : 'Suggest answers from my description';
  const heading = again ? 'Review what we understood' : 'Suggested answers (optional)';
  const status =
    items.length === 0
      ? ''
      : pending > 0
        ? `${countText(pending)} to confirm or change.`
        : `All ${countText(items.length)} checked.`;

  return (
    <section aria-labelledby={`${uid}-title`} className={styles.root}>
      <h2 id={`${uid}-title`} className={styles.heading}>
        <Sparkle16Regular aria-hidden />
        <span>{heading}</span>
      </h2>
      <p className={styles.lead}>
        {again
          ? 'AI read your description and suggests an answer to each question below. Check each one: nothing is filled in until you confirm it or change it.'
          : 'AI can read your description and suggest answers to the questions about your request. Nothing is filled in until you confirm each one. You can also just answer the questions yourself.'}
      </p>
      <div className={styles.actions}>
        <AppButton variant="secondary" disabledFocusable={!hasText || busy || readOnly} aria-describedby={`${uid}-note`} onClick={() => void suggest()}>
          {suggestLabel}
        </AppButton>
      </div>
      <p id={`${uid}-note`} className={styles.muted}>
        {!hasText
          ? 'Write about your request in the description box first, then AI can suggest answers.'
          : again
            ? 'Suggesting again replaces the suggestions you have not checked yet. Answers you confirmed or changed stay.'
            : ''}
      </p>
      {saveProblem ? (
        <div role="alert">
          <p className={styles.line}>Your answers are not saved yet, so no suggestions were asked for. Use Try again beside the save status, then press the button again.</p>
        </div>
      ) : null}
      <AppAiTaskStatus task={task.state === 'done' && items.length > 0 ? { state: 'notStarted' } : task} onTryAgain={() => void suggest()} onManual={answerMyself} manualLabel="Answer the questions myself" />
      <p role="status" aria-live="polite" className={styles.line}>
        {status}
      </p>
      {items.length > 0 ? (
        <ul className={styles.list} aria-label="Suggested answers">
          {items.map((item) => {
            const id = item.question.id;
            const label = item.question.label;
            const text = formatAnswer(item.question, item.suggestion.value);
            const decided = item.state !== 'pending';
            const mayMean = item.suggestion.mayMean;
            const mayMeanLabel = mayMean === undefined ? '' : (mayMean.valueLabel ?? formatAnswer(item.question, mayMean.value));
            return (
              <li
                key={id}
                ref={(el) => {
                  itemRefs.current.set(id, el);
                }}
                tabIndex={-1}
                className={mergeClasses(styles.item, !decided && styles.itemPending)}
              >
                <div className={styles.top}>
                  <p className={styles.question}>{label}</p>
                  <AppBadge variant={item.state === 'pending' ? 'info' : 'neutral'}>
                    {item.state === 'pending' ? 'Waiting for you' : item.state === 'confirmed' ? 'Confirmed' : 'Changed'}
                  </AppBadge>
                </div>
                {decided ? (
                  <p className={styles.line}>
                    {item.state === 'confirmed' ? 'Your answer, as suggested: ' : 'Your answer: '}
                    <span className={styles.answer}>{formatAnswer(item.question, item.answer)}</span>
                  </p>
                ) : (
                  <>
                    <p className={styles.line}>
                      {'Suggested answer: '}
                      <span className={styles.answer}>{text}</span>
                    </p>
                    {mayMean !== undefined ? (
                      <p className={styles.quote}>
                        {`Your description may mean ${mayMeanLabel}: “${mayMean.quote}”. Choose ${mayMeanLabel} if that is right.`}
                      </p>
                    ) : item.suggestion.notStated === true ? (
                      <p className={styles.quote}>Not stated in your description. Unsure sends it to the team to check.</p>
                    ) : (
                      <p className={styles.quote}>
                        <strong>From your description: </strong>
                        <q>{item.suggestion.quote}</q>
                      </p>
                    )}
                  </>
                )}
                {editing === id ? (
                  <>
                    <AppQuestion question={item.question} value={draft} required={false} phiWarning={false} onChange={setDraft} />
                    <div className={styles.actions}>
                      <AppButton variant="secondary" disabledFocusable={!isAnswered(draft) || readOnly} aria-label={`Save my answer to: ${label}`} onClick={() => void save(item)}>
                        Save my answer
                      </AppButton>
                      <AppButton variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </AppButton>
                    </div>
                  </>
                ) : (
                  <div className={styles.actions}>
                    {decided || mayMean === undefined ? null : (
                      <AppButton variant="secondary" disabledFocusable={readOnly} aria-label={`Choose ${mayMeanLabel} as the answer to: ${label}`} onClick={() => void choose(item, mayMean.value)}>
                        {`Choose ${mayMeanLabel}`}
                      </AppButton>
                    )}
                    {decided ? null : (
                      <AppButton variant="secondary" disabledFocusable={readOnly} aria-label={`Confirm the suggested answer to: ${label}`} onClick={() => void confirm(item)}>
                        Confirm
                      </AppButton>
                    )}
                    <AppButton variant={decided ? 'ghost' : 'secondary'} disabledFocusable={readOnly} aria-label={`Change the answer to: ${label}`} onClick={() => open(item)}>
                      Change
                    </AppButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
