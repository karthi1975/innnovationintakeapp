// What a person who is not staff may read of a published definition (D-28: the browser renders the version a
// request is pinned to). Built field by field, like the submitter projection: nothing is copied by spreading a
// whole definition, so a part added to `Definition` later stays hidden from submitters until someone shows it.
import type { SubmitterDefinition, SubmitterDoorRequirement, SubmitterRouting } from '../api/types.ts';
import type { DoorRequirement } from '../definitions/doors.ts';
import type { Definition, Question } from '../definitions/types.ts';
import type { AuthContext } from '../ports/models.ts';

/** BA, admin and domain reviewers read the whole definition; every other signed-in person reads the submitter part. */
export function readsWholeDefinition(actor: Pick<AuthContext, 'roles'>): boolean {
  return actor.roles.some((r) => r === 'ba' || r === 'admin' || r.startsWith('domain:'));
}

/**
 * The forms a submitter can ever answer (the views some stage lets the `submitter` role edit, and the door views of requirements they are responsible for), their questions and
 * sections, and the stage labels. Routing examples and AI criteria, rubrics, AI task settings, domains, workflow transitions, staff-only
 * views and questions, and each question's traceability note are left out.
 */
export function projectDefinitionForSubmitter(def: Definition): SubmitterDefinition {
  const editable = new Set(def.workflow.stages.flatMap((s) => s.editable.filter((e) => e.roles.includes('submitter')).map((e) => e.viewId)));
  // IT-domain requirements the submitter is told about in detail: responsible for, or `submitterSees` allows the content.
  const mine = (def.doorRequirements ?? []).filter((r) => r.status === 'active' && (r.settings.responsible?.includes('submitter') === true || r.settings.submitterSees === 'statusAndContent'));
  for (const r of mine) {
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
  const kindIds = new Set(mine.flatMap((r) => (r.kind === 'requiredDocument' ? [r.documentKindId] : [])));
  const kinds = (def.documentKinds ?? []).filter((k) => kindIds.has(k.id));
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
    // Present only when there is something to show, so a definition with no door requirements projects exactly as before.
    ...(mine.length > 0 ? { doorRequirements: mine.map(forSubmitter) } : {}),
    ...(kinds.length > 0 ? { documentKinds: structuredClone(kinds) } : {}),
    // Only when the requester's own answers route the request: they are shown which answer triggered each domain.
    ...(def.workflow.routingConfirmation === 'none'
      ? {
          domains: def.domains.map((d) => ({ id: d.id, label: d.label })),
          routing: routingForSubmitter(def.routing),
          workflow: { routingConfirmation: 'none' as const },
        }
      : {}),
  };
}

/** Rules (without their traceability notes) and derived facts: all the browser needs to show which answer routes which domain. The examples and the AI criteria are left out. */
function routingForSubmitter(routing: Definition['routing']): SubmitterRouting {
  const { rules, derivedFacts } = structuredClone(routing);
  return { rules: rules.map(({ source: _source, ...r }) => (void _source, r)) as SubmitterRouting['rules'], derivedFacts, examples: [] };
}

function forSubmitter(r: DoorRequirement): SubmitterDoorRequirement {
  const { source: _source, openQuestions: _open, settings, ...rest } = structuredClone(r);
  void _source;
  void _open;
  return { ...rest, settings: { responsible: settings.responsible, submitterSees: settings.submitterSees } } as SubmitterDoorRequirement;
}
