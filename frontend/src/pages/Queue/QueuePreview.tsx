/**
 * The preview beside the work list: what matters for the next step of the selected request, and the one strong button that takes it.
 * The words that disagree are marked with the evidence parts. Everything the list already holds (the reason, who waits, the domains)
 * is drawn without a read; only a disagreement or a flag needs the request's workspace view, and that is read when it is selected.
 * "Assign to me" is quiet beside the button; the page owns the write and the done note.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { WorkItem } from '@intake/shared/api/workspace';
import type { ReactElement, ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { AppMarkedText } from '../../components/evidence/AppMarkedText.tsx';
import { AppButton, AppDoneNote } from '../../components/common/index.ts';
import { AppDomainStates } from '../../components/progress/index.ts';
import { waitWords } from '../../components/queue/index.ts';
import { useQueuePreview } from '../../hooks/queries/useQueues.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text as ink } from '../../theme/semantic.ts';

/** The step the person takes next, and where it is taken. The list opens the same place. */
export function nextStep(item: WorkItem): { label: string; href: string } {
  const workspace = `/submissions/${item.id}/workspace`;
  switch (item.why.kind) {
    case 'conflict':
    case 'flag':
      return { label: 'Settle it', href: workspace };
    case 'chooseReviewers':
      return { label: 'Decide where', href: workspace };
    case 'chooseBody':
      return { label: 'Send to governance', href: workspace };
    case 'waitingGovernance':
      return { label: 'Record the decision', href: `/submissions/${item.id}/governance` };
    default:
      return { label: 'Open the request', href: workspace };
  }
}

const useStyles = makeStyles({
  body: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  title: { ...textStyle.heading, margin: 0, overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: ink.muted, margin: 0 },
  why: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  facts: { margin: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  term: { ...textStyle.small, color: ink.muted },
  detail: { ...textStyle.body, margin: 0, overflowWrap: 'anywhere' },
  dock: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.inline, paddingTop: density.gap.inline },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
});

/** Who has the request, in words. */
export const assigneeWords = (item: WorkItem): string => (item.assignedToMe ? 'Assigned to you' : item.assignee ? `Assigned to ${item.assignee.name}` : 'Not assigned');

export function QueuePreviewBody({ item, wrapTitle, hideAssignee = false }: { item: WorkItem; wrapTitle?: ((title: ReactElement<{ className?: string | undefined }>) => ReactNode) | undefined; /** The done note beside already says who has it now. */ hideAssignee?: boolean }) {
  const styles = useStyles();
  const kind = item.why.kind;
  const needsRead = kind === 'conflict' || kind === 'flag';
  const view = useQueuePreview(item.id, needsRead);
  const kept = view.data?.keptChecks?.[0];
  const flag = view.data?.misrouteFlags.find((f) => f.status === 'open' && (item.why.kind !== 'flag' || f.domain === item.why.domain)) ?? view.data?.misrouteFlags.find((f) => f.status === 'open');
  return (
    <div className={styles.body}>
      <div className={styles.stack}>
        <h3 className={styles.title}>
          {item.reference ? `${item.reference} ` : null}
          {wrapTitle ? wrapTitle(<span>{item.title}</span>) : item.title}
        </h3>
        <p className={styles.small}>{item.submitterName}</p>
        {hideAssignee ? null : <p className={styles.small}>{assigneeWords(item)}</p>}
      </div>
      <p className={styles.why}>{waitWords(item)}</p>
      {needsRead && view.isPending ? <p className={styles.small}>Loading…</p> : null}
      {needsRead && view.isError ? (
        <div className={styles.stack}>
          <p className={styles.detail}>We could not read this request here.</p>
          <div>
            <AppButton variant="secondary" onClick={() => void view.refetch()}>
              Try again
            </AppButton>
          </div>
        </div>
      ) : null}
      {kind === 'conflict' && kept ? (
        <dl className={styles.facts}>
          <div>
            <dt className={styles.term}>{kept.questionLabel}</dt>
            <dd className={styles.detail}>
              <AppMarkedText text={kept.answerLabel} range="whole" on />
            </dd>
          </div>
          {kept.quote ? (
            <div>
              <dt className={styles.term}>In their own words</dt>
              <dd className={styles.detail}>
                <AppMarkedText text={kept.quote} range="whole" on />
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {kind === 'flag' && flag ? (
        <dl className={styles.facts}>
          <div>
            <dt className={styles.term}>{`${flag.by.name}, ${flag.domainLabel}`}</dt>
            <dd className={styles.detail}>{`\u201C${flag.reason}\u201D`}</dd>
          </div>
        </dl>
      ) : null}
      {item.domains?.length ? <AppDomainStates domains={item.domains} /> : null}
    </div>
  );
}

export interface QueuePreviewDockProps {
  item: WorkItem;
  /** Where the button goes. Default: where the step of `item` is taken (the page gives where the request is now). */
  href?: string | undefined;
  /** Opens the request. Absent: the page goes there at once. The page uses it to start the travelling title first. */
  onOpen?: ((href: string) => void) | undefined;
  /** Assign is on its way. */
  busy: boolean;
  onAssign: () => void;
  /** What was just done to this request, and the way back. */
  done?: { text: string; undo?: (() => void) | undefined } | undefined;
}

export function QueuePreviewDock({ item, href, busy, onAssign, done, onOpen }: QueuePreviewDockProps) {
  const styles = useStyles();
  const navigate = useNavigate();
  const step = nextStep(item);
  return (
    <div className={styles.stack}>
      {done ? <AppDoneNote focus text={done.text} undo={done.undo ? { label: 'Undo', onUndo: done.undo } : undefined} /> : null}
      <div className={styles.dock}>
        <AppButton variant="primary" onClick={() => (onOpen ?? navigate)(href ?? step.href)}>
          {step.label}
        </AppButton>
        {item.assignedToMe ? null : (
          <AppButton variant="ghost" id="queue-assign" disabledFocusable={busy} onClick={busy ? undefined : onAssign}>
            {item.assignee ? `Take over from ${item.assignee.name}` : 'Assign to me'}
          </AppButton>
        )}
      </div>
    </div>
  );
}
