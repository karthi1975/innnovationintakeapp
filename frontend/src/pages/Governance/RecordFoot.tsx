/**
 * RecordFoot: the foot of the decision pane. One strong button, "Record decision", and under it the sentence of what it records. While
 * it cannot be used the button is focusable with `aria-disabled` and a line beside it says what is missing; it is the page's one red button.
 * A blocked request names what it waits for and links to the coordinator's page. A failure says whether anything was recorded.
 */
import { makeStyles } from '@fluentui/react-components';
import { useId } from 'react';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { useRegisterNotice } from '../../components/reviewer/answerLost.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import type { Problem } from './useDecisionDesk.ts';

export interface RecordFootProps {
  id: string;
  sentence: string;
  /** Why the button cannot be used, or null. */
  blockedBy: string | null;
  /** What the request waits for (a domain, an open flag): said with a link to the coordinator's page. */
  holds: readonly string[];
  problem: Problem | null;
  /** The step may or may not have been taken: only Reload is offered until a fresh read. */
  unconfirmed: boolean;
  /** The read after Reload: reading, or it failed (the step then stays unconfirmed). */
  read: 'idle' | 'reading' | 'failed';
  busy: boolean;
  onRecord: () => void;
  onReload: () => void;
}

const useStyles = makeStyles({
  foot: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    minWidth: 0,
  },
  sentence: {
    ...textStyle.body,
    margin: 0,
    color: text.primary,
    overflowWrap: 'anywhere',
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  why: { ...textStyle.small, color: text.muted },
  list: { margin: 0, paddingLeft: density.pad.cardH },
});

export function RecordFoot({ id, sentence, blockedBy, holds, problem, unconfirmed, read, busy, onRecord, onReload }: RecordFootProps) {
  useRegisterNotice(unconfirmed || (problem?.kind === 'failed' && problem.reload === true)); // these say the page's doubt themselves, each with its own Reload
  const styles = useStyles();
  const uid = useId();
  const blocked = holds.length > 0 || blockedBy !== null || busy || unconfirmed;
  const describedBy = holds.length > 0 ? `${uid}-holds` : blockedBy !== null ? `${uid}-why` : undefined;
  return (
    <div className={styles.foot}>
      {problem?.kind === 'changed' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="This request changed. Reload to see what is new.">
            Nothing was recorded. Every choice you made is kept.{' '}
            <AppButton variant="secondary" onClick={onReload}>
              Reload
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {unconfirmed ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="We could not confirm that the decision was recorded.">
            {read === 'failed'
              ? 'The request could not be read yet. It is still not known whether the decision was recorded. Reload to try reading it again.'
              : read === 'reading'
                ? 'Reading the request again…'
                : 'The server did not answer clearly, so it may have been recorded. Reload to see whether it was; nothing else can be done until then.'}{' '}
            {read === 'reading' ? null : (
              <AppButton variant="secondary" onClick={onReload}>
                Reload
              </AppButton>
            )}
          </AppMessageBar>
        </div>
      ) : null}
      {problem?.kind === 'failed' ? (
        <div role="alert">
          <AppMessageBar intent="error" title="That did not work.">
            {problem.text}
            {problem.reload ? (
              <>
                {' '}
                <AppButton variant="secondary" onClick={onReload}>
                  Reload
                </AppButton>
              </>
            ) : null}
          </AppMessageBar>
        </div>
      ) : null}
      {holds.length > 0 ? (
        <AppMessageBar intent="warning" title="Governance is blocked.">
          <ul id={`${uid}-holds`} className={styles.list}>
            {holds.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          <AppLink to={`/submissions/${id}/workspace`}>Go to the request page</AppLink>{' '}
          <AppButton variant="secondary" onClick={onReload}>
            Reload
          </AppButton>
        </AppMessageBar>
      ) : null}
      {sentence !== '' ? <p className={styles.sentence}>{sentence}</p> : null}
      <div className={styles.row}>
        <AppButton variant="primary" disabledFocusable={blocked} aria-describedby={describedBy} onClick={blocked ? undefined : onRecord}>
          Record decision
        </AppButton>
        {holds.length === 0 && blockedBy !== null ? (
          <span id={`${uid}-why`} className={styles.why}>
            {blockedBy}
          </span>
        ) : null}
        <span role="status" className={styles.why}>
          {busy ? 'Recording the decision…' : ''}
        </span>
      </div>
    </div>
  );
}
