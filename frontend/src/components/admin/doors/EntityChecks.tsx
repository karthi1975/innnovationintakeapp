/**
 * The checks that concern one entity, shown beside it (HCI Feedback: the message is where the thing to fix is).
 * Errors say "Error" and warnings say "Warning" in words, so colour is never the only signal.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { LintIssue } from '@intake/shared/lint/index';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
  ok: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  word: { fontWeight: tokens.fontWeightSemibold },
});

export interface Checks {
  errors: readonly LintIssue[];
  warnings: readonly LintIssue[];
}

const kindKey = (kind: string): string => kind.replace(/ (\w)/g, (_m, c: string) => c.toUpperCase());

export function issuesOf(checks: Checks, kind: 'doorRequirement' | 'documentKind' | 'doorProfile', id: string): { severity: 'Error' | 'Warning'; issue: LintIssue }[] {
  const mine = (i: LintIssue): boolean => i.entity !== undefined && kindKey(i.entity.kind) === kind && i.entity.id === id;
  return [...checks.errors.filter(mine).map((issue) => ({ severity: 'Error' as const, issue })), ...checks.warnings.filter(mine).map((issue) => ({ severity: 'Warning' as const, issue }))];
}

export function EntityChecks({ checks, kind, id, label }: { checks: Checks; kind: 'doorRequirement' | 'documentKind' | 'doorProfile'; id: string; label: string }) {
  const styles = useStyles();
  const list = issuesOf(checks, kind, id);
  if (list.length === 0) return <p className={styles.ok}>No problems found in {label}.</p>;
  return (
    <ul className={styles.list} aria-label={`Checks for ${label}`}>
      {list.map(({ severity, issue }, n) => (
        <li key={`${issue.rule}-${issue.path}-${n}`}>
          <span className={styles.word}>{severity}:</span> {issue.message}
        </li>
      ))}
    </ul>
  );
}
