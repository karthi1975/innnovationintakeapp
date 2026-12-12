export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Leaves one open draft of the Innovation definition so the editor has something to show: a reworded help text and
// one added show/hide rule. It goes through the same use-cases as the admin API, as the local administrator. The
// published version is not touched. It runs only when Innovation has no draft at all, so a discarded or published
// draft is not brought back on the next start.
import type { HandlerDeps } from '../../http/types.ts';
import { applyDraftEdit } from '../../usecases/admin/index.ts';
import { PERSONAS } from '../personas.ts';

export const SAMPLE_DRAFT_TYPE = 'innovation';

/** Returns true when it created the sample draft. */
export async function ensureSampleDraft(deps: HandlerDeps, options: { onCleanDraft?: boolean } = {}): Promise<boolean> {
  const admin = PERSONAS.find((p) => p.id === 'ada-park');
  if (!admin) return false;
  if ((await deps.definitions.getCatalogEntry(SAMPLE_DRAFT_TYPE)) === null) return false;
  const existing = await deps.definitionStore.getDraft(SAMPLE_DRAFT_TYPE);
  // Publishing leaves a clean draft behind. Right after the sample set-up published, that clean draft is the one to put the
  // sample edits on; in every other case any draft means "leave it alone", so a discarded draft is not brought back.
  if (existing !== null && !(options.onCleanDraft === true && !existing.dirty)) return false;
  const first = await applyDraftEdit(deps, admin.auth, SAMPLE_DRAFT_TYPE, {
    baseRevision: existing?.revision ?? 0,
    edit: {
      op: 'update',
      collection: 'question',
      id: 'basics.title',
      set: { help: 'Why we ask: staff find your idea by its title, so make it one they would recognise. Example: "Automated discharge reminders".' },
    },
  });
  await applyDraftEdit(deps, admin.auth, SAMPLE_DRAFT_TYPE, {
    baseRevision: first.draft.revision,
    edit: {
      op: 'setVisibleWhen',
      questionId: 'sec.auditability',
      condition: { label: 'Patient information is involved', isTrue: { answer: 'basics.involvesPHI' } },
    },
  });
  return true;
}
