/**
 * AppDraftAnalysis: the AI's draft score for one IT domain, on that domain's review page (D-5, D-49; AI-1, AI-2,
 * AI-3). Until a named reviewer of the domain confirms it, a draft is labelled "Draft, not confirmed" and nothing
 * else reads it as a score. It shows the number and the words together, the reasoning, each criterion with the words
 * of the request it rests on, and what the AI did not rate. The reviewer confirms, edits or rejects; the analyst may
 * ask for a draft and read it but not confirm (the server's reason is shown). While the rubric is a sample, a SAMPLE
 * banner says so on everything. If the AI is unavailable the screen says so in words and keeps what was there.
 * A rating from an answer has "Show in the request" (ADR-E3, only where the page has the request beside it); a rating from a file names the
 * file and the place and has no link. No icon: the badge and the words say it is a draft.
 * HCI: Perceptibility (draft vs confirmed in words), Constraints (a blocked button says why), Tolerance (reject, edit).
 */
import { makeStyles } from '@fluentui/react-components';
import type { DomainScoreResponse } from '@intake/shared/api/ai';
import { useId, useState } from 'react';
import { useDomainScore, useDraftJob, SCORE_KEY, useScoreDecision } from '../../../hooks/queries/useAiStaff.ts';
import { staffDecisionProblem } from '../../../services/aiStaffService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { fieldEntry } from '../../fields/registry.ts';
import { AppBadge, AppButton, AppMessageBar } from '../../common/index.ts';
import { AppPanel } from '../../reviewer/AppPanel.tsx';
import { AppReasons } from '../../reviewer/AppReasons.tsx';
import { AppEvidenceLink } from '../../evidence/index.ts';
import { usePanelDoubt } from '../../reviewer/answerLost.ts';
import { PanelProblem } from '../../reviewer/LostNotice.tsx';
import { useHoldWords } from '../../reviewer/useHoldWords.ts';
import { AppDraftJobStatus } from '../AppDraftJobStatus.tsx';
import { boxQuestion } from '../syntheticQuestion.ts';
import { AppConfirmedScore } from './AppConfirmedScore.tsx';
import { scoreText, scoreWords } from './scoreWords.ts';

export interface AppDraftAnalysisProps {
  submissionId: string;
  domain: string;
  requestName: string;
  /**
   * `desk`, the review desk's look: no box around the panel, and no red button (on the desk only "Sign off" is red, so "Confirm score" and
   * "Confirm my edited score" are plain buttons). Off by default: the older pages draw what they drew.
   */
  look?: 'desk' | undefined;
}

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  draft: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  score: { ...textStyle.heading },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline, alignItems: 'center' },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start' },
  field: { alignSelf: 'stretch' },
});

export function AppDraftAnalysis({ submissionId, domain, requestName, look }: AppDraftAnalysisProps) {
  const score = useDomainScore(submissionId, domain);
  const flat = look === 'desk';
  if (score.isPending) return <AppPanel flat={flat} title="Draft score">Loading the score…</AppPanel>;
  if (score.isError) {
    return (
      <AppPanel flat={flat} title="Draft score">
        <div role="alert">
          <AppMessageBar intent="warning" title="The score could not be read.">
            Nothing was changed. You can still review and sign off.{' '}
            <AppButton variant="secondary" onClick={() => void score.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      </AppPanel>
    );
  }
  return <Loaded submissionId={submissionId} domain={domain} data={score.data} requestName={requestName} desk={flat} />;
}

function Loaded({ submissionId, domain, data, requestName, desk }: { submissionId: string; domain: string; data: DomainScoreResponse; requestName: string; desk: boolean }) {
  const styles = useStyles();
  const uid = useId();
  const job = useDraftJob(submissionId, { task: 'domainScore', domain }, SCORE_KEY(submissionId, domain));
  const decide = useScoreDecision(submissionId, domain);
  const [editing, setEditing] = useState(false);
  const [editScore, setEditScore] = useState<number | undefined>(undefined);
  const [editWhy, setEditWhy] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | null>(null);
  const held = useHoldWords(`score:${domain}`, () => (editing && !decide.isPending ? `Your score for ${data.domainLabel}: ${editScore ?? ''}\nYour reasons: ${editWhy ?? ''}` : ''));
  const draft = data.draft;
  const rubric = data.rubric;
  const label = data.domainLabel;
  const doubt = usePanelDoubt(problem);
  const busy = decide.isPending || doubt;

  if (!rubric) {
    return (
      <AppPanel flat={desk} title="Draft score">
        <p className={styles.text}>{`${label} does not score this kind of request.`}</p>
      </AppPanel>
    );
  }

  const run = async (body: Omit<Parameters<typeof decide.mutateAsync>[0], 'suggestionId' | 'expectedVersion'>): Promise<void> => {
    if (!draft) return;
    setProblem(null);
    try {
      await decide.mutateAsync({ suggestionId: draft.suggestionId, expectedVersion: data.version, ...body });
      held.saved();
      setEditing(false);
    } catch (error) {
      setProblem(staffDecisionProblem(error).text.replace('This changed', 'This score changed'));
    }
  };

  const unrated = draft ? draft.unratedCriterionIds.map((id) => rubric.criteria.find((c) => c.id === id)?.label ?? id) : [];
  const readDocs = draft ? draft.documents.filter((d) => d.read).map((d) => d.name) : [];
  const words = draft ? scoreWords(draft.score, rubric) : undefined;
  const askLabel = data.confirmed ? `Draft a new score for ${label} with AI` : `Draft a score for ${label} with AI`;
  const askBlocked = !data.request.allowed;
  const asking = job.state.kind === 'working';
  const startAsk = (): void => {
    if (!askBlocked && !asking) job.start();
  };
  const sample = rubric.status === 'sample';

  return (
    <AppPanel flat={desk} title="Draft score" aside={<span className={styles.small}>{`${label} · ${requestName}`}</span>}>
      <div className={styles.stack}>
        {sample ? (
          <AppMessageBar intent="warning" title={rubric.sampleLabel ?? 'SAMPLE RUBRIC — not for decisions'}>
            This score comes from a sample rubric. Do not use it for decisions.
          </AppMessageBar>
        ) : null}

        {data.confirmed ? (
          <div role="group" aria-label={`Confirmed score for ${label}`}>
            <AppConfirmedScore confirmed={data.confirmed} rubric={rubric} showSampleLabel={false} />
          </div>
        ) : null}

        {draft ? (
          <div className={styles.draft} role="group" aria-label={`Draft score for ${label}`}>
            <div className={styles.line}>
              <AppBadge variant="warning">Draft, not confirmed</AppBadge>
              <span>Drafted with AI. It is a score only after a reviewer of {label} confirms it.</span>
            </div>
            <div className={styles.line}>
              <span className={styles.score}>{scoreText(draft.score, rubric)}</span>
              {words ? <span>{words}</span> : null}
            </div>
            <p className={styles.text}>{draft.rationale}</p>
            {draft.criteria.length > 0 ? (
              <ul className={styles.list} aria-label="Draft score by criterion">
                {draft.criteria.map((c) => (
                  <li key={c.id}>
                    <strong>{c.label}</strong>
                    {`: ${scoreText(c.score, rubric)}`}
                    <div>{c.note}</div>
                    <div className={styles.small}>
                      {c.source?.kind === 'document' ? `From ${c.source.name}, ${c.source.locator}: ` : `From the request${c.source?.kind === 'answer' ? `: ${c.source.label}` : ''}: `}
                      <q>{c.quote}</q>
                    </div>
                    {/* A rating from a file keeps "From <file>, <place>" in words and has no link: the file is not in the request pane. */}
                    {c.source?.kind === 'document' ? null : (
                      <AppEvidenceLink claimId={`${uid}-${c.id}`} quote={c.quote} label={c.source?.kind === 'answer' ? c.source.label : undefined} goneText="These words are no longer in the request." />
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
            {readDocs.length > 0 ? <span className={styles.small}>{`Documents read: ${readDocs.join(', ')}.`}</span> : null}
            {draft.documents.map((d) =>
              d.read && d.note ? (
                <span key={d.ref} className={styles.small}>
                  {`How ${d.name} was read: ${d.note.replace(/\.$/, '')}.`}
                </span>
              ) : null,
            )}
            {draft.notReadNotes.map((n) => (
              <span key={n} className={styles.small}>
                {n}
              </span>
            ))}
            {unrated.length > 0 ? <span className={styles.small}>{`Not rated by the AI: ${unrated.join(', ')}.`}</span> : null}

            {data.confirm.allowed ? (
              editing ? (
                <div className={styles.form}>
                  <div className={styles.field}>
                    {(() => {
                      const { Control } = fieldEntry('number');
                      return (
                        <Control
                          question={boxQuestion(`${uid}-score`, 'Your score', 'number', { constraints: { min: rubric.scale.min, max: rubric.scale.max } })}
                          value={editScore}
                          onChange={(v) => setEditScore(typeof v === 'number' ? v : undefined)}
                          required
                          phiWarning={false}
                        />
                      );
                    })()}
                  </div>
                  <div className={styles.field}>
                    {(() => {
                      const { Control } = fieldEntry('longText');
                      return (
                        <Control
                          question={boxQuestion(`${uid}-why`, 'Your reasons', 'longText', { constraints: { maxLength: 2000 } })}
                          value={editWhy}
                          onChange={(v) => setEditWhy(typeof v === 'string' ? v : undefined)}
                          required
                          phiWarning={false}
                        />
                      );
                    })()}
                  </div>
                  <div className={styles.actions}>
                    <AppButton
                      variant={desk ? 'secondary' : 'primary'}
                      disabledFocusable={busy}
                      aria-label={`Confirm my edited score for ${label}`}
                      onClick={() => (editScore === undefined || !editWhy?.trim() ? setProblem('Enter your score and your reasons first. Nothing was changed.') : void run({ decision: 'edit', editedScore: editScore, editedRationale: editWhy }))}
                    >
                      Confirm my edited score
                    </AppButton>
                    <AppButton variant="ghost" onClick={() => setEditing(false)}>
                      Cancel
                    </AppButton>
                  </div>
                </div>
              ) : (
                <div className={styles.actions}>
                  <AppButton variant={desk ? 'secondary' : 'primary'} disabledFocusable={busy} aria-label={`Confirm the score for ${label}`} onClick={() => void run({ decision: 'accept' })}>
                    Confirm score
                  </AppButton>
                  <AppButton variant="secondary" disabledFocusable={busy} aria-label={`Edit the score for ${label}`} onClick={() => {
                      setEditScore(draft.score);
                      setEditWhy(draft.rationale);
                      setEditing(true);
                    }}>
                    Edit…
                  </AppButton>
                  <AppButton variant="secondary" disabledFocusable={busy} aria-label={`Reject the draft score for ${label}`} onClick={() => void run({ decision: 'reject' })}>
                    Reject
                  </AppButton>
                </div>
              )
            ) : (
              <AppReasons id={`${uid}-confirm`} reasons={data.confirm.reasons} fold={3} lead="You cannot confirm this score:" />
            )}
          </div>
        ) : null}

        <PanelProblem problem={problem} notDone="That was not done." onClear={() => setProblem(null)} />

        {!draft ? (
          <div className={styles.actions}>
            <AppButton variant="secondary" disabledFocusable={askBlocked || asking} aria-describedby={askBlocked ? `${uid}-ask` : undefined} onClick={startAsk}>
              {askLabel}
            </AppButton>
            {askBlocked ? <AppReasons id={`${uid}-ask`} reasons={data.request.reasons} fold={3} lead="Not yet:" /> : null}
          </div>
        ) : null}
        <AppDraftJobStatus state={job.state} what={`the score for ${label}`} onRetry={job.start} none="The AI could not produce a score from this request." />
      </div>
    </AppPanel>
  );
}
