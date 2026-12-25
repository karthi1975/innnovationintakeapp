/**
 * What the request page says about each IT domain, worked out from what the requester already has (ARCH-all-screens ADR-S3): the
 * answers they gave and the rules their request type sends them, the reason the server stored for a domain a person added, and the
 * fixed words and own quote for a domain AI added (D-81). Pure. Never the AI's sentence, a rule's text, a flag or a staff answer.
 */
import type { SubmitterView } from '@intake/shared/policy/project';
import { decidingAnswers, type DomainDeciders } from '@intake/shared/engine/routing/index';
import type { RoutingDefinitionView } from '@intake/shared/engine/routing/types';
import type { RequesterDomainFacts, RequesterWhy } from '../../components/domainFacts/index.ts';
import { laneWords, type DomainProgressRow } from '../../components/submission/index.ts';

/** The routing rules reach a requester only when the type says their own answers route the request. Anything else: no rule is read. */
function routingView(definition: unknown): RoutingDefinitionView | undefined {
  const d = definition as Partial<RoutingDefinitionView> | undefined;
  return d && Array.isArray(d.domains) && Array.isArray(d.questions) && d.routing !== undefined ? (d as RoutingDefinitionView) : undefined;
}

export function decidersOf(view: Pick<SubmitterView, 'answers'> & Partial<Pick<SubmitterView, 'routing'>>, definition: unknown): DomainDeciders[] {
  const def = routingView(definition);
  if (def === undefined) return [];
  // The routed list the page was sent is the record of what is routed. A domain a person or the AI added counts among the "other IT domains" a count rule
  // reads (Project Management), so it is given as a decision. A row with `routed: false` is a domain that is not routed now: its rule says no, or a person removed it.
  // Given as "not routed" it is the same in the first case and takes the removed domain out of the count in the second, so it is never counted or named.
  const overrides = Object.fromEntries(
    (view.routing ?? []).flatMap((r) =>
      r.routed
        ? r.byDecision === true || r.addedByAi === true
          ? [[r.domain, { routed: true, reason: '', ...(r.addedByAi === true ? { source: 'ai' as const } : {}) }]]
          : []
        : [[r.domain, { routed: false, reason: '' }]],
    ),
  );
  return decidingAnswers(def, Object.fromEntries(Object.entries(view.answers).map(([k, a]) => [k, a.value])), { overrides });
}

/** "Asked because you answered Hosted: No, Data: Yes." for a domain a rule asked; nothing for any other. */
export const ruleWords = (d: DomainDeciders | undefined): string | undefined =>
  d?.by === 'rule' && d.answers.length > 0 ? `Asked because you answered ${d.answers.map((a) => `${a.label}: ${a.answer}`).join(', ')}.` : undefined;

/** The rows with the reason a rule gives where there is one; the stored reason and the AI words stay as `domainProgress` made them. */
export const withRuleWords = (rows: readonly DomainProgressRow[], deciders: readonly DomainDeciders[]): DomainProgressRow[] =>
  rows.map((r) => {
    const why = ruleWords(deciders.find((d) => d.domain === r.key));
    return why === undefined ? r : { ...r, why };
  });

export function factsOf(
  row: DomainProgressRow,
  view: Pick<SubmitterView, 'routing' | 'domainReviews' | 'history'>,
  deciders: readonly DomainDeciders[],
  now: Date,
): RequesterDomainFacts {
  const routed = view.routing.find((r) => r.domain === row.key);
  const review = view.domainReviews.find((r) => r.domain === row.key);
  const rule = deciders.find((d) => d.domain === row.key && d.by === 'rule');
  const why: RequesterWhy | undefined = rule
    ? { by: 'rule', answers: rule.answers, ...(rule.byCount === undefined ? {} : { byCount: rule.byCount }) }
    : routed?.addedByAi === true
      ? { by: 'ai', quote: routed.quotes?.[0], quotes: routed.quotes }
      : routed?.byDecision === true
        ? { by: 'person', ...(routed.reason ? { reason: routed.reason } : {}) }
        : routed?.routed === true
          ? // No decision of a person is on record, so the rules of the request type routed it. This screen was not given the rule's own words.
            { by: 'rule', answers: [] }
          : undefined;
  // Work with no IT domain of its own (a committee brief): it is in neither the routing nor the reviews, so its reason is the row's.
  const own = routed === undefined && review === undefined;
  const since = row.signedOffAt ?? review?.openedAt ?? view.history.at(-1)?.at ?? now.toISOString();
  return {
    audience: 'requester',
    label: row.label,
    ...(why === undefined ? {} : { why }),
    state: { domain: row.key, label: row.label, state: row.state, since },
    stateWord: laneWords(row, now),
    ...(row.comment || row.withdrawn || row.notes.length > 0 || own
      ? { note: { comment: row.comment, withdrawn: row.withdrawn, ...(row.notes.length > 0 ? { details: row.notes } : {}), ...(own && row.why ? { reason: row.why } : {}) } }
      : {}),
  };
}
