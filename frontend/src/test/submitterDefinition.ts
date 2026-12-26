import type { SubmitterDefinition } from '@intake/shared/api/types';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import { projectDefinitionForSubmitter } from '@intake/shared/policy/projectDefinition';

/** The part of the definition a submitter is sent: the views they answer, those views' questions, the stage labels. */
export function submitterDefinition(def: Definition = INNOVATION_DEFINITION): SubmitterDefinition {
  if (def !== INNOVATION_DEFINITION) return projectDefinitionForSubmitter(def); // the real projection, as the server sends it
  const views = INNOVATION_DEFINITION.views.filter((v) => ['round1', 'infoResponse'].includes(v.id));
  const ids = new Set(views.flatMap((v) => v.questionIds));
  return {
    typeId: INNOVATION_DEFINITION.typeId,
    version: INNOVATION_DEFINITION.version,
    sections: INNOVATION_DEFINITION.sections,
    questions: INNOVATION_DEFINITION.questions
      .filter((q) => ids.has(q.id))
      .map((q) => {
        const { source, ...rest } = q;
        void source;
        return rest;
      }),
    views,
    stages: INNOVATION_DEFINITION.workflow.stages.map(({ id, label, kind }) => ({ id, label, kind })),
  };
}
