/**
 * AppKeptChecks: the answers the requester kept when sending although their own description seems to say otherwise
 * (ARCH-ai-assistance 2.2). For the intake coordinator only. Each line says what the requester kept and the sentence they
 * wrote, in words; the coordinator can add the domain the other answer would have routed (the routing panel's "Add IT domains"
 * dialog with that domain already ticked, and its reason; also while the IT domains review the request), or dismiss the line. It is a prompt to look, never a verdict: nothing is
 * changed until the coordinator acts.
 */
import { makeStyles } from '@fluentui/react-components';
import type { KeptCheckView } from '@intake/shared/api/workspace';
import { useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { AppPanel } from '../reviewer/AppPanel.tsx';
import { stopAfterQuote } from './AppAnswerChecks.tsx';

export interface AppKeptChecksProps {
  checks: readonly KeptCheckView[];
  /** A domain may be added now (the routing panel says why when not): also true while the IT domains review and routing cannot otherwise change. */
  canChangeRouting: boolean;
  /**
   * Opens the routing panel's "Add IT domains" dialog with that domain ticked. The question id says which check offered it: when the
   * add succeeds the screen closes that check (A10), so the coordinator does not also press Dismiss.
   */
  onAdd: (domain: string, questionId: string, opener: HTMLElement) => void;
  /** Moves focus to the routing panel (for a check that names no domain to add). */
  onChangeRouting: () => void;
  onDismiss: (questionId: string) => Promise<void>;
  describeError: (error: unknown) => string;
}

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  row: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  text: { margin: 0, ...textStyle.body },
  muted: { ...textStyle.small, color: brand.slateGray },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

/** The sentence for one kept check. Without a quote it names the phrase instead, as the attention item does. */
export function keptCheckLine(c: KeptCheckView): string {
  const said = c.quote !== undefined ? `says “${c.quote}”` : `mentions “${c.phrase}”`;
  const stop = c.quote !== undefined ? stopAfterQuote(c.quote) : '.';
  return `The requester kept “${c.answerLabel}” for “${c.questionLabel}” although the description ${said}${stop}`;
}

export function AppKeptChecks({ checks, canChangeRouting, onAdd, onChangeRouting, onDismiss, describeError }: AppKeptChecksProps) {
  const styles = useStyles();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (checks.length === 0) return null;

  const dismiss = async (c: KeptCheckView): Promise<void> => {
    setBusy(c.questionId);
    setError(null);
    try {
      await onDismiss(c.questionId);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <AppPanel title="Answers the requester kept" aside={<span className={styles.muted}>{`${checks.length} to look at`}</span>}>
      <ul className={styles.list}>
        {checks.map((c) => {
          const domains = c.domains ?? [];
          return (
            <li key={c.questionId} className={styles.row}>
              <p className={styles.text}>{keptCheckLine(c)}</p>
              <span className={styles.muted}>{c.raisedBy === 'ai' ? 'Found by: AI' : 'Found by: a keyword in the answer'}</span>
              <div className={styles.actions}>
                {canChangeRouting
                  ? domains.length > 0
                    ? domains.map((d) => (
                        <AppButton key={d.id} variant="secondary" aria-label={`Add ${d.label}…: ${c.questionLabel}`} onClick={(e: React.MouseEvent<HTMLButtonElement>) => onAdd(d.id, c.questionId, e.currentTarget)}>
                          {`Add ${d.label}…`}
                        </AppButton>
                      ))
                    : (
                        <AppButton variant="secondary" aria-label={`Change the routing: ${c.questionLabel}`} onClick={onChangeRouting}>
                          Change the routing
                        </AppButton>
                      )
                  : null}
                <AppButton variant="ghost" aria-label={`Dismiss: ${c.questionLabel}`} disabledFocusable={busy !== null} onClick={busy !== null ? undefined : () => void dismiss(c)}>
                  Dismiss
                </AppButton>
              </div>
            </li>
          );
        })}
      </ul>
      {error ? (
        <div role="alert">
          <AppMessageBar intent="error" title="That was not dismissed.">
            {error}
          </AppMessageBar>
        </div>
      ) : null}
    </AppPanel>
  );
}
