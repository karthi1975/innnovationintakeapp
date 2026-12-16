// The ids-only detail report of the routingAdds evaluation (`--detail`). It explains P1 without printing any text: case ids, group names,
// domain ids, criterion ids, counts and drop reasons only. Never a request, prompt, reply, quote, inference or criterion text.
// It reads the run record and the case expectations; it changes no score and no threshold.
import type { DomainId } from '@intake/shared/definitions/types';
import { expectedNeeds } from './cases.ts';
import type { CaseResult } from './runner.ts';
import { addedDomains, wrongAdds } from './score.ts';

const list = (xs: readonly string[]): string => (xs.length > 0 ? xs.join(',') : '-');

export interface DetailSummary {
  /** Wrong domains by the criterion that produced them (one count per wrong domain per criterion). */
  byCriterion: Record<string, number>;
  /** Wrong domains no add brought in directly (Project Management by count). */
  byCount: number;
  /** Distinct (case, criterion) picks that produced at least one wrong domain. */
  events: number;
  /** The per-domain count P1 uses. */
  wrongDomains: number;
}

export interface Detail {
  lines: string[];
  summary: DetailSummary;
}

/** The criteria whose adds brought this domain in, for one case. */
const viaOf = (r: CaseResult, d: DomainId): string[] => r.run.adds.filter((a) => a.domains.includes(d)).map((a) => a.criterionId);

export function detailOf(results: readonly CaseResult[]): Detail {
  const lines: string[] = [];
  const byCriterion: Record<string, number> = {};
  let byCount = 0;
  let events = 0;
  let wrongDomains = 0;
  for (const r of results) {
    const { case: c, run } = r;
    const wrong = wrongAdds(c, run);
    const missed = expectedNeeds(c).filter((d) => !addedDomains(run).includes(d));
    wrongDomains += wrong.length;
    const wrongVia: string[] = [];
    const eventCriteria = new Set<string>();
    for (const d of wrong) {
      const via = viaOf(r, d);
      if (via.length === 0) {
        byCount += 1;
        wrongVia.push(`${d} by count`);
        continue;
      }
      for (const k of via) {
        byCriterion[k] = (byCriterion[k] ?? 0) + 1;
        eventCriteria.add(k);
      }
      wrongVia.push(`${d} via ${via.join('+')}`);
    }
    events += eventCriteria.size;
    if (wrong.length === 0 && missed.length === 0) continue;
    const expected = Object.entries(c.expected).map(([d, ids]) => (ids !== undefined && ids.length > 0 ? `${d}(${ids.join('|')})` : `${d}(count)`));
    const adds = run.adds.map((a) => `${a.criterionId} -> ${a.domains.join('+')} (${a.confidence}, ${a.quotes.length} evidence)`);
    const drops = Object.entries(run.dropped).map(([k, v]) => `${k} ${v}`);
    lines.push(
      [
        `${c.id} [${c.group}]`,
        `routed=${list(c.routed)}`,
        `candidates=${list(run.candidates ?? [])}`,
        `blocked=${list(c.blocked)}`,
        `expected=${list(expected)}`,
        `adds=${adds.length > 0 ? adds.join('; ') : '-'}`,
        `wrong=${list(wrongVia)}`,
        `missed=${list(missed)}`,
        `drops=${list(drops)}`,
        ...(run.error !== undefined ? [`error=${run.error}`] : []),
      ].join(' | '),
    );
  }
  return { lines, summary: { byCriterion, byCount, events, wrongDomains } };
}

/** The lines `--detail` prints: a header, one line per case with a wrong add or a missed need, then the summary. */
export function formatDetail(results: readonly CaseResult[]): string[] {
  const { lines, summary: s } = detailOf(results);
  const crit = Object.entries(s.byCriterion).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, v]) => `${k} ${v}`);
  return [
    'Detail (ids only: no request, prompt, reply, quote or criterion text). One line per case with a wrong add or a missed need. Format: case [group] | routed by rules | candidates | blocked | expected domain(accepted criteria) | adds: criterion -> domains (confidence, evidence count) | wrong: domain via criterion, or by count | missed | drops by reason.',
    ...(lines.length > 0 ? lines : ['  (no case has a wrong add or a missed need)']),
    `Detail summary: wrong adds by criterion: ${crit.length > 0 ? crit.join(', ') : 'none'}. Wrong adds by count (no criterion): ${s.byCount}. Wrong-add events (distinct case and criterion picks with at least one wrong domain): ${s.events}. Wrong domains (the count P1 uses): ${s.wrongDomains}.`,
  ];
}
