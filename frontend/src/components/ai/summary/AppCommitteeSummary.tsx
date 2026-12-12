/**
 * AppCommitteeSummary: the Summary tab of the analyst's workspace (D-49; AI-1, AI-2, AI-3). The AI drafts a one-page
 * summary for the committee; the draft is labelled "Draft, not confirmed" and shows the passages of the request it
 * rests on. The analyst confirms it, edits it, or rejects it. Only the confirmed summary is ever shown to the
 * submitter, and the screen says so. If the AI is unavailable, the screen says so in words and keeps what was there.
 */
import { makeStyles } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import { MAX_SUMMARY_LENGTH, type CommitteeSummaryResponse } from '@intake/shared/api/ai';
import { useId, useState } from 'react';
import { SUMMARY_KEY, useCommitteeSummary, useDraftJob, useSummaryDecision } from '../../../hooks/queries/useAiStaff.ts';
import { staffDecisionProblem } from '../../../services/aiStaffService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppMessageBar } from '../../common/index.ts';
import { fieldEntry } from '../../fields/registry.ts';
import { AppPanel } from '../../reviewer/AppPanel.tsx';
import { AppReasons } from '../../reviewer/AppReasons.tsx';
import { AppDraftJobStatus } from '../AppDraftJobStatus.tsx';
import { boxQuestion } from '../syntheticQuestion.ts';
import { AppConfirmedSummaryText } from './AppConfirmedSummary.tsx';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray },
  list: { margin: 0, paddingLeft: density.gap.page },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline, alignItems: 'center' },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start' },
  field: { alignSelf: 'stretch' },
});

export function AppCommitteeSummary({ submissionId, requestName }: { submissionId: string; requestName: string }) {
  const summary = useCommitteeSummary(submissionId);
  if (summary.isPending) return <AppPanel title="Summary for the committee">Loading the summary…</AppPanel>;
  if (summary.isError) {
    return (
      <AppPanel title="Summary for the committee">
        <div role="alert">
          <AppMessageBar intent="warning" title="The summary could not be read.">
            Nothing was changed.{' '}
            <AppButton variant="secondary" onClick={() => void summary.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      </AppPanel>
    );
  }
  return <Loaded submissionId={submissionId} data={summary.data} requestName={requestName} />;
}

function Loaded({ submissionId, data, requestName }: { submissionId: string; data: CommitteeSummaryResponse; requestName: string }) {
  const styles = useStyles();
  const uid = useId();
  const job = useDraftJob(submissionId, { task: 'committeeSummary' }, SUMMARY_KEY(submissionId));
  const decide = useSummaryDecision(submissionId);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const draft = data.draft;
  const busy = decide.isPending;
  const askBlocked = !data.request.allowed;
  const asking = job.state.kind === 'working';

  const run = async (body: { decision: 'accept' | 'edit' | 'reject'; editedText?: string }): Promise<void> => {
    if (!draft) return;
    setProblem(null);
    try {
      await decide.mutateAsync({ suggestionId: draft.suggestionId, expectedVersion: data.version, ...body });
      setEditing(false);
    } catch (error) {
      setProblem(staffDecisionProblem(error).text);
    }
  };

  const { Control } = fieldEntry('longText');
  return (
    <AppPanel title="Summary for the committee" aside={<span className={styles.small}>{requestName}</span>}>
      <div className={styles.stack}>
        {data.confirmed ? (
          <div role="group" aria-label="Confirmed summary">
            <AppConfirmedSummaryText confirmed={data.confirmed} />
          </div>
        ) : null}

        {draft ? (
          <div className={styles.stack} role="group" aria-label="Draft summary">
            <div className={styles.line}>
              <AppBadge variant="warning">Draft, not confirmed</AppBadge>
              <Sparkle16Regular aria-hidden />
              <span>Drafted with AI. The submitter cannot see it until you confirm it.</span>
            </div>
            {editing ? (
              <div className={styles.form}>
                <div className={styles.field}>
                  <Control question={boxQuestion(`${uid}-text`, 'Your summary', 'longText', { constraints: { maxLength: MAX_SUMMARY_LENGTH } })} value={text} onChange={(v) => setText(typeof v === 'string' ? v : '')} required phiWarning={false} />
                </div>
                <div className={styles.actions}>
                  <AppButton
                    variant="primary"
                    disabledFocusable={busy}
                    aria-label="Confirm my edited summary"
                    onClick={() => (text.trim() === '' ? setProblem('Write the summary first. Nothing was changed.') : void run({ decision: 'edit', editedText: text }))}
                  >
                    Confirm my edited summary
                  </AppButton>
                  <AppButton variant="ghost" onClick={() => setEditing(false)}>
                    Cancel
                  </AppButton>
                </div>
              </div>
            ) : (
              <>
                <p className={styles.text}>{draft.text}</p>
                {draft.quotes.length > 0 ? (
                  <div className={styles.small}>
                    <span>It rests on these words from the request:</span>
                    <ul className={styles.list}>
                      {draft.quotes.map((q) => (
                        <li key={q}>
                          <q>{q}</q>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {data.confirm.allowed ? (
                  <div className={styles.actions}>
                    <AppButton variant="primary" disabledFocusable={busy} aria-label="Confirm the summary" onClick={() => void run({ decision: 'accept' })}>
                      Confirm summary
                    </AppButton>
                    <AppButton
                      variant="secondary"
                      disabledFocusable={busy}
                      aria-label="Edit the summary"
                      onClick={() => {
                        setText(draft.text);
                        setEditing(true);
                      }}
                    >
                      Edit…
                    </AppButton>
                    <AppButton variant="secondary" disabledFocusable={busy} aria-label="Reject the draft summary" onClick={() => void run({ decision: 'reject' })}>
                      Reject
                    </AppButton>
                  </div>
                ) : (
                  <AppReasons id={`${uid}-confirm`} reasons={data.confirm.reasons} fold={3} lead="You cannot confirm this summary:" />
                )}
              </>
            )}
          </div>
        ) : null}

        {problem ? (
          <div role="alert">
            <AppMessageBar intent="warning" title="That was not done.">
              {problem}
            </AppMessageBar>
          </div>
        ) : null}

        {!draft ? (
          <div className={styles.actions}>
            <AppButton variant="secondary" disabledFocusable={askBlocked || asking} aria-describedby={askBlocked ? `${uid}-ask` : undefined} onClick={() => (!askBlocked && !asking ? job.start() : undefined)}>
              {data.confirmed ? 'Draft a new committee summary with AI' : 'Draft the committee summary with AI'}
            </AppButton>
            {askBlocked ? <AppReasons id={`${uid}-ask`} reasons={data.request.reasons} fold={3} lead="Not yet:" /> : null}
            {!data.confirmed ? <span className={styles.small}>The submitter reads the summary only after you confirm it.</span> : null}
          </div>
        ) : null}
        <AppDraftJobStatus state={job.state} what="the committee summary" onRetry={job.start} none="The AI could not produce a summary from this request." />
      </div>
    </AppPanel>
  );
}
