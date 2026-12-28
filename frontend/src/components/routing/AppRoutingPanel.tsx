/**
 * AppRoutingPanel: which IT domains review this request, and why (D-11, D-14, D-48). Every domain shows its
 * state in words (routed, not routed, needs your decision, cannot be decided yet) and the reason in plain
 * words, visible by default. Innovation is decided by hand and says so. Project Management is decided after
 * the others and says what it waited for. Adding or removing a domain asks for a reason (Dyn-5). The panel
 * says whether the routing the submitter and reviewers see is confirmed, and is stale when answers changed
 * since; the request cannot go to domain review until it is confirmed and current.
 *
 * Domains that are not routed are not nine buttons: one "Add IT domains…" opens a single dialog (several domains, one reason, D-77)
 * and the domains with the reason each was not routed sit in a closed "Not routed (n)" list. While the IT domains review the request
 * the coordinator may add but not remove (`canAdd` without `canChange`): there is no remove control.
 */
import { makeStyles } from '@fluentui/react-components';
import type { AiRoutingCheckView, RoutingDomainRow, RoutingPreview } from '@intake/shared/api/workspace';
import { useId, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge, AppButton, AppDisclosure, AppMessageBar } from '../common/index.ts';
import type { AppBadgeVariant } from '../common/index.ts';
import { AppPanel } from '../reviewer/AppPanel.tsx';
import { AppReasonDialog } from '../reviewer/AppReasonDialog.tsx';
import { AppReasons } from '../reviewer/AppReasons.tsx';
import { AppAddDomainsDialog } from './AppAddDomainsDialog.tsx';
import { AppAiAddedNote, aiCheckLine } from './AppAiAddedNote.tsx';

export interface AppRoutingPanelProps {
  routing: RoutingPreview;
  requestName: string;
  /** Domains with an open misroute flag (resolved at the top of the screen). */
  flaggedDomains: ReadonlySet<string>;
  onDecide: (domain: string, kind: 'override' | 'manual', routed: boolean, reason: string) => Promise<void>;
  /** Adds the domains with one reason (one history entry each). */
  onAdd: (domains: string[], reason: string) => Promise<void>;
  onClear: (domain: string, kind: 'override' | 'manual', reason: string) => Promise<void>;
  onConfirm: () => Promise<void>;
  describeError: (error: unknown) => string;
  /** The newest AI check of this request (ARCH ai-routing-adds): one status line over the rows. Absent when no check ran. */
  aiCheck?: AiRoutingCheckView | undefined;
  /** Who decided, when the decision holds no name: `intakeRoleInText` of the request's type. */
  decider?: string | undefined;
  /**
   * Opens the "Add IT domains" dialog with that domain ticked (used by the kept-checks panel). A new `token` asks again; the dialog
   * opens only when the domain is on the screen and can be added.
   */
  addRequest?: { domain: string; token: number; /** The button that asked: Escape and Cancel give focus back to it. */ opener?: HTMLElement } | null;
}

type Choice =
  | { type: 'decide'; row: RoutingDomainRow; routed: boolean }
  | { type: 'clear'; row: RoutingDomainRow };

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  name: { ...textStyle.labelDense },
  text: { margin: 0, ...textStyle.body },
  muted: { ...textStyle.small, color: brand.slateGray },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  confirm: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start' },
  notRouted: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

const rank = (r: RoutingDomainRow): number => (r.routed === null ? 0 : r.routed ? 1 : 2);

export function stateOf(r: RoutingDomainRow): { word: string; variant: AppBadgeVariant } {
  if (r.routed === true) return { word: 'Routed', variant: 'success' };
  if (r.routed === false) return { word: 'Not routed', variant: 'neutral' };
  return r.mode === 'manual' ? { word: 'Needs your decision', variant: 'warning' } : { word: 'Cannot be decided yet', variant: 'warning' };
}

export function AppRoutingPanel({ routing, requestName, flaggedDomains, onDecide, onAdd, onClear, onConfirm, describeError, aiCheck, addRequest, decider = 'the analyst' }: AppRoutingPanelProps) {
  const styles = useStyles();
  const uid = useId();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [adding, setAdding] = useState<{ preselected: readonly string[]; opener?: HTMLElement } | null>(null);
  const addActions = useRef<HTMLDivElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const mayAdd = routing.canAdd ?? routing.canChange;
  const all = [...routing.rows].sort((a, b) => rank(a) - rank(b));
  // Not routed: one compact list and one dialog, not a button on every row.
  const rows = all.filter((r) => r.routed !== false);
  const notRouted = all.filter((r) => r.routed === false);
  const { confirmation } = routing;
  const waiting = routing.pending.map((p) => `${p.label}: decision needed`);
  const checkLine = aiCheckLine(aiCheck);
  const counts = `${routing.routedDomains.length} routed, ${notRouted.length} not routed${routing.pending.length > 0 ? `, ${routing.pending.length} undecided` : ''}`;

  const confirm = async (): Promise<void> => {
    setConfirming(true);
    setConfirmError(null);
    try {
      await onConfirm();
    } catch (error) {
      setConfirmError(describeError(error));
    } finally {
      setConfirming(false);
    }
  };

  const decide = (row: RoutingDomainRow, routed: boolean): void => setChoice({ type: 'decide', row, routed });
  // A new request token opens the dialog once (state adjusted while rendering, not in an effect).
  const [handledToken, setHandledToken] = useState<number | undefined>(addRequest?.token);
  if (addRequest && addRequest.token !== handledToken) {
    setHandledToken(addRequest.token);
    const row = routing.rows.find((r) => r.domain === addRequest.domain);
    if (row && mayAdd && row.routed === false) setAdding({ preselected: [addRequest.domain], ...(addRequest.opener ? { opener: addRequest.opener } : {}) });
  }
  /** Closing the dialog hands focus back to the button that opened it (when that button is still there). */
  const closeAdding = (): void => {
    const opener = adding?.opener;
    setAdding(null);
    setTimeout(() => (opener?.isConnected ? opener : addActions.current?.querySelector('button'))?.focus(), 0);
  };
  const changed = (r: RoutingDomainRow): RoutingDomainRow['manualDecision'] => (r.mode === 'manual' ? r.manualDecision : r.override);

  // True in both cases: the answers alone routed it, or the AI added a domain after them.
  const aiAddedLabels = rows.filter((r) => changed(r)?.source === 'ai' && r.routed === true).map((r) => r.label);
  const joinLabels = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] as string}`);

  const dialog = (() => {
    if (!choice) return null;
    const { row } = choice;
    const kind = row.mode === 'manual' ? 'manual' : 'override';
    if (choice.type === 'clear') {
      return (
        <AppReasonDialog
          title={`Remove the ${kind === 'manual' ? 'decision' : 'override'} for ${row.label}: ${requestName}`}
          intro={<p className={styles.text}>{kind === 'manual' ? `${row.label} goes back to waiting for your decision.` : `${row.label} goes back to what the rule says: ${row.computedReason}`}</p>}
          reasonLabel="Why are you removing it?"
          confirmLabel={`Remove the ${kind === 'manual' ? 'decision' : 'override'} for ${row.label}`}
          describeError={describeError}
          onCancel={() => setChoice(null)}
          onConfirm={async (reason) => {
            await onClear(row.domain, kind, reason);
            setChoice(null);
          }}
        />
      );
    }
    const verb = kind === 'manual' ? (choice.routed ? `Route to ${row.label}` : `Do not route to ${row.label}`) : choice.routed ? `Add ${row.label}` : `Remove ${row.label}`;
    return (
      <AppReasonDialog
        title={`${verb}: ${requestName}`}
        intro={<p className={styles.text}>{kind === 'manual' ? 'The app does not decide this domain. Your decision and reason are recorded and the submitter sees them.' : `The rule says: ${row.computedReason} Your reason is recorded and the submitter sees it.`}</p>}
        reasonLabel={choice.routed ? `Why should ${row.label} review it?` : `Why should ${row.label} not review it?`}
        confirmLabel={verb}
        describeError={describeError}
        onCancel={() => setChoice(null)}
        onConfirm={async (reason) => {
          await onDecide(row.domain, kind, choice.routed, reason);
          setChoice(null);
        }}
      />
    );
  })();

  return (
    <AppPanel title="Routing" aside={<span className={styles.muted}>{counts}</span>}>
      {checkLine ? <p className={styles.text}>{checkLine}</p> : null}
      {confirmation.state === 'stale' ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="Routing changed after you confirmed it.">
            {confirmation.reasons.join(' ')} Confirm it again before sending the request to domain review.
          </AppMessageBar>
        </div>
      ) : null}
      <div className={styles.confirm}>
        {routing.confirmationNeeded === false ? (
          <span className={styles.text}>{`The requester's answers routed this request${aiAddedLabels.length > 0 ? `, and the AI added ${joinLabels(aiAddedLabels)}` : ''}. Nobody has to confirm it.`}</span>
        ) : confirmation.state === 'confirmed' ? (
          <span className={styles.text}>{`Routing is confirmed${confirmation.by ? ` by ${confirmation.by}` : ''}.`}</span>
        ) : confirmation.state === 'notConfirmed' ? (
          <span className={styles.text}>Routing is not confirmed yet.</span>
        ) : null}
        {routing.confirmationNeeded !== false && confirmation.state !== 'confirmed' && routing.canChange ? (
          <>
            <AppButton variant="secondary" disabledFocusable={!routing.determined || confirming} aria-describedby={!routing.determined ? `${uid}-wait` : undefined} onClick={!routing.determined || confirming ? undefined : () => void confirm()}>
              Confirm routing
            </AppButton>
            {!routing.determined ? <AppReasons id={`${uid}-wait`} lead="Waiting for:" reasons={waiting} fold={4} /> : null}
          </>
        ) : null}
        {!routing.canChange && routing.changeBlockedReason ? <span className={styles.muted}>{routing.changeBlockedReason}</span> : null}
        {confirmError ? (
          <div role="alert">
            <AppMessageBar intent="error" title="Routing was not confirmed.">
              {confirmError}
            </AppMessageBar>
          </div>
        ) : null}
      </div>

      <ul className={styles.list}>
        {rows.map((r) => {
          const s = stateOf(r);
          const decision = changed(r);
          // A domain the AI added: marked in words, with its three-part reason on the row; the fixed reason and "Overridden by AI assistant" would only repeat it.
          const aiAdded = decision?.source === 'ai' && r.routed === true;
          return (
            <li key={r.domain} className={styles.row}>
              <div className={styles.head}>
                <span className={styles.name}>{r.label}</span>
                <AppBadge variant={s.variant}>{s.word}</AppBadge>
                {aiAdded ? <AppBadge variant="info">Added by AI</AppBadge> : null}
                {r.mode === 'manual' ? <AppBadge variant="info">Decided by hand</AppBadge> : null}
                {flaggedDomains.has(r.domain) ? <AppBadge variant="danger">Flagged as misrouted</AppBadge> : null}
              </div>
              {r.mode === 'manual' ? (
                <>
                  {r.notice ? <p className={styles.text}>{r.notice}</p> : null}
                  {r.factLabels.length > 0 ? <span className={styles.muted}>{`Facts to look at: ${r.factLabels.join('; ')}.`}</span> : null}
                </>
              ) : null}
              {r.pass === 2 ? <span className={styles.muted}>Decided after the other domains, from how many of them are routed and the estimated hours.</span> : null}
              {aiAdded ? (
                decision.ai ? <AppAiAddedNote ai={decision.ai} reviewing={!routing.canChange} /> : null
              ) : (
                <>
                  {r.reason ? <p className={styles.text}>{r.reason}</p> : null}
                  {decision ? <span className={styles.muted}>{`${r.mode === 'manual' ? 'Decided' : 'Overridden'} by ${decision.by ?? decider}.`}</span> : null}
                </>
              )}
              {r.routed === null && r.missingFacts.length > 0 && r.mode === 'computed' ? <span className={styles.muted}>{`Waiting for: ${r.missingFacts.join('; ')}.`}</span> : null}
              {routing.canChange ? (
                <div className={styles.actions}>
                  {r.mode === 'manual' ? (
                    <>
                      <AppButton variant="secondary" onClick={() => decide(r, true)}>{`Route to ${r.label}…`}</AppButton>
                      <AppButton variant="secondary" onClick={() => decide(r, false)}>{`Do not route to ${r.label}…`}</AppButton>
                    </>
                  ) : r.routed === true ? (
                    <AppButton variant="secondary" onClick={() => decide(r, false)}>{`Remove ${r.label}…`}</AppButton>
                  ) : null}
                  {decision && !aiAdded ? (
                    <AppButton variant="ghost" onClick={() => setChoice({ type: 'clear', row: r })}>{`Remove the ${r.mode === 'manual' ? 'decision' : 'override'} for ${r.label}…`}</AppButton>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {mayAdd && notRouted.length > 0 ? (
        <div ref={addActions} className={styles.actions}>
          <AppButton variant="secondary" onClick={() => setAdding({ preselected: [] })}>
            Add IT domains…
          </AppButton>
        </div>
      ) : null}
      {notRouted.length > 0 ? (
        <AppDisclosure title="Not routed" count={notRouted.length}>
          <ul className={styles.notRouted}>
            {notRouted.map((r) => {
              const decision = changed(r);
              return (
                <li key={r.domain} className={styles.row}>
                  <div className={styles.head}>
                    <span className={styles.name}>{r.label}</span>
                    {r.mode === 'manual' ? <AppBadge variant="info">Decided by hand</AppBadge> : null}
                    {flaggedDomains.has(r.domain) ? <AppBadge variant="danger">Flagged as misrouted</AppBadge> : null}
                  </div>
                  {r.reason ? <p className={styles.text}>{r.reason}</p> : null}
                  {decision ? <span className={styles.muted}>{`${r.mode === 'manual' ? 'Decided' : 'Overridden'} by ${decision.by ?? decider}.`}</span> : null}
                  {routing.canChange && decision ? (
                    <div className={styles.actions}>
                      <AppButton variant="ghost" onClick={() => setChoice({ type: 'clear', row: r })}>{`Remove the ${r.mode === 'manual' ? 'decision' : 'override'} for ${r.label}…`}</AppButton>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </AppDisclosure>
      ) : null}
      {adding ? (
        <AppAddDomainsDialog
          requestName={requestName}
          domains={notRouted.map((r) => ({ domain: r.domain, label: r.label, reason: r.reason || r.computedReason }))}
          preselected={adding.preselected}
          reviewing={!routing.canChange}
          describeError={describeError}
          onCancel={closeAdding}
          onAdd={async (domains, reason) => {
            await onAdd(domains, reason);
            closeAdding();
          }}
        />
      ) : null}
      {dialog}
    </AppPanel>
  );
}
