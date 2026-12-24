/** A history event in plain words for the coordinator's "History": "Moved to With IT domains", "Added Legal". Never the server's own name for the action. */
import type { HistoryEvent } from '@intake/shared/ports/models';
import { historyLabel } from '../../components/doors/doorWords.ts';

export interface HistoryWordsContext {
  stageLabel: (stageId: string) => string;
  domainLabel: (domainId: string) => string;
}

/** "someNewThing.happened" is "Some new thing happened": a fallback, so a name nobody wrote words for is still not raw. */
const humanize = (action: string): string => {
  const spaced = action
    .replace(/[._-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

export function historyWords(h: HistoryEvent, ctx: HistoryWordsContext): string {
  const who = h.domain ? ctx.domainLabel(h.domain) : '';
  const routed = (h.detail as { routed?: boolean } | undefined)?.routed;
  switch (h.action) {
    case 'created':
      return 'Started';
    case 'answersSaved':
      return 'Answers saved';
    case 'door.answersSaved':
      return `${who} answers saved`.trim();
    case 'reviewAssigned':
      return `${who} review assigned`.trim();
    case 'routingOverride':
      return routed === false ? `Removed ${who}` : `Added ${who}`;
    case 'routingAdd':
      return `Added ${who}`;
    case 'routing.removed':
      return `Removed ${who}`;
    case 'routing.aiAdded':
      return `AI added ${who}`;
    case 'routingConfirmed':
      return 'Routing confirmed';
    case 'signOff':
      return `${who} signed off`.trim();
    case 'keptCheckDismissed':
      return 'Kept an answer the text disagreed with';
    case 'undo':
      return 'Last step undone';
    case 'definitionUpgraded':
      return 'Moved to another version';
    case 'assigned':
    case 'assign':
      return 'Assigned';
    default:
  }
  if (h.toStage) return `Moved to ${ctx.stageLabel(h.toStage)}`;
  const doors = historyLabel(h.action, '');
  return doors !== '' ? doors : humanize(h.action);
}
