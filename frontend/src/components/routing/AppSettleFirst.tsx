/**
 * AppSettleFirst: the one thing to settle before the work goes on (ARCH-all-screens screen 2). Either an answer the requester kept that
 * their own words seem to disagree with ("Add Legal…" or "Keep No"), or a domain's reviewer saying it is not for them ("Remove…" or
 * "Keep…"). One is drawn at a time, with how many wait after it. A step opens in place, with one reason, and the sentence is built from
 * the values that are sent. A press on the answer or the words goes to the page (`onReason`), or opens the words under it (`wordsUnder`).
 *
 * After "Add Legal" the check that asked for it is closed too (`onDismiss`). "Keep No" closes it and changes no domain. The part calls back
 * to the page; it calls no server, and a failed add keeps the typed reason and does not close the check.
 */
import { makeStyles } from '@fluentui/react-components';
import type { KeptCheckView, MisrouteFlagView } from '@intake/shared/api/workspace';
import { useRef, useState } from 'react';
import { density, media, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton, AppInlineButton, AppMessageBar } from '../common/index.ts';
import { dayWords } from '../common/dates.ts';
import { ReasonWords, useOpenerFocus, useReasonPress, type DomainReasonRef, type ReasonPress } from '../domainFacts/index.ts';
import { isAnswerLost, useReadAgain } from '../reviewer/answerLost.ts';
import { AppReasonStep } from '../reviewer/AppReasonStep.tsx';
import { LostNotice } from '../reviewer/LostNotice.tsx';
import { addSentence } from './AppAddDomains.tsx';
import { withEffect, type RoutingWhatIf } from './routingEffect.ts';
import { NO_STEP, type RoutingStep } from './AppDomainRoutes.tsx';

export interface AppSettleFirstProps extends ReasonPress {
  checks: readonly KeptCheckView[];
  flags: readonly MisrouteFlagView[];
  /** A domain may be added now. Without it a check offers only "Keep". */
  addable: boolean;
  reviewing: boolean;
  requesterName?: string | undefined;
  /** A step is open elsewhere on the page (the foot): this block's button is then not the red one. */
  otherStepOpen?: boolean | undefined;
  /** Who else joins or goes by the rule with a change, said in the step's sentence before it is sent. */
  whatIf?: RoutingWhatIf | undefined;
  step: RoutingStep;
  onStep: (step: RoutingStep) => void;
  onAdd: (domains: string[], reason: string) => Promise<void>;
  /** Closes a check. Called after an add that the check asked for, and by "Keep". */
  onDismiss: (questionId: string) => Promise<void>;
  onResolveFlag: (flagId: string, resolution: 'keep' | 'remove', reason: string) => Promise<void>;
  onDone?: ((text: string) => void) | undefined;
  describeError: (error: unknown) => string;
}

const useStyles = makeStyles({
  box: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  title: { ...textStyle.heading, margin: 0 },
  versus: {
    display: 'grid',
    rowGap: density.gap.tight,
    columnGap: density.gap.page,
    margin: 0,
    [media.wide]: { gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)' },
  },
  term: { ...textStyle.small, color: text.muted, margin: 0 },
  detail: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere' },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  muted: { ...textStyle.small, color: text.muted, margin: 0 },
});

export function AppSettleFirst(props: AppSettleFirstProps) {
  const styles = useStyles();
  const { checks, flags, addable, reviewing, requesterName, otherStepOpen = false, whatIf, step, onStep, onAdd, onDismiss, onResolveFlag, onDone, describeError } = props;
  const press = useReasonPress(props);
  const opener = useOpenerFocus(step.kind === 'settle' || step.kind === 'flag');
  const [failure, setFailure] = useState<string | null>(null);
  // The answer to "Keep" was lost: it may have been done, so it is not pressed again before the page has been read again.
  const [ownLost, setLost] = useState(false);
  const again = useReadAgain();
  const lost = again.page ? again.doubt : ownLost;
  // An add went through but its check could not be closed: "Keep" then must not say the IT domains did not change.
  const addedFor = useRef<string | null>(null);
  const check = checks[0];
  const flag = check === undefined ? flags[0] : undefined;
  const more = checks.length + flags.length - 1;
  if (check === undefined && flag === undefined) return null;
  const say = (ref: DomainReasonRef, words: string, key: string) => {
    const go = press.handler(key);
    return go === undefined ? words : <AppInlineButton onClick={() => go(ref)}>{words}</AppInlineButton>;
  };
  const tail = more > 0 ? <p className={styles.muted}>{`${more} more to settle after this.`}</p> : null;

  if (check !== undefined) {
    const offered = addable ? (check.domains ?? []) : [];
    const chosen = step.kind === 'settle' ? offered.filter((d) => step.domains.includes(d.id)) : [];
    const names = chosen.map((d) => d.label);
    const keep = async (): Promise<void> => {
      if (lost) return;
      setFailure(null);
      try {
        await onDismiss(check.questionId);
        onDone?.(addedFor.current === check.questionId ? `Kept ${check.answerLabel}. The check is closed.` : `Kept ${check.answerLabel}. The IT domains did not change.`);
      } catch (error) {
        if (isAnswerLost(error)) setLost(true);
        else setFailure(describeError(error));
      }
    };
    return (
      <section className={styles.box} aria-labelledby="settle-title">
        <h2 id="settle-title" className={styles.title}>
          The answer and the text disagree
        </h2>
        <dl className={styles.versus}>
          <div>
            <dt className={styles.term}>The answer</dt>
            <dd className={styles.detail}>{say({ kind: 'answer', questionId: check.questionId }, `${check.questionLabel}: ${check.answerLabel}`, 'answer')}</dd>
          </div>
          <div>
            <dt className={styles.term}>The text says</dt>
            <dd className={styles.detail}>
              {check.quote === undefined
                ? say({ kind: 'quote', quote: check.phrase }, `mentions \u201C${check.phrase}\u201D`, 'quote')
                : say({ kind: 'quote', quote: check.quote }, `\u201C${check.quote}\u201D`, 'quote')}
            </dd>
          </div>
        </dl>
        <p className={styles.muted}>{check.raisedBy === 'ai' ? 'Found by: AI' : 'Found by: a keyword in the answer'}</p>
        <ReasonWords words={press.shown?.words} />
        {chosen.length > 0 ? null : (
          <div className={styles.actions}>
            {offered.map((d, i) => (
              <AppButton
                key={d.id}
                data-opener={`add-${d.id}`}
                variant={i === 0 && step.kind === 'none' && !otherStepOpen ? 'primary' : 'secondary'}
                onClick={() => {
                  opener.mark(`add-${d.id}`);
                  onStep({ kind: 'settle', domains: [d.id] });
                }}
              >{`Add ${d.label}\u2026`}</AppButton>
            ))}
            <AppButton data-opener="keep" variant="ghost" disabledFocusable={lost} onClick={() => void keep()}>{`Keep ${check.answerLabel}`}</AppButton>
            <span className={styles.muted}>{`${requesterName ?? 'The requester'} kept ${check.answerLabel} when sending.`}</span>
          </div>
        )}
        {lost && ownLost ? <LostNotice state={again.state} onReload={() => void again.run().then((ok) => ok && setLost(false))} /> : null}
        {lost && !ownLost ? <p className={styles.muted}>Reload first.</p> : null}
        {failure === null ? null : (
          <div role="alert">
            <AppMessageBar intent="error" title="It was not done.">
              {failure}
            </AppMessageBar>
          </div>
        )}
        <AppReasonStep
          open={chosen.length > 0}
          keepKey={`settle:${step.kind === 'settle' ? step.domains[0] : ''}`}
          label={`Why should ${names.join(' and ')} review it?`}
          sentence={addSentence(names, reviewing, requesterName, whatIf?.({ add: chosen.map((d) => d.id) }))}
          button={`Add ${names.join(' and ')}`}
          describeError={describeError}
          onConfirm={async (reason) => {
            await onAdd(
              chosen.map((d) => d.id),
              reason,
            );
            onStep(NO_STEP);
            // The add is done and stays. Closing the check is a second step that can fail on its own.
            try {
              await onDismiss(check.questionId);
              onDone?.(`Added ${names.join(' and ')}. This check is closed.`);
            } catch {
              addedFor.current = check.questionId;
              onDone?.(`Added ${names.join(' and ')}. The check could not be closed: press Keep ${check.answerLabel}.`);
            }
          }}
          onCancel={() => onStep(NO_STEP)}
        />
        {tail}
      </section>
    );
  }

  const f = flag as MisrouteFlagView;
  const open = step.kind === 'flag' && step.flagId === f.id ? step.resolution : null;
  return (
    <section className={styles.box} aria-labelledby="settle-title">
      <h2 id="settle-title" className={styles.title}>{`${f.domainLabel} says it is not for them`}</h2>
      <p className={styles.detail}>{`\u201C${f.reason}\u201D`}</p>
      {open !== null ? null : (
        <div className={styles.actions}>
          <AppButton
            data-opener="flag-remove"
            variant={step.kind === 'none' && !otherStepOpen ? 'primary' : 'secondary'}
            onClick={() => {
              opener.mark('flag-remove');
              onStep({ kind: 'flag', flagId: f.id, resolution: 'remove' });
            }}
          >{`Remove ${f.domainLabel}\u2026`}</AppButton>
          <AppButton
            data-opener="flag-keep"
            variant="ghost"
            onClick={() => {
              opener.mark('flag-keep');
              onStep({ kind: 'flag', flagId: f.id, resolution: 'keep' });
            }}
          >{`Keep ${f.domainLabel}\u2026`}</AppButton>
          <span className={styles.muted}>{`${f.by.name}, ${dayWords(f.at)}`}</span>
        </div>
      )}
      <AppReasonStep
        open={open !== null}
        keepKey={`flag:${f.id}:${open ?? 'remove'}`}
        label={open === 'keep' ? `Why should ${f.domainLabel} review it?` : `Why does ${f.domainLabel} not need to review it?`}
        sentence={
          open === 'keep'
            ? `${f.domainLabel} stays and has to sign off. ${f.by.name} can read your reason.`
            : withEffect(
                `Takes ${f.domainLabel} off this request. ${requesterName ?? 'The requester'} can read your reason. ${f.by.name} cannot.`,
                whatIf?.({ remove: [f.domain] }),
              )
        }
        button={`${open === 'keep' ? 'Keep' : 'Remove'} ${f.domainLabel}`}
        describeError={describeError}
        onConfirm={async (reason) => {
          const resolution = open ?? 'remove';
          await onResolveFlag(f.id, resolution, reason);
          onStep(NO_STEP);
          onDone?.(`${resolution === 'keep' ? 'Kept' : 'Removed'} ${f.domainLabel}.`);
        }}
        onCancel={() => onStep(NO_STEP)}
      />
      {tail}
    </section>
  );
}
