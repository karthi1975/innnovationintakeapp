/**
 * Sent (`/submissions/:id/sent`): the confirmation. Gulf of evaluation: it says the request was received,
 * gives the reference number, says who has it now and what happens next, and says what we do not do
 * ("We do not send email") and where anything needed from the person will appear.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { CheckmarkCircle20Filled } from '@fluentui/react-icons';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { holderOf } from '../../components/submission/holder.ts';
import { AppStatusBlock } from '../../components/submission/index.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from './pageState.tsx';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  head: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline },
  title: { ...textStyle.pageTitle, outlineStyle: 'none' },
  ok: { color: statusTint.success.border },
  reference: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    backgroundColor: statusTint.success.background,
    color: statusTint.success.foreground,
    ...border(statusTint.success.border),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
  },
  referenceNumber: { ...textStyle.heading, letterSpacing: '0.04em' },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.field, rowGap: density.gap.inline },
});

export function Sent() {
  const styles = useStyles();
  const { id = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const submission = useSubmission(id);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const state = location.state as { reply?: string; routedTo?: string[] } | null;
  const reply = state?.reply;
  // Where it went, when the request's answers routed it: the IT domains, or the intake coordinator when none was needed.
  const routedTo = state?.routedTo;
  usePageTitle(reply ? 'Your answers were sent' : 'Your request was sent');
  const ready = submission.data !== undefined;
  useEffect(() => {
    if (ready) headingRef.current?.focus();
  }, [ready]);

  if (submission.isPending) return <Loading what="your request" />;
  if (submission.isError) return <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  const v = submission.data.view;

  if (v.stage.id === 'draft') {
    return (
      <AppMessageBar intent="warning" title="This request has not been sent yet.">
        It is still a draft. <AppLink to={`/submissions/${v.id}/review`}>Check your answers and send it</AppLink>
      </AppMessageBar>
    );
  }
  const who = holderOf(v, false);
  const domainNames = routedTo ?? (reply ? [] : v.domainReviews.map((r) => r.label));
  const wentTo =
    routedTo !== undefined && routedTo.length === 0 && !reply
      ? 'No additional IT domain review is needed based on your answers. Your request went to the intake coordinator, who will tell you how it will be handled.'
      : domainNames.length > 0
        ? `Your request was sent to ${domainNames.length} IT ${domainNames.length === 1 ? 'domain' : 'domains'}: ${domainNames.join(', ')}.`
        : null;
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <CheckmarkCircle20Filled aria-hidden className={styles.ok} />
        <h1 tabIndex={-1} ref={headingRef} className={styles.title}>
          {reply ? 'Your answers were sent' : 'Your request was sent'}
        </h1>
      </div>
      {reply ? <Text>{`Your answers went to ${reply}.`}</Text> : null}
      {v.reference ? (
        <div className={styles.reference}>
          <Text>Your reference number. Keep it if you need to ask about this request.</Text>
          <Text className={styles.referenceNumber}>{v.reference}</Text>
        </div>
      ) : null}
      {wentTo ? <Text>{wentTo}</Text> : null}
      <AppStatusBlock
        label="Where your request is now"
        rows={[
          { term: 'Request', detail: v.title || 'Untitled idea' },
          { term: 'Where it is', detail: v.stage.label },
          { term: 'Who has it now', detail: who },
          { term: 'What happens next', detail: v.whatHappensNext },
        ]}
      />
      <Text>We do not send email. Anything we need from you appears under “Waiting for you” on the start page when you sign in.</Text>
      <div className={styles.actions}>
        <AppButton variant="primary" onClick={() => void navigate(`/submissions/${v.id}`)}>
          See this request
        </AppButton>
        <AppButton variant="secondary" onClick={() => void navigate('/')}>
          Back to the start page
        </AppButton>
      </div>
    </div>
  );
}
