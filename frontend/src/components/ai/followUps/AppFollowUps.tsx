/**
 * AppFollowUps: the Follow-ups tab of the analyst's workspace (D-40, D-44; AI-1, AI-2). The AI proposes up to a few
 * questions for the submitter. Each proposal shows why it was proposed and the words of the request it came from, and
 * the analyst approves it, edits it and approves it, or rejects it, one by one. There is no way to write a question
 * from nothing. Only approved questions can be selected, and they go to the submitter with a message ("Request more
 * information"); the submitter sees them marked "Drafted with AI and checked by the analyst". If the AI is not
 * available, the screen says so in words and keeps every approved question.
 */
import { makeStyles } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import type { FollowUpEdit, FollowUpProposalView, FollowUpType, FollowUpView, FollowUpsResponse } from '@intake/shared/api/followUps';
import { FOLLOW_UP_LABEL } from '@intake/shared/policy/project';
import { useId, useState } from 'react';
import { FOLLOW_UPS_KEY, useDraftJob, useFollowUpActions, useFollowUps } from '../../../hooks/queries/useAiStaff.ts';
import { staffDecisionProblem } from '../../../services/aiStaffService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppBadge, AppButton, AppMessageBar } from '../../common/index.ts';
import { fieldEntry } from '../../fields/registry.ts';
import { AppPanel } from '../../reviewer/AppPanel.tsx';
import { AppReasons } from '../../reviewer/AppReasons.tsx';
import { toApiFailure } from '../../../services/submissionService.ts';
import { isAnswerLost, LOST_TEXT, usePanelDoubt } from '../../reviewer/answerLost.ts';
import { PanelProblem } from '../../reviewer/LostNotice.tsx';
import { useHoldWords } from '../../reviewer/useHoldWords.ts';
import { AppDraftJobStatus } from '../AppDraftJobStatus.tsx';
import { boxQuestion } from '../syntheticQuestion.ts';

export interface AppFollowUpsProps {
  submissionId: string;
  requestName: string;
  /** Sends the approved questions with the message ("Request more information"). Rejects with the server's words when it cannot. */
  onSend: (followUpIds: string[], message: string) => Promise<void>;
  /** What the submitter reads beside each question (`followUpLabel` of the request's type). */
  markedAs?: string | undefined;
}

const TYPE_WORDS: Record<FollowUpType, string> = { longText: 'Written answer', yesNo: 'Yes or no', singleChoice: 'One choice from a list' };

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  block: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: brand.slateGray },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline, alignItems: 'center' },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, alignItems: 'flex-start', alignSelf: 'stretch' },
  field: { alignSelf: 'stretch' },
});

export function AppFollowUps({ submissionId, requestName, onSend, markedAs = FOLLOW_UP_LABEL }: AppFollowUpsProps) {
  const list = useFollowUps(submissionId);
  if (list.isPending) return <AppPanel title="Follow-up questions">Loading the follow-up questions…</AppPanel>;
  if (list.isError) {
    return (
      <AppPanel title="Follow-up questions">
        <div role="alert">
          <AppMessageBar intent="warning" title="The follow-up questions could not be read.">
            Nothing was changed.{' '}
            <AppButton variant="secondary" onClick={() => void list.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      </AppPanel>
    );
  }
  return <Loaded submissionId={submissionId} data={list.data} requestName={requestName} onSend={onSend} markedAs={markedAs} />;
}

/** The question as a form: its words, and (for a choice) its options kept as they are. */
function EditQuestion({ initial, approveLabel, busy, onSubmit, onCancel }: { initial: { label: string; help?: string | undefined; type: FollowUpType; options?: string[] | undefined }; approveLabel: string; busy: boolean; onSubmit: (edit: FollowUpEdit) => void; onCancel: () => void }) {
  const styles = useStyles();
  const uid = useId();
  const [label, setLabel] = useState(initial.label);
  const [problem, setProblem] = useState<string | null>(null);
  const { Control } = fieldEntry('longText');
  return (
    <div className={styles.form}>
      <div className={styles.field}>
        <Control question={boxQuestion(`${uid}-label`, 'The question', 'longText', { constraints: { maxLength: 300 } })} value={label} onChange={(v) => setLabel(typeof v === 'string' ? v : '')} required error={problem ?? undefined} phiWarning={false} />
      </div>
      <div className={styles.actions}>
        <AppButton
          variant="primary"
          disabledFocusable={busy}
          aria-label={approveLabel}
          onClick={() => (label.trim().length < 5 ? setProblem('Write the question in at least a few words.') : onSubmit({ label: label.trim(), help: initial.help, type: initial.type, options: initial.options }))}
        >
          {approveLabel}
        </AppButton>
        <AppButton variant="ghost" onClick={onCancel}>
          Cancel
        </AppButton>
      </div>
    </div>
  );
}

function Loaded({ submissionId, data, requestName, onSend, markedAs }: { submissionId: string; data: FollowUpsResponse; requestName: string; markedAs: string; onSend: AppFollowUpsProps['onSend'] }) {
  const styles = useStyles();
  const uid = useId();
  const job = useDraftJob(submissionId, { task: 'followUps' }, FOLLOW_UPS_KEY(submissionId));
  const act = useFollowUpActions(submissionId);
  const [editing, setEditing] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [unsure, setUnsure] = useState<string | null>(null);
  // A message being sent, or whose send was lost, is not held: when that step is what changed the page, it is not shown as unsent.
  const held = useHoldWords('followUps:message', () => (sending || message.trim() === '' || message.trim() === unsure ? '' : `Message to the submitter (follow-ups): ${message}`));
  const doubt = usePanelDoubt(problem);
  const busy = act.decide.isPending || act.edit.isPending || act.withdraw.isPending || sending || doubt;
  const approved = data.followUps.filter((f) => f.status === 'approved');
  const earlier = data.followUps.filter((f) => f.status !== 'approved');
  const askBlocked = !data.request.allowed;
  const asking = job.state.kind === 'working';

  const guard = async (fn: () => Promise<unknown>): Promise<void> => {
    setProblem(null);
    try {
      await fn();
      setEditing(null);
    } catch (error) {
      setProblem(staffDecisionProblem(error).text);
    }
  };
  const decide = (p: FollowUpProposalView, decision: 'accept' | 'reject'): Promise<void> => guard(() => act.decide.mutateAsync({ suggestionId: p.suggestionId, body: { decision, expectedVersion: data.version } }));
  const optionLabels = (f: { options?: { label: string }[] | undefined }): string[] | undefined => f.options?.map((o) => o.label);

  const ids = approved.map((f) => f.id).filter((id) => selected.has(id));
  // After a lost answer the message may have gone: it is not sent again before the page has been read again.
  const canSend = ids.length > 0 && message.trim() !== '' && !busy;
  const send = async (): Promise<void> => {
    if (!canSend) return;
    setProblem(null);
    setSending(true);
    try {
      await onSend(ids, message.trim());
      held.saved();
      setSelected(new Set());
      setMessage('');
      await act.reread();
    } catch (error) {
      const f = toApiFailure(error);
      if (isAnswerLost(error)) setUnsure(message.trim());
      setProblem(isAnswerLost(error) ? LOST_TEXT : `${f.error?.blockedBy?.length ? f.error.blockedBy.join(' ') : f.message} Nothing was sent.`);
    } finally {
      setSending(false);
    }
  };
  const toggle = (id: string, on: boolean): void => setSelected((s) => (on ? new Set(s).add(id) : new Set([...s].filter((x) => x !== id))));
  const { Control: Check } = fieldEntry('multiChoice');
  const { Control: Message } = fieldEntry('longText');

  const status = (f: FollowUpView): string => {
    if (f.status === 'sent') return 'Sent, waiting for an answer';
    if (f.status === 'withdrawn') return 'Withdrawn';
    const a = f.answer;
    return typeof a === 'object' && a !== null && 'cannotAnswer' in a ? "Answered: the submitter can't answer this" : 'Answered';
  };

  return (
    <AppPanel title="Follow-up questions" aside={<span className={styles.small}>{requestName}</span>}>
      <div className={styles.stack}>
        <div role="status" aria-live="polite">
          {said}
        </div>
        <span className={styles.small}>The AI proposes questions and you decide each one. The submitter sees only the questions you approve and send, marked "{markedAs}".</span>

        {data.proposals.length > 0 ? (
          <div className={styles.block}>
            <ul className={styles.list} aria-label="Proposed questions">
              {data.proposals.map((p) => (
                <li key={p.suggestionId}>
                  <div className={styles.item} role="group" aria-label={`Proposed question: ${p.label}`}>
                  <div className={styles.line}>
                    <AppBadge variant="warning">Proposed by AI, not approved</AppBadge>
                    <Sparkle16Regular aria-hidden />
                    <span className={styles.small}>{TYPE_WORDS[p.type]}</span>
                  </div>
                  {editing === p.suggestionId ? (
                    <EditQuestion
                      initial={{ label: p.label, help: p.help, type: p.type, options: optionLabels(p) }}
                      approveLabel="Approve my edited question"
                      busy={busy}
                      onSubmit={(edited) => void guard(() => act.decide.mutateAsync({ suggestionId: p.suggestionId, body: { decision: 'edit', edited, expectedVersion: data.version } }))}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <p className={styles.text}>
                        <strong>{p.label}</strong>
                      </p>
                      {p.options ? <span className={styles.small}>{`Choices: ${p.options.map((o) => o.label).join(', ')}`}</span> : null}
                      <span>{`Why: ${p.rationale}`}</span>
                      {p.evidence.map((e) => (
                        <span key={e.quote} className={styles.small}>
                          {`From the request${e.source ? ` (${e.source})` : ''}: `}
                          <q>{e.quote}</q>
                        </span>
                      ))}
                      <div className={styles.actions}>
                        <AppButton variant="secondary" disabledFocusable={busy} aria-label={`Approve: ${p.label}`} onClick={() => void decide(p, 'accept')}>
                          Approve
                        </AppButton>
                        <AppButton variant="secondary" disabledFocusable={busy} aria-label={`Edit: ${p.label}`} onClick={() => setEditing(p.suggestionId)}>
                          Edit…
                        </AppButton>
                        <AppButton variant="secondary" disabledFocusable={busy} aria-label={`Reject: ${p.label}`} onClick={() => void decide(p, 'reject')}>
                          Reject
                        </AppButton>
                      </div>
                    </>
                  )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className={styles.actions}>
          <AppButton variant="secondary" disabledFocusable={askBlocked || asking} aria-describedby={askBlocked ? `${uid}-ask` : undefined} onClick={() => (!askBlocked && !asking ? job.start() : undefined)}>
            Propose follow-up questions with AI
          </AppButton>
          {askBlocked ? <AppReasons id={`${uid}-ask`} reasons={data.request.reasons} fold={3} lead="Not yet:" /> : <span className={styles.small}>{`Up to ${data.maxItems} questions at a time.`}</span>}
        </div>
        <AppDraftJobStatus state={job.state} what="follow-up questions" onRetry={job.start} none="The AI could not produce follow-up questions from this request." />

        {approved.length > 0 ? (
          <div className={styles.block}>
            <h3 className={styles.text}>Approved, ready to send</h3>
            <ul className={styles.list} aria-label="Approved questions">
              {approved.map((f) => (
                <li key={f.id}>
                  <div className={styles.item} role="group" aria-label={`Approved question: ${f.label}`}>
                  {editing === f.id ? (
                    <EditQuestion
                      initial={{ label: f.label, help: f.help, type: f.type, options: optionLabels(f) }}
                      approveLabel="Save my edited question"
                      busy={busy}
                      onSubmit={(edited) => void guard(() => act.edit.mutateAsync({ followUpId: f.id, body: { ...edited, expectedVersion: data.version } }))}
                      onCancel={() => setEditing(null)}
                    />
                  ) : (
                    <>
                      <Check
                        question={boxQuestion(`${uid}-${f.id}`, f.label, 'multiChoice', { options: [{ id: 'send', label: 'Send this question' }] })}
                        value={selected.has(f.id) ? { selected: ['send'] } : undefined}
                        onChange={(v) => toggle(f.id, typeof v === 'object' && v !== null && 'selected' in v && v.selected.includes('send'))}
                        required={false}
                        phiWarning={false}
                      />
                      <div className={styles.line}>
                        <AppBadge variant="info">Approved, not sent</AppBadge>
                        {f.editedByAnalyst ? <span className={styles.small}>Edited by you</span> : <span className={styles.small}>{TYPE_WORDS[f.type]}</span>}
                        <AppButton variant="ghost" disabledFocusable={busy} aria-label={`Edit approved: ${f.label}`} onClick={() => setEditing(f.id)}>
                          Edit…
                        </AppButton>
                        {withdrawing === f.id ? (
                          <>
                            <span className={styles.small}>Withdraw this question? It will not be sent, and the submitter never sees it.</span>
                            <AppButton
                              variant="danger"
                              disabledFocusable={busy}
                              aria-label={`Yes, withdraw: ${f.label}`}
                              onClick={() =>
                                void guard(async () => {
                                  await act.withdraw.mutateAsync({ followUpId: f.id, body: { expectedVersion: data.version } });
                                  setWithdrawing(null);
                                  setSelected((s) => new Set([...s].filter((x) => x !== f.id)));
                                  setSaid('The question was withdrawn. It will not be sent.');
                                })
                              }
                            >
                              Yes, withdraw
                            </AppButton>
                            <AppButton variant="ghost" aria-label={`Keep: ${f.label}`} onClick={() => setWithdrawing(null)}>
                              Keep it
                            </AppButton>
                          </>
                        ) : (
                          <AppButton variant="ghost" disabledFocusable={busy} aria-label={`Withdraw approved: ${f.label}`} onClick={() => setWithdrawing(f.id)}>
                            Withdraw…
                          </AppButton>
                        )}
                      </div>
                    </>
                  )}
                  </div>
                </li>
              ))}
            </ul>
            <div className={styles.form}>
              <div className={styles.field}>
                <Message question={boxQuestion(`${uid}-message`, 'Message to the submitter', 'longText', { constraints: { maxLength: 2000 } })} value={message} onChange={(v) => setMessage(typeof v === 'string' ? v : '')} required phiWarning={false} />
              </div>
              <div className={styles.actions}>
                <AppButton
                  variant="primary"
                  disabledFocusable={!canSend}
                  aria-describedby={ids.length === 0 ? `${uid}-send` : undefined}
                  onClick={() => void send()}
                >
                  {`Send ${ids.length} ${ids.length === 1 ? 'question' : 'questions'} to the submitter`}
                </AppButton>
                {ids.length === 0 ? <span id={`${uid}-send`} className={styles.small}>Select at least one approved question to send.</span> : message.trim() === '' ? <span className={styles.small}>Write a message to send them with.</span> : null}
              </div>
            </div>
          </div>
        ) : null}

        {earlier.length > 0 ? (
          <div className={styles.block}>
            <h3 className={styles.text}>Already sent</h3>
            <ul className={styles.list} aria-label="Sent questions">
              {earlier.map((f) => (
                <li key={f.id} className={styles.item}>
                  <span>{f.label}</span>
                  <span className={styles.small}>{status(f)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <PanelProblem problem={problem} notDone="That was not done." onClear={() => setProblem(null)} />
      </div>
    </AppPanel>
  );
}
