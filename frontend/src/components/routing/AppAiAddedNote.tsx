/**
 * What the coordinator and the reviewer read about an IT domain the AI added after Send (ARCH ai-routing-adds §8, D-78 to D-81).
 * Three parts, always in this order, so the person judges the evidence before the claim: the requester's own words with the question
 * each came from (and "Show in the request" where the page has the request beside it), then the one sentence the AI wrote about them (in a dotted
 * box, "Written by AI, not checked"), then why that routes here (the criterion it met, in a short plain sentence).
 *
 * `AppAiAddedReason` is the three parts, drawn on the reviewer's "Why <Domain> was asked" and inside the coordinator's "Why".
 * `AppAiAddedNote` is the coordinator's row: one line, then "Why" for the rest. `aiCheckLine` is the one status line over the panel.
 * The requester never sees any of this (D-81): their list shows only "Added automatically by AI." and their own quoted words.
 *
 * HCI: Visibility of system status (what the AI did, said once), Recognition over recall (the reason is on the page), Feedforward
 * (the way to undo is named where the person decides). Colour is never the only signal: every mark is a word.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { AiDecisionView, AiRoutingCheckView } from '@intake/shared/api/workspace';
import { useId } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { ai as aiLook, text as textColour } from '../../theme/semantic.ts';
import { AppDisclosure } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppEvidenceLink } from '../evidence/index.ts';
import { quoteLead } from '../ai/quoteLead.ts';

export interface AiReasonParts {
  /** `sourceQuestionId` is optional here: a quote with none is searched by its question label, then by its words. */
  evidence: readonly { quote: string; sourceLabel: string; sourceQuestionId?: string | undefined }[];
  inference: string;
  /** Why that routes here: the criterion's short form, never its long text. */
  criterionShort: string;
}

/** Longest first quote drawn in the open when the page opts in to `look="desk"` (characters). */
export const DESK_QUOTE_MAX = 150;

const GONE = 'These words are no longer in the request.';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  claim: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.tight, minWidth: 0 },
  text: { margin: 0, ...textStyle.body, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  muted: { ...textStyle.small, color: brand.slateGray },
  lead: { margin: 0, ...textStyle.small, color: textColour.muted, overflowWrap: 'anywhere' },
  // The one look of unchecked AI text (AppAiDraft): a dotted 2 px edge on the pale AI surface, with its state in words. No icon.
  aiBox: {
    ...border(aiLook.edge, tokens.strokeWidthThick, 'dotted'),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: aiLook.surface,
    color: textColour.ai,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    minWidth: 0,
  },
  aiState: { ...textStyle.small, margin: 0, fontWeight: tokens.fontWeightSemibold },
});

/** The words up to `max` characters, cut after a whole word and ended with "…"; the whole text when it is not longer. */
export function cutAfterWord(quote: string, max: number): { text: string; cut: boolean } {
  if (quote.length <= max) return { text: quote, cut: false };
  const head = quote.slice(0, max);
  const atWord = /\s/.test(quote.charAt(max)) ? head : head.replace(/\s+\S*$/, '');
  const kept = (atWord === '' ? head : atWord).trimEnd();
  return { text: `${kept}…`, cut: true };
}

type Evidence = AiReasonParts['evidence'][number];

/** One quote of the requester's words with the question it came from, and the control that shows it in the request. */
function Claim({ claimId, e, link = true }: { claimId: string; e: Evidence; link?: boolean }) {
  const styles = useStyles();
  return (
    <div className={styles.claim}>
      <p className={styles.text}>
        <strong>{quoteLead('The request says', e.sourceLabel)}</strong>
        {`“${e.quote}”`}
      </p>
      {link ? <AppEvidenceLink claimId={claimId} quote={e.quote} questionId={e.sourceQuestionId} label={e.sourceLabel} goneText={GONE} /> : null}
    </div>
  );
}

/** The AI's one sentence, drawn as unchecked AI text, in its own dotted box. */
function AiSentence({ inference }: { inference: string }) {
  const styles = useStyles();
  return (
    <div className={styles.aiBox}>
      <p className={styles.aiState}>Written by AI, not checked</p>
      <p className={styles.text}>
        <strong>{"AI's reading: "}</strong>
        {inference}
      </p>
    </div>
  );
}

function Rule({ criterionShort }: { criterionShort: string }) {
  const styles = useStyles();
  return (
    <p className={styles.text}>
      <strong>Why that routes here: </strong>
      {criterionShort}
    </p>
  );
}

/**
 * The three parts, evidence first. Each quote has "Show in the request"; the AI's sentence is in its own dotted box with its state in words,
 * so it cannot be read without it.
 *
 * `look="desk"` (opt in, for the domain review page): the first quote stays in view with its question on the line above it, whole when it
 * is 150 characters or fewer, else cut after a whole word and ended with "…". Everything else, the AI's reading and the rule go in a
 * closed fold, "Read the AI's reason". When the first quote was cut the fold starts with all of it; when not, it is not repeated.
 */
export function AppAiAddedReason({ evidence, inference, criterionShort, look }: AiReasonParts & { look?: 'desk' | undefined }) {
  const styles = useStyles();
  const uid = useId();
  const id = (i: number): string => `${uid}-q${i}`;
  if (look !== 'desk' || evidence.length === 0) {
    return (
      <div className={styles.stack}>
        {evidence.map((e, i) => (
          <Claim key={`${i}-${e.quote}`} claimId={id(i)} e={e} />
        ))}
        <AiSentence inference={inference} />
        <Rule criterionShort={criterionShort} />
      </div>
    );
  }
  const [first, ...rest] = evidence as [Evidence, ...Evidence[]];
  const shown = cutAfterWord(first.quote, DESK_QUOTE_MAX);
  return (
    <div className={styles.stack}>
      <div className={styles.claim}>
        <p className={styles.lead}>{quoteLead('The request says', first.sourceLabel).trimEnd()}</p>
        <p className={styles.text}>{`“${shown.text}”`}</p>
        <AppEvidenceLink claimId={id(0)} quote={first.quote} questionId={first.sourceQuestionId} label={first.sourceLabel} goneText={GONE} />
      </div>
      <AppDisclosure title="Read the AI's reason">
        {shown.cut ? <Claim claimId={id(0)} e={first} link={false} /> : null}
        {rest.map((e, i) => (
          <Claim key={`${i + 1}-${e.quote}`} claimId={id(i + 1)} e={e} />
        ))}
        <AiSentence inference={inference} />
        <Rule criterionShort={criterionShort} />
      </AppDisclosure>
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
