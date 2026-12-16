/**
 * What the coordinator and the reviewer read about an IT domain the AI added after Send (ARCH ai-routing-adds §8, D-78 to D-81).
 * Three parts, always in this order, so the person judges the evidence before the claim: the requester's own words with the question
 * each came from, then the one sentence the AI wrote about them (always marked "written by AI"), then why that routes here (the criterion it met, in a short plain sentence).
 *
 * `AppAiAddedReason` is the three parts, drawn on the reviewer's "Why <Domain> was asked" and inside the coordinator's "Why".
 * `AppAiAddedNote` is the coordinator's row: one line, then "Why" for the rest. `aiCheckLine` is the one status line over the panel.
 * The requester never sees any of this (D-81): their list shows only "Added automatically by AI." and their own quoted words.
 *
 * HCI: Visibility of system status (what the AI did, said once), Recognition over recall (the reason is on the page), Feedforward
 * (the way to undo is named where the person decides). Colour is never the only signal: every mark is a word.
 */
import { makeStyles } from '@fluentui/react-components';
import type { AiDecisionView, AiRoutingCheckView } from '@intake/shared/api/workspace';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppDisclosure } from '../common/index.ts';
import { quoteLead } from '../ai/quoteLead.ts';

export interface AiReasonParts {
  evidence: readonly { quote: string; sourceLabel: string }[];
  inference: string;
  /** Why that routes here: the criterion's short form, never its long text. */
  criterionShort: string;
}

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  text: { margin: 0, ...textStyle.body, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  muted: { ...textStyle.small, color: brand.slateGray },
});

/** The three parts, evidence first. The AI's sentence carries its own mark in the same line, so it cannot be read without it. */
export function AppAiAddedReason({ evidence, inference, criterionShort }: AiReasonParts) {
  const styles = useStyles();
  return (
    <div className={styles.stack}>
      {evidence.map((e, i) => (
        <p key={`${i}-${e.quote}`} className={styles.text}>
          <strong>{quoteLead('The request says', e.sourceLabel)}</strong>
          {`“${e.quote}”`}
        </p>
      ))}
      <p className={styles.text}>
        <strong>{"AI's reading: "}</strong>
        {inference} <span className={styles.muted}>(written by AI)</span>
      </p>
      <p className={styles.text}>
        <strong>Why that routes here: </strong>
        {criterionShort}
      </p>
    </div>
  );
}

export interface AppAiAddedNoteProps {
  ai: Pick<AiDecisionView, 'evidence' | 'inference' | 'criterionShort'>;
  /** The IT domains are reviewing: the coordinator cannot remove it, the domain's reviewer flags it. */
  reviewing?: boolean;
}

/** The coordinator's row: the first quote and the criterion on one line; "Why" holds the rest and how many quotes there are. */
export function AppAiAddedNote({ ai, reviewing = false }: AppAiAddedNoteProps) {
  const styles = useStyles();
  const first = ai.evidence[0];
  const count = ai.evidence.length;
  return (
    <div className={styles.stack}>
      {first ? <p className={styles.text}>{`“${first.quote}” → ${ai.criterionShort}`}</p> : null}
      <AppDisclosure title="Why">
        <AppAiAddedReason evidence={ai.evidence} inference={ai.inference} criterionShort={ai.criterionShort} />
        <span className={styles.muted}>{`Evidence: ${count} ${count === 1 ? 'quote' : 'quotes'}`}</span>
      </AppDisclosure>
      {reviewing ? <span className={styles.muted}>To take it off, the domain flags it as misrouted.</span> : null}
    </div>
  );
}

const nameList = (labels: readonly string[]): string => (labels.length <= 1 ? (labels[0] ?? '') : `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1]}`);

/** The one status line from the newest AI check, in plain words. Nothing when no check ran or it was skipped (nothing changed to say). */
export function aiCheckLine(check: AiRoutingCheckView | undefined): string | null {
  if (!check) return null;
  // The server words it for the request as it stands now (what AI added and is still routed, and a failed latest check).
  if (check.line !== undefined) return check.line;
  switch (check.state) {
    case 'added':
      return check.added.length > 0 ? `AI added ${nameList(check.added.map((a) => a.label))} after reading the request.` : 'AI added an IT domain after reading the request.';
    case 'none':
      return 'AI read the request and added no IT domain.';
    case 'failed':
    case 'conflict':
      return 'AI could not check this request. It is routed by the answers alone.';
    case 'skipped':
      return null;
  }
}
