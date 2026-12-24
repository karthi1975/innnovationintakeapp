/**
 * AppAiSuggestionCard: one AI suggestion for one question (DESIGN-intake-ux A6; AI-1, AI-2; D-53).
 * Labelled as AI, shown with the words it was drawn from, and used, edited or dismissed. Nothing here writes an
 * answer: the three buttons call back, and the page decides what the person's action does. The buttons are
 * short ("Use", "Edit", "Dismiss") and each carries the question in its accessible name, so a screen with many
 * cards reads clearly. "Use" is never the focused button on arrival (automation bias).
 * Focusing or pointing at the card tells the page which words of the person's description it came from.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { Sparkle16Regular } from '@fluentui/react-icons';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppAiDraft } from '../ai/AppAiDraft.tsx';
import { DRAFT_AGAIN, GONE_WORDS, READING, useWordsGone } from '../ai/brief/pointParts.tsx';
import { quoteLead } from '../ai/quoteLead.ts';
import { AppButton } from '../common/index.ts';
import { AppEvidenceLink } from '../evidence/index.ts';
import { border, pad, radius } from '../common/styles.ts';

export interface AppAiSuggestionCardProps {
  questionLabel: string;
  /** The suggested answer in words. */
  text: string;
  /** The person's own words it came from. */
  quote: string;
  busy?: boolean | undefined;
  /** Say "Check it before you use it" in the card. A page that says it once for all its cards turns it off. */
  hint?: boolean | undefined;
  onUse: () => void;
  onEdit: () => void;
  onReject: () => void;
  /** The card is focused or pointed at (true) or left (false). */
  onHighlight?: ((on: boolean) => void) | undefined;
  /**
   * `desk`, the review desk (ARCH-evidence-desk T13): the one AI look, the words said to be "From this request" with their question, the
   * words before the AI's reading, "Show in the request" (inside the desk's providers), and a sentence when the words are gone. Off by default.
   * The props below are read only with it.
   */
  look?: 'desk' | undefined;
  /** Identifies the claim to the request pane, so its button can say "Shown". */
  claimId?: string | undefined;
  /** The question whose answer the server found the quote in. */
  quoteQuestionId?: string | undefined;
  /** That question's label, for "From this request, for ...". */
  sourceLabel?: string | undefined;
  /** Asks for a new draft; given where one may be made. Offered when the words are gone. */
  onDraftAgain?: (() => void) | undefined;
}

const useStyles = makeStyles({
  card: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    backgroundColor: statusTint.info.background,
    color: statusTint.info.foreground,
    ...border(statusTint.info.border),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  heading: { ...textStyle.labelDense, display: 'flex', alignItems: 'center', columnGap: density.gap.tight, margin: 0 },
  value: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontWeight: tokens.fontWeightSemibold },
  quote: { ...textStyle.small, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline },
});

export function AppAiSuggestionCard(props: AppAiSuggestionCardProps) {
  return props.look === 'desk' ? <DeskCard {...props} /> : <PlainCard {...props} />;
}

/** The card on the review desk: `AppAiDraft`, so an answer is drawn like every other unchecked AI claim. */
function DeskCard({ questionLabel, text, quote, busy, onUse, onEdit, onReject, onHighlight, claimId, quoteQuestionId, sourceLabel, onDraftAgain }: AppAiSuggestionCardProps) {
  const gone = useWordsGone(true, quote, quoteQuestionId, sourceLabel);
  const disabled = busy === true;
  return (
    <div
      onMouseEnter={() => onHighlight?.(true)}
      onMouseLeave={() => onHighlight?.(false)}
      onFocus={() => onHighlight?.(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHighlight?.(false);
      }}
    >
      <AppAiDraft
        state="draft"
        name={questionLabel}
        from={quoteLead('From this request', sourceLabel).trimEnd()}
        quote={<q>{quote}</q>}
        evidence={claimId !== undefined ? <AppEvidenceLink claimId={claimId} quote={quote} questionId={quoteQuestionId} label={sourceLabel} /> : undefined}
        reading={
          <>
            <strong>{READING}</strong>
            {text}
          </>
        }
        actions={
          <>
            <AppButton variant="secondary" disabledFocusable={disabled} aria-label={`Use suggestion for ${questionLabel}`} onClick={onUse}>
              Use
            </AppButton>
            <AppButton variant="secondary" disabledFocusable={disabled} aria-label={`Edit suggestion for ${questionLabel}`} onClick={onEdit}>
              Edit
            </AppButton>
            <AppButton variant="ghost" disabledFocusable={disabled} aria-label={`Dismiss suggestion for ${questionLabel}`} onClick={onReject}>
              Dismiss
            </AppButton>
            {gone && onDraftAgain ? (
              <AppButton variant="ghost" onClick={onDraftAgain}>
                {DRAFT_AGAIN}
              </AppButton>
            ) : null}
            {/* Use is not blocked: answers are staff only and the reviewer can change them. The card still says so. */}
            {gone ? <span>{GONE_WORDS}</span> : null}
          </>
        }
      />
    </div>
  );
}

function PlainCard({ questionLabel, text, quote, busy, hint = true, onUse, onEdit, onReject, onHighlight }: AppAiSuggestionCardProps) {
  const styles = useStyles();
  const disabled = busy === true;
  return (
    <div
      className={styles.card}
      role="group"
      aria-label={`AI suggestion for: ${questionLabel}`}
      onMouseEnter={() => onHighlight?.(true)}
      onMouseLeave={() => onHighlight?.(false)}
      onFocus={() => onHighlight?.(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onHighlight?.(false);
      }}
    >
      <p className={styles.heading}>
        <Sparkle16Regular aria-hidden />
        <span>{hint ? 'Suggested by AI. Check it before you use it.' : 'Suggested by AI'}</span>
      </p>
      <p className={styles.value}>{text}</p>
      <p className={styles.quote}>
        <strong>From your idea: </strong>
        <q>{quote}</q>
      </p>
      <div className={styles.actions}>
        <AppButton variant="secondary" disabledFocusable={disabled} aria-label={`Use suggestion for ${questionLabel}`} onClick={onUse}>
          Use
        </AppButton>
        <AppButton variant="secondary" disabledFocusable={disabled} aria-label={`Edit suggestion for ${questionLabel}`} onClick={onEdit}>
          Edit
        </AppButton>
        <AppButton variant="ghost" disabledFocusable={disabled} aria-label={`Dismiss suggestion for ${questionLabel}`} onClick={onReject}>
          Dismiss
        </AppButton>
      </div>
    </div>
  );
}
