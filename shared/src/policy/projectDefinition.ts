// What a person who is not staff may read of a published definition (D-28: the browser renders the version a
// request is pinned to). Built field by field, like the submitter projection: nothing is copied by spreading a
// whole definition, so a part added to `Definition` later stays hidden from submitters until someone shows it.
import type { SubmitterDefinition } from '../api/types.ts';
import type { Definition, Question } from '../definitions/types.ts';
import type { AuthContext } from '../ports/models.ts';

/** BA, admin and domain reviewers read the whole definition; every other signed-in person reads the submitter part. */
export function readsWholeDefinition(actor: Pick<AuthContext, 'roles'>): boolean {
  return actor.roles.some((r) => r === 'ba' || r === 'admin' || r.startsWith('domain:'));
}

/**
 * The forms a submitter can ever answer (the views some stage lets the `submitter` role edit, and the door views of requirements they are responsible for), their questions and
 * sections, and the stage labels. Routing rules, rubrics, AI task settings, domains, workflow transitions, staff-only
 * views and questions, and each question's traceability note are left out.
 */
export function projectDefinitionForSubmitter(def: Definition): SubmitterDefinition {
  const editable = new Set(def.workflow.stages.flatMap((s) => s.editable.filter((e) => e.roles.includes('submitter')).map((e) => e.viewId)));
  // Door views the person is responsible for answering (ARCH-door-requirements section 8): active requirements that name `submitter`.
  for (const r of def.doorRequirements ?? []) {
    if (r.status !== 'active' || r.settings.responsible?.includes('submitter') !== true) continue;
    if (r.kind === 'questions') editable.add(r.viewId);
    else if (r.kind === 'requiredDocument' && r.resultViewId !== undefined) editable.add(r.resultViewId);
  }
  const views = def.views.filter((v) => editable.has(v.id));
  const kept = new Set(views.map((v) => v.id));
  const questionIds = new Set(views.flatMap((v) => v.questionIds));
  const questions = def.questions
    .filter((q) => questionIds.has(q.id))
    .map((q) => {
      const copy: Partial<Question> = structuredClone(q);
      delete copy.source; // the traceability note is for the people who maintain the definition
      return copy as Omit<Question, 'source'>;
    });
  const sectionIds = new Set(questions.map((q) => q.sectionId));
  return {
    typeId: def.typeId,
    version: def.version,
    sections: def.sections.filter((s) => sectionIds.has(s.id)).map((s) => structuredClone(s)),
    questions,
    views: views.map((v) => {
      const { contextViewIds, ...rest } = structuredClone(v);
      const context = (contextViewIds ?? []).filter((id) => kept.has(id));
      return context.length > 0 ? { ...rest, contextViewIds: context } : rest;
    }),
    stages: def.workflow.stages.map((s) => ({ id: s.id, label: s.label, kind: s.kind })),
  };
}
