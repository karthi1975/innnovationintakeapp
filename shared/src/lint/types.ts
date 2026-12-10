import type { Definition, RoutingExample } from '../definitions/types.ts';
import type { LintRuleId, LintSeverity } from './rules.ts';

/** The thing an issue is about, so the editor can show it beside that entity. */
export interface LintEntity {
  kind: string;
  id: string;
}

export interface LintIssue {
  rule: LintRuleId;
  severity: LintSeverity;
  /** Plain language an Admin can act on. */
  message: string;
  /** Machine path into the definition, e.g. `questions[3].visibleWhen`. */
  path: string;
  entity?: LintEntity;
}

export interface LintResult {
  errors: LintIssue[];
  warnings: LintIssue[];
}

export interface RoutingExampleFailure {
  exampleId: string;
  message: string;
}

/** Supplied by the caller (backed by the routing engine, T05); the linter never imports it. */
export type RunRoutingExamples = (definition: Definition, examples: readonly RoutingExample[]) => RoutingExampleFailure[];

export interface LintOptions {
  /** Every earlier published version of the type, for version-compatibility checks. */
  previousVersions?: readonly Definition[];
  runRoutingExamples?: RunRoutingExamples;
  /** True when linting for a deployed stage: sample rubrics then raise a warning. */
  deployed?: boolean;
}
