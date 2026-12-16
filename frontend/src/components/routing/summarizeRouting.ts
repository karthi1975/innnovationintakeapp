/**
 * summarizeRouting: what the requester sees before Send (ARCH-intelligent-routing 6.1). It runs the shared routing
 * engine over the answers on screen, groups the routed domains by how sure the requester was (Needed, To check,
 * Also needed), and lists the answers that triggered each one. Pure; no network. The same engine routes the request
 * on the server, so the preview and the result agree.
 */
import type { Definition, DomainId, QuestionId } from '@intake/shared/definitions/types';
import { computeRouting, triggerKind, type RoutingResult } from '@intake/shared/engine/routing/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { formatAnswer } from '../fields/registry.ts';

/** The part of a definition the preview needs. A submitter's definition carries it only for types whose answers route. */
export type RoutingPreviewDefinition = Pick<Definition, 'domains' | 'routing' | 'questions'> & { workflow?: { routingConfirmation?: 'required' | 'none' | undefined } };

export interface RoutingEvidence {
  questionId: QuestionId;
  question: string;
  answer: string;
}

export interface RoutedDomainLine {
  domain: DomainId;
  label: string;
  /** Why, in words. */
  reason: string;
  evidence: RoutingEvidence[];
}

export interface NotRoutedLine {
  domain: DomainId;
  label: string;
  reason: string;
}

export interface RoutingSummaryData {
  needed: RoutedDomainLine[];
  toCheck: RoutedDomainLine[];
  alsoNeeded: RoutedDomainLine[];
  notNeeded: NotRoutedLine[];
  /** Domains that cannot be worked out until a question is answered. */
  waiting: NotRoutedLine[];
  routedCount: number;
  /** True when every domain is decided (no unanswered routing question). */
  determined: boolean;
}

export function summarizeRouting(def: RoutingPreviewDefinition, answers: AnswerMap): RoutingSummaryData {
  const result: RoutingResult = computeRouting(
    {
      domains: def.domains,
      questions: def.questions.map((q) => ({ id: q.id, label: q.label, ...('options' in q && q.options ? { options: q.options } : {}) })),
      routing: def.routing,
      ...(def.workflow ? { workflow: def.workflow } : {}),
    },
    { answers },
  );
  const byId = new Map(def.questions.map((q) => [q.id, q] as const));
  const data: RoutingSummaryData = { needed: [], toCheck: [], alsoNeeded: [], notNeeded: [], waiting: [], routedCount: result.routedDomains.length, determined: result.routingDetermined };
  for (const r of result.results) {
    if (r.final === true) {
      const seen = new Set<string>();
      const evidence: RoutingEvidence[] = [];
      for (const leaf of r.trace) {
        const ref = leaf.ref as { answer?: string } | undefined;
        const id = ref?.answer;
        if (leaf.result !== true || id === undefined || seen.has(id)) continue;
        const q = byId.get(id);
        if (!q) continue;
        seen.add(id);
        evidence.push({ questionId: id, question: q.label, answer: formatAnswer(q as Parameters<typeof formatAnswer>[0], answers[id]) });
      }
      const line: RoutedDomainLine = { domain: r.domain, label: r.domainLabel, reason: r.finalReason, evidence };
      const kind = triggerKind(r) ?? 'needed';
      (kind === 'toCheck' ? data.toCheck : kind === 'alsoNeeded' ? data.alsoNeeded : data.needed).push(line);
    } else if (r.final === false) {
      data.notNeeded.push({ domain: r.domain, label: r.domainLabel, reason: r.finalReason });
    } else {
      data.waiting.push({ domain: r.domain, label: r.domainLabel, reason: r.finalReason });
    }
  }
  return data;
}

/** The Send button names its effect (feedforward). Absent while a routing question is still unanswered. */
export function routingSendLabel(data: RoutingSummaryData): string | undefined {
  if (!data.determined) return undefined;
  if (data.routedCount === 0) return 'Send to the intake coordinator';
  return `Send to ${data.routedCount} IT ${data.routedCount === 1 ? 'domain' : 'domains'}`;
}
