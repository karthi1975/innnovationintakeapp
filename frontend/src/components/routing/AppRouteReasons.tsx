/**
 * The reasons of one row of `AppDomainRoutes`, in the reasons' own column so several wrap under each other: each deciding answer (pressable
 * when the page can mark it), "N other IT domains" for a rule that counts (plain words), "Added by AI: “first words…”" (pressable: it marks the
 * whole quote), and "Added by <person>". The AI's own reading is not here; it stays behind "Why", inside `AppAiDraft`.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { density, textStyle } from '../../theme/density.ts';
import { AppInlineButton } from '../common/index.ts';
import type { DomainReasonRef, StaffWhy } from '../domainFacts/index.ts';

const useStyles = makeStyles({
  list: { ...textStyle.body, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight, minWidth: 0 },
  reason: { fontWeight: tokens.fontWeightRegular, textAlign: 'start' },
});

const SHORT = 28;
const shorten = (quote: string): string => (quote.length > SHORT ? `${quote.slice(0, SHORT).trimEnd()}\u2026` : quote);

export function AppRouteReasons({ why, onReason }: { why: StaffWhy | undefined; onReason?: ((ref: DomainReasonRef) => void) | undefined }) {
  const styles = useStyles();
  const say = (words: string, ref: DomainReasonRef, key: string) =>
    onReason === undefined ? (
      <span key={key}>{words}</span>
    ) : (
      <AppInlineButton key={key} className={styles.reason} onClick={() => onReason(ref)}>
        {words}
      </AppInlineButton>
    );
  const others = why?.by === 'rule' ? (why.byCount?.domains.length ?? 0) : 0;
  return (
    <span data-reasons="" className={styles.list}>
      {why?.by === 'rule' ? why.answers.map((a) => say(`${a.label}: ${a.answer}`, { kind: 'answer', questionId: a.questionId }, a.questionId)) : null}
      {others > 0 ? <span>{`${others} other IT ${others === 1 ? 'domain' : 'domains'}`}</span> : null}
      {why?.by === 'ai' && why.quote !== undefined ? say(`Added by AI: \u201C${shorten(why.quote)}\u201D`, { kind: 'quote', quote: why.quote }, 'ai') : null}
      {why?.by === 'ai' && why.quote === undefined ? <span>Added by AI</span> : null}
      {why?.by === 'person' ? <span>{`Added by ${why.person ?? 'a person'}`}</span> : null}
    </span>
  );
}
