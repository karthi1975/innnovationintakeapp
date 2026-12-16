/**
 * AppAnswerChecks: "Check these answers before you send" (C2, ARCH-ai-assistance 2.2 and S-A1). When the requester's own
 * description holds a phrase that points to an answer which would ADD an IT domain, and they answered the option that removes
 * one, the check shows the question, their answer and their own sentence, with two choices: change the answer (goes to the
 * question, returns to the check page) or keep it. A check never changes an answer by itself, and Send waits until each shown
 * check has one of the two answers.
 * HCI: Tolerance and constraints (a slip becomes visible before an act that cannot be undone), a sensibility check, Recognition
 * (the person's own words are quoted), Feedback (a kept check says so, with Undo), no meaning by colour alone (every state is
 * words), keyboard: both choices are buttons, focus goes to the kept status or back to the choice.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { Definition } from '@intake/shared/definitions/types';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import type { AnswerCheck, CheckRaisedBy } from '@intake/shared/engine/checks/index';
import { useEffect, useId, useRef } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad } from '../common/styles.ts';
import { formatAnswer } from '../fields/registry.ts';
import { checkKey } from './CheckPageRoutingContext.ts';

/** What the page says about the AI read while there is nothing more to wait for: it is running, or it failed. Never holds Send. */
export type AiCheckStatus = 'running' | 'failed';

export const AI_RUNNING_LINE = 'A second check with AI is running. You can send now; if it finds something, it will appear here.';
export const AI_FAILED_LINE = 'We could not check with AI. The word checks still ran.';

export interface AppAnswerChecksProps {
  checks: readonly (AnswerCheck & { raisedBy?: CheckRaisedBy })[];
  /** The AI read, while it runs or after it failed. */
  aiStatus?: AiCheckStatus;
  definition: Pick<Definition, 'questions'>;
  answers: AnswerMap;
  /** Keys (`checkKey`) of the checks the person kept. */
  kept: ReadonlySet<string>;
  /** Goes to the question and returns to the check page. */
  onChange: (questionId: string) => void;
  onKeep: (check: AnswerCheck) => void;
  onUndo: (check: AnswerCheck) => void;
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading, margin: 0 },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  item: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    ...pad(density.gap.field, density.gap.field),
    ...border(tokens.colorNeutralStroke1),
    borderLeftWidth: tokens.strokeWidthThickest,
  },
  lead: { margin: 0, overflowWrap: 'anywhere' },
  soft: { fontWeight: tokens.fontWeightSemibold },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
  found: { ...textStyle.small, color: brand.slateGray, marginLeft: 'auto' },
  done: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, outlineStyle: 'none' },
  muted: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

/** The full stop after a closing quote, left out when the quoted sentence already ends in `.`, `!` or `?`. */
export const stopAfterQuote = (quote: string): string => (/[.!?]$/.test(quote.trimEnd()) ? '' : '.');

export function AppAnswerChecks({ checks, aiStatus, definition, answers, kept, onChange, onKeep, onUndo }: AppAnswerChecksProps) {
  const styles = useStyles();
  const uid = useId();
  const doneRefs = useRef(new Map<string, HTMLElement>());
  const keepRefs = useRef(new Map<string, HTMLElement>());
  // After Keep the choice is gone, so focus goes to the status that replaced it; after Undo it goes back to the choice.
  const focusNext = useRef<{ key: string; where: 'done' | 'keep' } | null>(null);
  useEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    if (f.where === 'done') doneRefs.current.get(f.key)?.focus();
    else keepRefs.current.get(f.key)?.querySelector<HTMLElement>('[data-keep-choice]')?.focus();
  });
  const aiLine = aiStatus === 'running' ? AI_RUNNING_LINE : aiStatus === 'failed' ? AI_FAILED_LINE : undefined;
  if (checks.length === 0) {
    return aiLine === undefined ? null : (
      <p className={styles.muted} role="status">
        {aiLine}
      </p>
    );
  }
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const left = checks.filter((c) => !kept.has(checkKey(c))).length;

  return (
    <section aria-labelledby={`${uid}-title`} className={styles.root}>
      <h2 id={`${uid}-title`} className={styles.heading}>
        Check these answers before you send
      </h2>
      <p className={styles.muted} role="status">
        {left === 0 ? 'Every check has your answer.' : `${left} ${left === 1 ? 'check needs' : 'checks need'} your answer. Send waits until each one has an answer.`}
      </p>
      {aiLine !== undefined ? (
        <p className={styles.muted} role="status">
          {aiLine}
        </p>
      ) : null}
      <ul className={styles.list}>
        {checks.map((c) => {
          const q = byId.get(c.questionId);
          if (!q) return null;
          const key = checkKey(c);
          const label = q.label;
          const answer = formatAnswer(q as Parameters<typeof formatAnswer>[0], answers[c.questionId]);
          const isKept = kept.has(key);
          return (
            <li key={key} className={styles.item}>
              {c.negatedNearby ? (
                <p className={styles.lead}>
                  <span className={styles.soft}>This may already be covered:</span> {`your description says “${c.quote}”, and you answered ${answer} to “${label}”. Is ${answer} right?`}
                </p>
              ) : (
                <p className={styles.lead}>{`Your description says “${c.quote}”${stopAfterQuote(c.quote)} You answered ${answer} to “${label}”. Is ${answer} right?`}</p>
              )}
              {isKept ? (
                <div
                  className={styles.done}
                  tabIndex={-1}
                  ref={(el) => {
                    if (el) doneRefs.current.set(key, el);
                    else doneRefs.current.delete(key);
                  }}
                >
                  <span>{`You kept ${answer} for “${label}”. It stays as your answer.`}</span>
                  <AppButton
                    variant="ghost"
                    aria-label={`Undo: ask me again about ${label}`}
                    onClick={() => {
                      focusNext.current = { key, where: 'keep' };
                      onUndo(c);
                    }}
                  >
                    Undo
                  </AppButton>
                </div>
              ) : (
                <div
                  className={styles.actions}
                  ref={(el) => {
                    if (el) keepRefs.current.set(key, el);
                    else keepRefs.current.delete(key);
                  }}
                >
                  <AppButton variant="secondary" aria-label={`Change my answer to: ${label}`} onClick={() => onChange(c.questionId)}>
                    Change my answer
                  </AppButton>
                  <AppButton
                    variant="secondary"
                    aria-label={`${answer} is right for: ${label}`}
                    data-keep-choice="true"
                    onClick={() => {
                      focusNext.current = { key, where: 'done' };
                      onKeep(c);
                    }}
                  >
                    {`${answer} is right`}
                  </AppButton>
                  <span className={styles.found}>{c.raisedBy === 'ai' ? 'Found by: AI' : 'Found by: a keyword in the answer'}</span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
