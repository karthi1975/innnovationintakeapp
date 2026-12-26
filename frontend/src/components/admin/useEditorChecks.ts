/** The checks of the draft as one list: the browser's own, and the server's when they are for this revision (the same finding is said once). */
import type { AdminLintResponse } from '@intake/shared/api/admin';
import type { Definition } from '@intake/shared/definitions/types';
import { lintDefinition, type LintIssue } from '@intake/shared/lint/index';
import { useMemo } from 'react';

export function useEditorChecks(
  def: Definition,
  previous: Definition | undefined,
  server: AdminLintResponse | null,
  revision: number,
): { errors: LintIssue[]; warnings: LintIssue[] } {
  const local = useMemo(() => lintDefinition(def, { previousVersions: previous ? [previous] : [] }), [def, previous]);
  return useMemo(() => {
    const seen = new Set<string>();
    const pick = (a: readonly LintIssue[], b: readonly LintIssue[]): LintIssue[] =>
      [...a, ...b].filter((i) => {
        const key = `${i.rule}|${i.path}|${i.message}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const use = server !== null && server.revision === revision;
    return { errors: pick(local.errors, use ? server.errors : []), warnings: pick(local.warnings, use ? server.warnings : []) };
  }, [local, server, revision]);
}
