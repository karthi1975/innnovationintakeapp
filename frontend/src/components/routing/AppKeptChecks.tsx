/**
 * AppKeptChecks: the answers the requester kept when sending although their own description seems to say otherwise
 * (ARCH-ai-assistance 2.2). For the intake coordinator only. Each line says what the requester kept and the sentence they
 * wrote, in words; the coordinator can add the domain the other answer would have routed (the existing "Add <domain>"
 * dialog of the routing panel, with its reason), or dismiss the line. It is a prompt to look, never a verdict: nothing is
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
  /** The routing can be changed now (the routing panel says why when not). */
  canChangeRouting: boolean;
  /** Opens the routing panel's "Add <domain>" dialog for that domain. */
  onAdd: (domain: string) => void;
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
              <div className={styles.actions}>
                {canChangeRouting
                  ? domains.length > 0
                    ? domains.map((d) => (
                        <AppButton key={d.id} variant="secondary" aria-label={`Add ${d.label}…: ${c.questionLabel}`} onClick={() => onAdd(d.id)}>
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
