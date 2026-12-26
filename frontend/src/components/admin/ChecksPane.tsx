/**
 * ChecksPane: the draft's checks in words. The browser runs the shared linter on every change; the server's answer
 * (which also knows the earlier versions) is added when it has one. Errors block publishing and say how to fix
 * them; warnings must be acknowledged at publish. Each finding has a button that goes to the item.
 *
 * HCI: Feedback (plain words, beside a link to the item), Learned helplessness (every finding says where to go),
 * Constraints (publishing is blocked while errors exist, and the pane says why), Consistency (the same shape as the
 * form's error summary: a status line that names the count, then each finding).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { LintIssue } from '@intake/shared/lint/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { describeEntityKey, issueSentence, selectionForIssue } from './editorModel.ts';
import type { Definition } from '@intake/shared/definitions/types';
import type { Selection } from './editorModel.ts';

export interface ChecksPaneProps {
  definition: Definition;
  errors: readonly LintIssue[];
  warnings: readonly LintIssue[];
  onGo: (s: Selection) => void;
  onCheckAgain: () => void;
  checking: boolean;
  /** Said when the server could not be asked. */
  serverProblem: string | null;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  status: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, alignItems: 'flex-start', ...textStyle.body },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

const sentence = issueSentence;
const entityKey = (i: LintIssue): string => (i.entity ? describeEntityKey(`${i.entity.kind.replace(/ (\w)/g, (_m, c: string) => c.toUpperCase())}:${i.entity.id}`) : 'the draft');

/** What the checks found, in one line. It stays above the list while the list scrolls. */
export function ChecksSummary({ errors, warnings }: Pick<ChecksPaneProps, 'errors' | 'warnings'>) {
  const styles = useStyles();
  return (
    <p className={styles.status} role="status" aria-live="polite">
      {errors.length === 0 && warnings.length === 0
        ? 'No problems found. You can publish.'
        : [
            errors.length > 0 ? `${errors.length} ${errors.length === 1 ? 'error blocks' : 'errors block'} publishing.` : 'No errors.',
            warnings.length > 0 ? `${warnings.length} ${warnings.length === 1 ? 'warning needs' : 'warnings need'} acknowledging when you publish.` : '',
          ]
            .filter(Boolean)
            .join(' ')}
    </p>
  );
}

export function ChecksPane({ definition, errors, warnings, onGo, onCheckAgain, checking, serverProblem }: ChecksPaneProps) {
  const styles = useStyles();
  const list = (issues: readonly LintIssue[], kind: string) => (
    <ul className={styles.list} aria-label={kind}>
      {issues.map((i, n) => {
        const to = selectionForIssue(i, definition);
        return (
          <li key={`${i.rule}-${i.path}-${n}`} className={styles.item}>
            <span>{sentence(i)}</span>
            {to ? (
              <AppButton variant="secondary" aria-label={`Go to it, ${entityKey(i)}`} onClick={() => onGo(to)}>
                Go to it
              </AppButton>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className={styles.root}>
      {errors.length > 0 ? (
        <>
          <Text as="h3" className={styles.heading}>
            Errors ({errors.length})
          </Text>
          {list(errors, 'Errors')}
        </>
      ) : null}
      {warnings.length > 0 ? (
        <>
          <Text as="h3" className={styles.heading}>
            Warnings ({warnings.length})
          </Text>
          {list(warnings, 'Warnings')}
        </>
      ) : null}
      <div>
        <AppButton variant="secondary" disabledFocusable={checking} onClick={checking ? undefined : onCheckAgain}>
          {checking ? 'Checking…' : 'Check with the server'}
        </AppButton>
      </div>
      {serverProblem ? <p className={styles.note}>{serverProblem}</p> : <p className={styles.note}>The checks above run in your browser after every change. The server runs them again, with the earlier versions, when you press the button and when you publish.</p>}
    </div>
  );
}
