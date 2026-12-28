/**
 * Sent (`/submissions/:id/sent`): the confirmation, each fact said once (D-95). From the top: the heading with the tick, the reference
 * number, the picture (the request's title, a line to each IT domain it went to, with its mark), one sentence on what happens next, what
 * we do not do ("We do not send email"), and the way on. The lines are drawn once when it was just sent (`routedTo` comes with the
 * navigation) and are simply there when the page is opened again; a domain that arrives later (AI still reading) opens as a line
 * (moment 5), also the first one of a request that had none. The request is read again for that by itself for about a minute; a domain that
 * arrives is said in a polite live region, and the focus stays where it is. Only what the page already receives is used. The sentence on what happens
 * next is said only where the request's own workflow (its stage strip and its stage's words) makes it true; otherwise the stage's own
 * words are used.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { listInWords } from '@intake/shared/api/attachments';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppFold, AppRequestLines } from '../../components/motion/index.ts';
import { AppStateMark } from '../../components/progress/AppStateMark.tsx';
import { UnsentWords } from '../../components/submission/UnsentWords.tsx';
import { useFollowedSubmission } from '../../hooks/queries/useFollowedSubmission.ts';
import type { StateName } from '../../components/progress/stateWords.ts';
import { text as ink } from '../../theme/semantic.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { SentPicture } from './SentPicture.tsx';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from './pageState.tsx';

const MARK: Record<'awaiting' | 'signedOff' | 'needsReReview', StateName> = { awaiting: 'waiting', signedOff: 'signedOff', needsReReview: 'again' };

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  head: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle, margin: 0, outlineStyle: 'none' },
  reference: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  small: { ...textStyle.small, color: ink.muted },
  referenceNumber: { ...textStyle.heading, letterSpacing: '0.04em' },
  live: { ...visuallyHidden },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.field, rowGap: density.gap.inline },
});

export function Sent() {
  const styles = useStyles();
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const state = location.state as { reply?: string; routedTo?: string[]; drawn?: true } | null;
  const submission = useFollowedSubmission(id, state?.reply === undefined);
  const subView = submission.data && isSubmitterView(submission.data) ? submission.data.view : undefined;
  // The reply is known from the page before, or from the request itself when this page is opened again: its last move was the reply.
  const reply = state?.reply ?? (subView?.history.at(-1)?.action === 'respondInfo' ? (subView.infoRequest?.askedBy ?? 'The intake team') : undefined);
  // Where it went, when the request's answers routed it: the IT domains, or the intake coordinator when none was needed.
  const routedTo = state?.routedTo;
  // A question is open on it: nothing here may claim that it was answered.
  const asking = subView?.stage.id === 'moreInfo' ? subView.infoRequest?.askedBy : undefined;
  usePageTitle(asking ? 'A question for you' : reply ? 'Your answers were sent' : 'Your request was sent');

  const reviews = submission.data && isSubmitterView(submission.data) ? submission.data.view.domainReviews : undefined;
  // The domains of the lines: where it went when it was just sent, then any the request has since gained, each with its state when known.
  const lineDomains = useMemo(() => {
    if (reply) return [];
    const byLabel = new Map((reviews ?? []).map((r) => [r.label, r]));
    const labels = [...(routedTo ?? []), ...(reviews ?? []).map((r) => r.label)];
    return [...new Set(labels)].map((label) => {
      const r = byLabel.get(label);
      return { id: label, label, state: r ? MARK[r.status] : undefined };
    });
  }, [reply, routedTo, reviews]);

  // What was there when the page opened: a domain that is not among them arrived while the person was here, and is said.
  const [first, setFirst] = useState<string[] | undefined>(undefined);
  if (first === undefined && submission.data !== undefined) setFirst(lineDomains.map((d) => d.label));
  const arrived = first === undefined ? [] : lineDomains.map((d) => d.label).filter((l) => !first.includes(l));

  // The lines are drawn once: when the page has been drawn with them, the history entry says so, so a reload shows them still.
  const draws = submission.isSuccess && (routedTo?.length ?? 0) > 0 && state?.drawn !== true && lineDomains.length > 0;
  useEffect(() => {
    if (draws) void navigate(`${location.pathname}${location.search}`, { replace: true, state: { ...state, drawn: true } });
    // Once, when the lines have first been drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draws]);

  // Once: a later read that fails and then works must not take the focus back.
  const ready = submission.data !== undefined;
  useEffect(() => {
    if (ready) headingRef.current?.focus({ preventScroll: true });
  }, [ready]);

  if (submission.isPending) return <Loading what="your request" />;
  if (submission.isError && submission.data === undefined) return <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  const v = submission.data.view;

  if (v.stage.id === 'draft') {
    return (
      <AppMessageBar intent="warning" title="This request has not been sent yet.">
        It is still a draft. <AppLink to={`/submissions/${v.id}/review`}>Check your answers and send it</AppLink>
      </AppMessageBar>
    );
  }
  if (asking) {
    return (
      <div className={styles.page}>
        <AppMessageBar intent="info" title={`${asking} has a question for you.`}>
          Your request was sent, and it waits for your answer. <AppLink to={`/submissions/${v.id}/respond`}>Answer it</AppLink>
        </AppMessageBar>
        <UnsentWords id={v.id} />
      </div>
    );
  }
  const n = lineDomains.length;
  const picture = reply !== undefined && v.domainReviews.length > 0;
  const strip = v.stageStrip;
  const inTriage = strip.some((st) => st.id === 'triage' && st.state === 'current') && /coordinator/i.test(v.whatHappensNext);
  // True only where this request's own workflow says so: a governance stage still ahead, or the coordinator's stage now.
  const next = reply
    ? inTriage
      ? `${reply} reads them and decides who reviews your request.`
      : `${reply} reads them. ${v.whatHappensNext}`.trim()
    : n > 0
      ? strip.some((st) => st.id === 'governance' && st.state === 'upcoming')
        ? 'When all have signed off, a governance body decides.'
        : v.whatHappensNext
      : inTriage
        ? 'The intake coordinator decides who reviews it.'
        : v.whatHappensNext;
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <AppStateMark state="signedOff" />
        <h1 tabIndex={-1} ref={headingRef} className={styles.title}>
          {reply ? 'Your answers were sent' : 'Your request was sent'}
        </h1>
      </div>
      <UnsentWords id={v.id} />
      {/* Without the picture (no IT domain, or a reply) nothing else names the request, so it is named here, once. */}
      {n === 0 ? <Text className={styles.small}>{v.title || 'Untitled idea'}</Text> : null}
      {v.reference ? (
        <div className={styles.reference}>
          <Text className={styles.small}>Reference number</Text>
          <Text className={styles.referenceNumber}>{v.reference}</Text>
        </div>
      ) : null}
      {/* Opens as a line when the first IT domain arrives while the page is open (moment 5); with domains from the start it is simply there. */}
      <AppFold open={n > 0} moment="line">
        <div>
          {n > 0 ? (
            <AppRequestLines
              request={v.title || 'Untitled idea'}
              domains={lineDomains}
              listLabel={`Sent to ${n} IT ${n === 1 ? 'domain' : 'domains'}`}
              animate={(routedTo?.length ?? 0) > 0 && state?.drawn !== true}
            />
          ) : null}
        </div>
      </AppFold>
      <div role="status" aria-live="polite" className={styles.live}>
        {arrived.length > 0 ? `Your request was ${first?.length ? 'also ' : ''}sent to ${listInWords(arrived)}.` : null}
      </div>
      {picture && submission.data && isSubmitterView(submission.data) ? <SentPicture view={v} definitionVersion={submission.data.definitionVersion} /> : null}
      {next ? <Text>{next}</Text> : null}
      <Text>We do not send email. If we have a question, it appears on your Home page.</Text>
      <div className={styles.actions}>
        <AppButton variant="primary" onClick={() => void navigate(`/submissions/${v.id}`)}>
          See this request
        </AppButton>
        <AppButton variant="secondary" onClick={() => void navigate('/')}>
          Home
        </AppButton>
      </div>
    </div>
  );
}
