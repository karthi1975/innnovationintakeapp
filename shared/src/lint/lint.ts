import type { Definition } from '../definitions/types.ts';
import { lintCompatibility } from './compat.ts';
import { createContext } from './context.ts';
import { lintDoorConditions } from './doorConditions.ts';
import { lintDoors } from './doors.ts';
import { lintRetrieval } from './retrieval.ts';
import { lintRoutingAdds } from './routingAdds.ts';
import { lintRouting, lintRoutingExamples } from './routing.ts';
import { lintRubricsAndAiTasks } from './rubrics.ts';
import { lintStructure } from './structure.ts';
import type { LintOptions, LintResult } from './types.ts';
import { lintWording } from './wording.ts';
import { lintWorkflow } from './workflow.ts';

/** Pure: checks a draft definition. Errors block publishing; warnings need acknowledgement. */
export function lintDefinition(definition: Definition, options: LintOptions = {}): LintResult {
  const ctx = createContext(definition, options);
  lintStructure(ctx);
  lintRouting(ctx);
  lintWorkflow(ctx);
  lintRubricsAndAiTasks(ctx);
  lintDoors(ctx);
  lintDoorConditions(ctx);
  lintRetrieval(ctx);
  lintRoutingAdds(ctx);
  lintCompatibility(ctx);
  lintWording(ctx);
  lintRoutingExamples(ctx);
  return {
    errors: ctx.issues.filter((i) => i.severity === 'error'),
    warnings: ctx.issues.filter((i) => i.severity === 'warning'),
  };
}
