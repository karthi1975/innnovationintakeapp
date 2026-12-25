import type { SubmissionListItem } from '@intake/shared/api/submissions';
import { useQueries } from '@tanstack/react-query';
import { requiredLeft, resumePoint, answersOf } from '../../components/submission/index.ts';
import { submissionService } from '../../services/submissionService.ts';
import { typesService } from '../../services/typesService.ts';
import { DEFINITION_QUERY_KEY } from './useTypes.ts';
import { SUBMISSION_QUERY_KEY } from './useSubmissions.ts';

export interface DraftResume {
  /** The question the draft stopped at, in words; undefined when every required question is answered. */
  stoppedAt: string | undefined;
  atCheck: boolean;
  /** Required questions that show and are not answered yet. */
  left: number;
}

/**
 * Where each draft stopped (home shows "Stopped at: ..."). Reads each draft and its definition through the
 * same query keys the pages use; a draft that cannot be read just has no line (home never blocks on it).
 * The reads are the ones Home always made: one `GET submission` per draft (among the first 50 requests) and one definition per distinct
 * type and version. "Questions left" is worked out from those same two reads, so it adds none.
 */
export function useDraftResumes(drafts: readonly SubmissionListItem[]): ReadonlyMap<string, DraftResume> {
  const details = useQueries({
    queries: drafts.map((d) => ({ queryKey: SUBMISSION_QUERY_KEY(d.id), queryFn: () => submissionService.get(d.id), staleTime: 0 })),
  });
  // A draft is read against the definition version it was started on.
  const pins = [...new Map(drafts.map((d) => [`${d.typeId}@${d.definitionVersion}`, d] as const)).values()];
  const defs = useQueries({
    queries: pins.map((d) => ({
      queryKey: DEFINITION_QUERY_KEY(d.typeId, d.definitionVersion),
      queryFn: () => typesService.getDefinition(d.typeId, d.definitionVersion),
      staleTime: Infinity,
    })),
  });
  const out = new Map<string, DraftResume>();
  drafts.forEach((d, i) => {
    const res = details[i]?.data;
    const def = defs[pins.findIndex((p) => p.typeId === d.typeId && p.definitionVersion === d.definitionVersion)]?.data;
    if (!res || res.audience !== 'submitter' || !def) return;
    const r = resumePoint(def, 'round1', answersOf(res.view.answers));
    out.set(d.id, { stoppedAt: r.questionLabel, atCheck: r.atCheck, left: requiredLeft(def, 'round1', answersOf(res.view.answers)) });
  });
  return out;
}
