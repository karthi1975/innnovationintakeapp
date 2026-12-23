// What a produced document (the PDF export) reads about the governance decision (D-90): the body, the outcome in words and the date.
// There is no conditions text any more, whichever outcome was recorded.
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import { buildDocumentModel } from '@intake/shared/engine/doors/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import type { HistoryEvent } from '@intake/shared/ports/models';
import { describe, expect, it } from 'vitest';
import { makeAggregate, makeEvent } from '../../../test/helpers/aggregates.ts';
import { documentExtras } from './committed.ts';

const def = IT_REQUEST_DEFINITION;

function extrasFor(decision: string) {
  const committed = { 'gov.body': 'eac', 'gov.decision': decision, 'gov.date': '2026-03-31' };
  const agg = makeAggregate({ typeId: 'itRequest', stage: 'decided', title: 'A made-up request', answers: committed });
  const history: HistoryEvent[] = [makeEvent(agg, { action: 'recordDecision', at: '2026-04-01T10:00:00.000Z' })];
  return documentExtras({ def, ws: agg as unknown as WorkflowSubmission, committed, typeLabel: 'IT request', history });
}

describe('documentExtras: the governance decision of a decided request', () => {
  it.each([
    ['approved', 'Approved'],
    ['declined', 'Declined'],
    ['deferred', 'Deferred'],
    ['furtherInvestigation', 'Needs further investigation'],
  ])('reads "%s" as "%s" with the body and the day it was recorded, and nothing else', (outcome, label) => {
    const extras = extrasFor(outcome);
    expect(extras.governance).toEqual({ body: 'EAC', decision: label, date: '2026-04-01' });
    expect(Object.keys(extras.governance ?? {}).sort()).toEqual(['body', 'date', 'decision']);
  });

  it('prints the decision block of a Go / No-Go section as Body, Decision and Date, with no Conditions line', () => {
    const template = { titlePattern: 'Go / No-Go for {title}', sections: [{ id: 'gov', heading: 'Go / No-Go', sources: [{ governance: true as const }] }] };
    const model = buildDocumentModel(def, {}, extrasFor('furtherInvestigation'), template);
    expect(model.sections[0]!.blocks).toEqual([
      { kind: 'text', label: 'Body', text: 'EAC' },
      { kind: 'text', label: 'Decision', text: 'Needs further investigation' },
      { kind: 'text', label: 'Date', text: '2026-04-01' },
    ]);
  });
});
