/**
 * TryRulePane (ADR-S9): the draft's routing rules tried on the requests already sent, on the server, with rules only. It asks 600 ms after an
 * edit is SAVED and follows the saved revision. The answer for an older revision is never shown as the answer for a newer one: while the
 * newer is on its way, or an edit is not saved yet, the last result stays but says it is older, is dimmed, and is not announced. One polite
 * announcement is made for each result that is current. A failure stays inside the pane: the rest of the editor keeps working.
 */
import { makeStyles } from '@fluentui/react-components';
import type { Definition } from '@intake/shared/definitions/types';
import { useEffect, useState } from 'react';
import { useRoutingTrial } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { TryRuleResult, headlineOf } from './TryRuleResult.tsx';

/** How long after an edit is saved the pane asks, so a run of edits is one question. */
export const ASK_AFTER_MS = 600;

export interface TryRulePaneProps {
  typeId: string;
  /** The routing rule being edited: its domain is named first. */
  domain: string;
  /** The saved revision of the draft. */
  revision: number;
  /** An edit is not saved yet (on its way, failed, or waiting): the result is the one before it. */
  unsaved: boolean;
  definition: Definition;
  /** Reads the draft again (another admin saved). Offered beside the words that say so; unavailable while an edit of mine is not saved, so nothing typed is lost. */
  onReadAgain?: (() => Promise<boolean>) | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  older: { opacity: 0.55 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  line: { ...textStyle.body, margin: 0 },
  hidden: visuallyHidden,
});

export function TryRulePane({ typeId, domain, revision, unsaved, definition, onReadAgain }: TryRulePaneProps) {
  const styles = useStyles();
  const [asked, setAsked] = useState(revision);
  useEffect(() => {
    if (unsaved || revision === asked) return undefined;
    const t = setTimeout(() => setAsked(revision), ASK_AFTER_MS);
    return () => clearTimeout(t);
  }, [revision, unsaved, asked]);

  const q = useRoutingTrial(typeId, asked);
  const [readFailed, setReadFailed] = useState(false);
  const failure = q.isError ? toApiFailure(q.error) : null;
  const older = q.isPlaceholderData || unsaved || asked !== revision;

  if (failure !== null && !q.isPlaceholderData) {
    if (failure.status === 422) {
      const byRule = Object.entries(failure.error?.fieldErrors ?? {}).filter(([k]) => k.startsWith('routingRule:'));
      const labelOf = (id: string): string => definition.domains.find((d) => d.id === id)?.label ?? id;
      const mine = byRule.some(([k]) => k === `routingRule:${domain}`);
      const lines =
        byRule.length > 0
          ? byRule.flatMap(([k, list]) => list.map((m) => (mine && byRule.length === 1 ? m : `${labelOf(k.slice('routingRule:'.length))}: ${m}`)))
          : (failure.error?.blockedBy ?? [failure.message]);
      return (
        <div className={styles.root}>
          <AppMessageBar intent="warning" title={mine ? 'This rule cannot be tried yet.' : 'The rules cannot be tried yet.'}>
            {lines.map((w) => (
              <p key={w} className={styles.line}>
                {w}
              </p>
            ))}
          </AppMessageBar>
        </div>
      );
    }
    return (
      <div className={styles.root}>
        <AppMessageBar intent="error" title="The rule could not be tried.">
          <p className={styles.line}>The rest of the editor still works.</p>
        </AppMessageBar>
        <div>
          <AppButton variant="secondary" onClick={() => void q.refetch()}>
            Try again
          </AppButton>
        </div>
      </div>
    );
  }
  if (q.data === undefined) return <p className={styles.line}>Trying the rule on past requests…</p>;

  const result = q.data;
  // The server tried a newer draft than this page shows (another admin saved): its answer is not the result of what is on this page.
  const newer = result.revision > revision;
  return (
    <div className={styles.root}>
      {older ? (
        <p className={styles.note}>{unsaved ? 'Your edit is not saved yet. This is the result before it.' : 'Trying your latest edit. This is the result before it.'}</p>
      ) : null}
      {newer ? (
        <div className={styles.root}>
          <p className={styles.line}>Someone else has changed the draft since this page was read. Read the draft again to try the rules as they are now.</p>
          {onReadAgain ? (
            <div>
              <AppButton variant="secondary" disabledFocusable={unsaved} onClick={unsaved ? undefined : () => void onReadAgain().then((ok) => setReadFailed(!ok))}>
                Read the draft again
              </AppButton>
              {unsaved ? <p className={styles.note}>Your edit is not saved yet. Read it again once it is.</p> : null}
              {readFailed ? (
                <p role="alert" className={styles.note}>
                  The draft could not be read. Nothing was changed. Try again.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div data-testid="trial-result" aria-busy={older} className={older ? styles.older : undefined}>
          <TryRuleResult result={result} domain={domain} definition={definition} />
        </div>
      )}
      <div>
        <p className={styles.note}>Tried on the rules alone.</p>
        <p className={styles.note}>Requests already sent keep their routing.</p>
      </div>
      <p role="status" aria-live="polite" className={styles.hidden}>
        {older || newer || result.tried === 0 ? '' : headlineOf(result)}
      </p>
    </div>
  );
}
