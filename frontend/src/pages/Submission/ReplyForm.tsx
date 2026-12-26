/**
 * The reply page (S29), one page: who asked and the message, the questions asked again with the old answer in them, the follow-ups, the reply
 * and the foot. Two forms are saved from it (`round1` and `infoResponse`) by one autosave. A question asked again keeps its old answer, and the
 * person has seen it because everything stands on this page.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { HelpAsIconContext } from '../../components/fields/AppFieldFrame.tsx';
import { AppSaveStatus } from '../../components/layout/AppSaveStatus.tsx';
import { AppFormRenderer } from '../../components/renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../../components/renderer/types.ts';
import { FormReadAgain } from '../../components/submission/FormReadAgain.tsx';
import { LeaveGuard } from '../../components/submission/LeaveGuard.tsx';
import { SendNotice } from '../../components/submission/SendNotice.tsx';
import { useSend } from '../../components/submission/useSend.ts';
import { SaveProblems } from '../../components/submission/SaveProblems.tsx';
import { formatWhen, plural } from '../../components/submission/format.ts';
import { answersOf } from '../../components/submission/resume.ts';
import { useReadCurrentAnswers } from '../../hooks/queries/useSubmissions.ts';
import { useAutosave } from '../../hooks/useAutosave.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text as ink } from '../../theme/semantic.ts';
import { AnsweredEarlier } from './AnsweredEarlier.tsx';
import { EarlierQuestions } from './EarlierQuestions.tsx';
import { ASKED_VIEW_ID, REPLY_VIEW_ID, answeredBefore, formOf, replyFormOf } from './replyForm.ts';
import { ReplyLayout, ReplyWhoContext } from './ReplyLayout.tsx';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.form },
  top: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  muted: { ...textStyle.small, color: ink.muted },
  quote: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
});

export function ReplyForm(props: { submission: SubmitterSubmissionResponse; base: FormDefinition }) {
  const onReadRef = useRef<() => void>(() => undefined);
  return (
    <FormReadAgain id={props.submission.view.id} onReadRef={onReadRef}>
      <Reply {...props} onReadRef={onReadRef} />
    </FormReadAgain>
  );
}

function Reply({ submission, base, onReadRef }: { submission: SubmitterSubmissionResponse; base: FormDefinition; onReadRef: React.RefObject<() => void> }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const v = submission.view;
  const info = v.infoRequest!;
  // Taken once, when the page opens: the old answers are not rewritten while the person types.
  const [before] = useState(() => answeredBefore(base, info, answersOf(v.answers)));
  const form = useMemo(() => replyFormOf(base, info, before), [base, info, before]);
  const readCurrent = useReadCurrentAnswers(v.id);
  const auto = useAutosave({
    submissionId: v.id,
    viewId: ASKED_VIEW_ID,
    viewIdOf: formOf,
    definition: form.definition,
    initialAnswers: answersOf(v.answers),
    initialVersion: submission.version,
    readCurrent,
  });
  // The one place the reply is sent from: lost answer, offline and Reload are its (NOTE-send-and-reply-lost-answer).
  const sending = useSend({
    submission,
    auto,
    finish: {
      kind: 'transition',
      transitionId: 'respondInfo',
      label: `Send my answers to ${info.askedBy}`,
      onDone: () => void navigate(`/submissions/${v.id}/sent`, { state: { reply: info.askedBy } }),
    },
  });
  useEffect(() => {
    onReadRef.current = sending.onRead;
  });
  const count = Math.max(info.askedQuestionIds.length + info.followUps.length, 1);
  const status = auto.status;
  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Text as="h1" className={styles.title}>{`Answer ${plural(count, 'question')}`}</Text>
        <Text className={styles.muted}>{`${info.askedBy} asked, ${formatWhen(info.at)}. About “${v.title || 'your request'}”${v.reference ? `, ${v.reference}` : ''}.`}</Text>
        {status.kind === 'idle' ? <span className={styles.muted}>Your answers are saved as you go.</span> : <AppSaveStatus status={status} onRetry={auto.retry} />}
      </div>
      <p className={styles.quote}>{`“${info.message}”`}</p>
      <EarlierQuestions rounds={v.earlierInfo} />
      <AnsweredEarlier items={info.answeredEarlier} />
      <SaveProblems auto={auto} />
      <SendNotice problem={sending.problem} reading={sending.reading} onReload={sending.reload} strong />
      <ReplyWhoContext.Provider value={info.askedBy}>
        <HelpAsIconContext.Provider value>
          <AppFormRenderer
            definition={form.definition}
            viewId={REPLY_VIEW_ID}
            layout={ReplyLayout}
            answers={auto.answers}
            fieldErrors={auto.fieldErrors}
            conflicts={auto.conflicts}
            onResolveConflict={auto.resolveConflict}
            onChange={auto.change}
            onBlur={() => void auto.flush()}
            onSubmit={() => void sending.send()}
            submitLabel={`Send my answers to ${info.askedBy}`}
            onSaveForLater={() => void auto.flush().then((saved) => saved && navigate('/'))}
          />
        </HelpAsIconContext.Provider>
      </ReplyWhoContext.Provider>
      <LeaveGuard auto={auto} />
    </div>
  );
}
