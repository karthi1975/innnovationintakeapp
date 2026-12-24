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
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import type { AiDecisionView, AiRoutingCheckView } from '@intake/shared/api/workspace';
import { useId, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { curve, duration } from '../../theme/motion.ts';
import { useReducedMotion } from '../motion/useReducedMotion.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text as textColour } from '../../theme/semantic.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { AppEvidenceLink } from '../evidence/index.ts';
import { AppAiDraft } from '../ai/AppAiDraft.tsx';
import { quoteLead } from '../ai/quoteLead.ts';

export interface AiReasonParts {
  /** `sourceQuestionId` is optional here: a quote with none is searched by its question label, then by its words. */
  evidence: readonly { quote: string; sourceLabel: string; sourceQuestionId?: string | undefined }[];
  inference: string;
  /** Why that routes here: the criterion's short form, never its long text. */
  criterionShort: string;
}

/** Where a page that cannot measure (no layout) takes a quote to need more than two lines (characters). */
export const DESK_QUOTE_LINES_GUESS = 90;

const GONE = 'These words are no longer in the request.';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  claim: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', rowGap: density.gap.tight, minWidth: 0 },
  text: { margin: 0, ...textStyle.body, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' },
  muted: { ...textStyle.small, color: brand.slateGray },
  clamped: { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflowX: 'hidden', overflowY: 'hidden' },
  quoteRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight },
  lead: { margin: 0, ...textStyle.small, color: textColour.muted, overflowWrap: 'anywhere' },
});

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

/**
 * The first quote on the desk: its first two lines, and "Read all of it" opens the rest in place (moment 7: height only, 160 ms open,
 * 120 ms close; none with reduced motion). The whole text is always in the page, so a screen reader reads all of it; the button says
 * whether it is open (`aria-expanded`). It is shown only when the words need more than two lines.
 */
function ClampedQuote({ text, children }: { text: string; children: ReactNode }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const ref = useRef<HTMLParagraphElement>(null);
  const before = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(text.length > DESK_QUOTE_LINES_GUESS);

  // Whether the words need more than two lines, measured while closed and again when the pane changes width.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = (): void => {
      if (el.clientHeight === 0 && el.scrollHeight === 0) return setMore(text.length > DESK_QUOTE_LINES_GUESS);
      setMore(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [open, text]);

  // The press changed the height; it moves from the height it had to the height it has now.
  useLayoutEffect(() => {
    const el = ref.current;
    const from = before.current;
    before.current = undefined;
    if (!el || from === undefined || reduced || typeof el.animate !== 'function') return;
    const to = el.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1) return;
    const run = el.animate(
      [
        { height: `${from}px`, overflow: 'hidden' },
        { height: `${to}px`, overflow: 'hidden' },
      ],
      { duration: open ? duration.fold : duration.foldClose, easing: open ? curve.enter : curve.leave },
    );
    run.onfinish = () => run.cancel();
  }, [open, reduced]);

  const toggle = (): void => {
    before.current = ref.current?.getBoundingClientRect().height;
    setOpen((o) => !o);
  };
  return (
    <>
      <p ref={ref} data-clamped={open ? 'false' : 'true'} className={mergeClasses(styles.text, !open && styles.clamped)}>{`“${text}”`}</p>
      <div className={styles.quoteRow}>
        {children}
        {more || open ? (
          <AppButton variant="ghost" aria-expanded={open} onClick={toggle}>
            {open ? 'Show less' : 'Read all of it'}
          </AppButton>
        ) : null}
      </div>
    </>
  );
}

/** The AI's one sentence, drawn as unchecked AI text by the one look (AppAiDraft), with no quote of its own. */
function AiSentence({ inference }: { inference: string }) {
  return (
    <AppAiDraft
      state="draft"
      stateWords="Written by AI, not checked"
      name="why it was added"
      reading={
        <>
          <strong>{"AI's reading: "}</strong>
          {inference}
        </>
      }
    />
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
 * `look="desk"` (opt in, for the domain review page): the first quote stays in view with its question on the line above it, its first
 * two lines, with "Read all of it" opening the rest in place. Everything else, the AI's reading and the rule go in a closed fold,
 * "Read the AI's reason".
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
  return (
    <div className={styles.stack}>
      <div className={styles.claim}>
        <p className={styles.lead}>{quoteLead('The request says', first.sourceLabel).trimEnd()}</p>
        <ClampedQuote text={first.quote}>
          <AppEvidenceLink claimId={id(0)} quote={first.quote} questionId={first.sourceQuestionId} label={first.sourceLabel} goneText={GONE} />
        </ClampedQuote>
      </div>
      <AppDisclosure title="Read the AI's reason">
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
