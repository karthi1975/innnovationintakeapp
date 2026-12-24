import { describe, expect, it } from 'vitest';
import { historyWords } from './historyWords.ts';

const ctx = {
  stageLabel: (id: string) => ({ domainReview: 'With IT domains', governance: 'With governance', triage: 'With the intake coordinator' })[id] ?? id,
  domainLabel: (id: string) => ({ projectManagement: 'Project Management', legal: 'Legal' })[id] ?? id,
};
const ev = (action: string, over: Record<string, unknown> = {}) =>
  ({ id: 'e', submissionId: 's', typeId: 't', at: '2026-12-18T10:00:00.000Z', actor: { oid: 'o', name: 'Bea Lin' }, action, visibility: 'all', ...over }) as never;

describe("historyWords: plain words for each action, never the server's name", () => {
  it.each([
    [ev('created', { toStage: 'draft' }), 'Started'],
    [ev('submit', { fromStage: 'draft', toStage: 'domainReview' }), 'Moved to With IT domains'],
    [ev('toGovernance', { toStage: 'governance' }), 'Moved to With governance'],
    [ev('answersSaved'), 'Answers saved'],
    [ev('door.answersSaved', { domain: 'projectManagement' }), 'Project Management answers saved'],
    [ev('reviewAssigned', { domain: 'legal' }), 'Legal review assigned'],
    [ev('routingOverride', { domain: 'legal', detail: { routed: true } }), 'Added Legal'],
    [ev('routingOverride', { domain: 'legal', detail: { routed: false } }), 'Removed Legal'],
    [ev('routingAdd', { domain: 'legal' }), 'Added Legal'],
    [ev('routing.aiAdded', { domain: 'legal' }), 'AI added Legal'],
    [ev('routingConfirmed'), 'Routing confirmed'],
    [ev('signOff', { domain: 'legal' }), 'Legal signed off'],
    [ev('keptCheckDismissed'), 'Kept an answer the text disagreed with'],
    [ev('undo'), 'Last step undone'],
    [ev('routing.aiChecked'), 'AI checked the routing'],
    [ev('routing.checkKept'), 'Kept an answer the text disagreed with'],
    [ev('misrouteFlagRaised', { domain: 'legal' }), 'Legal said it is not for them'],
    [ev('misrouteFlagResolved', { domain: 'legal' }), 'Settled what Legal said'],
    [ev('keptCheckClosedByAi'), 'AI closed a check'],
    [ev('definitionUpgraded'), 'Moved to another version'],
  ])('%#', (event, words) => expect(historyWords(event, ctx)).toBe(words));

  it('an action it has no words for is still said in plain words, not as the server wrote it', () => {
    expect(historyWords(ev('someNewThing.happened'), ctx)).toBe('Some new thing happened');
  });
});
