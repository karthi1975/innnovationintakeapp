// `SuggestionStore` over the table: suggestions of a request, in creation order, and the decisions on them.
import { ConflictError } from '@intake/shared/ports/errors';
import type { AiDecision, AiSuggestion, SuggestionStore } from '@intake/shared/ports/ai';
import type { AiTaskKind } from '@intake/shared/definitions/types';
import { TransactionCancelledError, type ItemTable } from '../ItemTable.ts';
import { AI_SUGGESTION_PREFIX, aiKeys, aiSuggestionFromItem, aiSuggestionItem, parseSuggestionId } from '../mappers/ai.ts';
import { keys } from '../mappers/keys.ts';

const PAGE = 100;

export class TableSuggestionRepository implements SuggestionStore {
  constructor(private readonly table: ItemTable) {}

  /** Replaces by id, so a repeat of the same batch changes nothing. */
  async putMany(suggestions: AiSuggestion[]): Promise<void> {
    for (let i = 0; i < suggestions.length; i += PAGE) {
      await this.table.transact(suggestions.slice(i, i + PAGE).map((s) => ({ kind: 'put' as const, item: aiSuggestionItem(s) })));
    }
  }

  async list(submissionId: string): Promise<AiSuggestion[]> {
    const out: AiSuggestion[] = [];
    let cursor: string | undefined;
    do {
      const r = await this.table.query({ pk: keys.submissionPk(submissionId), sk: { beginsWith: AI_SUGGESTION_PREFIX }, consistent: true, ...(cursor ? { cursor } : {}) });
      out.push(...r.items.map(aiSuggestionFromItem));
      cursor = r.cursor;
    } while (cursor);
    return out;
  }

  async decide(submissionId: string, suggestionId: string, decision: AiDecision): Promise<AiSuggestion> {
    const parsed = parseSuggestionId(suggestionId);
    const key = parsed ? aiKeys.suggestion(submissionId, parsed.jobId, parsed.n) : undefined;
    const item = key ? await this.table.get(key, { consistent: true }) : null;
    if (!key || !item) throw new ConflictError('aiSuggestion');
    const current = aiSuggestionFromItem(item);
    if (current.decision !== undefined || current.supersededByJobId !== undefined) throw new ConflictError('aiSuggestion');
    const next: AiSuggestion = { ...current, decision };
    try {
      // The put is conditional on the item still being pending, so two deciders cannot both win.
      await this.table.transact([{ kind: 'put', item: aiSuggestionItem(next), condition: { kind: 'attrEquals', attribute: 'status', value: 'pending' } }]);
    } catch (error) {
      if (error instanceof TransactionCancelledError) throw new ConflictError('aiSuggestion');
      throw error;
    }
    return next;
  }

  async supersedePending(submissionId: string, task: AiTaskKind, exceptJobId: string, scope?: string): Promise<number> {
    let changed = 0;
    for (const s of await this.list(submissionId)) {
      if (s.task !== task || s.jobId === exceptJobId || s.decision !== undefined || s.supersededByJobId !== undefined) continue;
      // A door draft is scoped by its requirement, a domain score by its domain.
      const payload = s.payload as { requirementId?: unknown; domain?: unknown };
      if (scope !== undefined && (payload.requirementId ?? payload.domain) !== scope) continue;
      try {
        await this.table.transact([{ kind: 'put', item: aiSuggestionItem({ ...s, supersededByJobId: exceptJobId }), condition: { kind: 'attrEquals', attribute: 'status', value: 'pending' } }]);
        changed += 1;
      } catch (error) {
        if (!(error instanceof TransactionCancelledError)) throw error; // decided in the meantime: leave it
      }
    }
    return changed;
  }

  async retractJob(submissionId: string, jobId: string): Promise<number> {
    let changed = 0;
    for (const s of await this.list(submissionId)) {
      if (s.jobId !== jobId || s.decision !== undefined || s.supersededByJobId !== undefined) continue;
      try {
        await this.table.transact([{ kind: 'put', item: aiSuggestionItem({ ...s, supersededByJobId: jobId }), condition: { kind: 'attrEquals', attribute: 'status', value: 'pending' } }]);
        changed += 1;
      } catch (error) {
        if (!(error instanceof TransactionCancelledError)) throw error; // decided in the meantime: leave it
      }
    }
    return changed;
  }
}
