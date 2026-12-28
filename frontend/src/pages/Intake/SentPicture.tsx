/** The picture of the domains on the receipt of a reply: the same one the request page draws (`RequestPicture`), from the same facts, not drawn again. */
import type { SubmitterView } from '@intake/shared/policy/project';
import { domainProgress } from '../../components/submission/index.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import { RequestPicture } from '../Submission/RequestPicture.tsx';
import { decidersOf, withRuleWords } from '../Submission/requestFacts.ts';

export function SentPicture({ view, definitionVersion }: { view: SubmitterView; definitionVersion: number }) {
  const definition = useDefinition(view.typeId, definitionVersion);
  const progress = domainProgress({ routing: view.routing, reviews: view.domainReviews, items: view.doors, stageId: view.stage.id });
  if (progress.rows.length === 0) return null;
  const rows = withRuleWords(progress.rows, decidersOf(view, definition.data));
  const sentOn = (view.history.find((h) => h.action === 'submit') ?? view.history[0])?.at;
  return <RequestPicture view={view} rows={rows} total={progress.total} signed={progress.signed} deciders={decidersOf(view, definition.data)} sentOn={sentOn} />;
}
