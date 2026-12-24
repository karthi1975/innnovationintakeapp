/** What a change to the routing does by the rule besides what was asked: who joins and who goes (Project Management follows the count of other domains). */
export interface RoutingChange {
  add?: readonly string[];
  remove?: readonly string[];
  /** Goes back to what the rule says (an override or a decision is taken away). */
  clear?: readonly string[];
}
export interface RoutingEffect {
  joins: readonly string[];
  leaves: readonly string[];
}
/** Asked by a step before it is sent. Absent: the sentence says nothing about it. */
export type RoutingWhatIf = (change: RoutingChange) => RoutingEffect;

const names = (list: readonly string[]): string => (list.length < 2 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1] as string}`);

/** "Project Management joins too." / "Project Management goes too, by the rule." / both; empty when nothing else changes. */
export function effectWords(effect: RoutingEffect | undefined): string {
  if (!effect) return '';
  return [effect.joins.length > 0 ? `${names(effect.joins)} joins too.` : '', effect.leaves.length > 0 ? `${names(effect.leaves)} goes too, by the rule.` : ''].filter(Boolean).join(' ');
}

/** Puts the effect after the first sentence of a step's words ("Adds Legal. [Project Management joins too.] Nobody is told..."). */
export function withEffect(sentence: string, effect: RoutingEffect | undefined): string {
  const words = effectWords(effect);
  if (words === '') return sentence;
  const at = sentence.indexOf('. ');
  return at < 0 ? `${sentence.replace(/\.?$/, '.')} ${words}` : `${sentence.slice(0, at + 1)} ${words}${sentence.slice(at + 1)}`;
}
