/** EditorRail: the tabs at the side of the editor: Try this rule (a computed routing rule only, the first one then), Preview, Checks and Changes. Only the open tab is drawn. */
import type { AnswerValue, Definition } from '@intake/shared/definitions/types';
import type { DefinitionDiff } from '@intake/shared/engine/diff/index';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { LintIssue } from '@intake/shared/lint/index';
import { AppTabs, type AppTab } from '../common/index.ts';
import { ChangesPane } from './ChangesPane.tsx';
import { ChecksPane, ChecksSummary } from './ChecksPane.tsx';
import type { Selection } from './editorModel.ts';
import { PreviewPane } from './PreviewPane.tsx';
import { TryRulePane } from './TryRulePane.tsx';

export interface EditorRailProps {
  typeId: string;
  definition: Definition;
  selection: Selection | null;
  tab: string;
  onTab: (id: string) => void;
  viewId: string;
  onViewChange: (id: string) => void;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  highlightId: string | undefined;
  onClear: () => void;
  errors: readonly LintIssue[];
  warnings: readonly LintIssue[];
  onGo: (s: Selection | null) => void;
  checking: boolean;
  serverProblem: string | null;
  onCheckAgain: () => void;
  diff: DefinitionDiff | undefined;
  diffLoading: boolean;
  diffFailed: boolean;
  comparedTo: number | null | undefined;
  published: Definition | undefined;
  onUndo: (edit: DefinitionEdit) => void;
  onRetryDiff: () => void;
  revision: number;
  unsaved: boolean;
  onReadAgain: () => Promise<boolean>;
}

/** The tab that is open: the one asked for if it is there, otherwise "Try this rule" for a rule and Preview for anything else. */
export const tabOpen = (asked: string | null, selection: Selection | null, def: Definition): string => {
  const rule = isTryable(selection, def);
  if (asked === 'try' && rule) return 'try';
  if (asked === null && rule) return 'try';
  return asked !== null && asked !== 'try' ? asked : 'preview';
};

/** A routing rule the app decides from the answers can be tried; one decided by hand cannot. */
export const isTryable = (selection: Selection | null, def: Definition): boolean =>
  selection?.area === 'routingRule' && def.routing.rules.some((r) => r.domain === selection.id && r.mode === 'computed');

/** "0 errors, 9 warnings", on the tab and on the button that opens this pane where there is no room beside the form. */
export const findingsWords = (errors: number, warnings: number): string => `${errors} ${errors === 1 ? 'error' : 'errors'}, ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`;

export function EditorRail(p: EditorRailProps) {
  const errorsCount = p.errors.length;
  const warnCount = p.warnings.length;
  const tabs: AppTab[] = [
    ...(isTryable(p.selection, p.definition) && p.selection?.id !== undefined
      ? [
          {
            id: 'try',
            label: 'Try this rule',
            place: `try ${p.selection.id}`,
            panel: <TryRulePane typeId={p.typeId} domain={p.selection.id} revision={p.revision} unsaved={p.unsaved} definition={p.definition} onReadAgain={p.onReadAgain} />,
          },
        ]
      : []),
    {
      id: 'preview',
      label: 'Preview',
      panel: (
        <PreviewPane
          definition={p.definition}
          viewId={p.viewId}
          onViewChange={p.onViewChange}
          answers={p.answers}
          onAnswerChange={p.onAnswerChange}
          highlightId={p.highlightId}
          onClear={p.onClear}
        />
      ),
    },
    {
      id: 'checks',
      label: 'Checks',
      note: errorsCount + warnCount === 0 ? 'None' : findingsWords(errorsCount, warnCount),
      top: <ChecksSummary errors={p.errors} warnings={p.warnings} />,
      panel: (
        <ChecksPane
          definition={p.definition}
          errors={p.errors}
          warnings={p.warnings}
          onGo={p.onGo}
          checking={p.checking}
          serverProblem={p.serverProblem}
          onCheckAgain={p.onCheckAgain}
        />
      ),
    },
    {
      id: 'changes',
      label: 'Changes',
      note: String(p.diff?.entries.length ?? 0),
      panel: (
        <ChangesPane
          diff={p.diff}
          loading={p.diffLoading}
          failed={p.diffFailed}
          comparedTo={p.comparedTo}
          published={p.published}
          draft={p.definition}
          onGo={p.onGo}
          onUndo={p.onUndo}
          onRetry={p.onRetryDiff}
        />
      ),
    },
  ];
  return <AppTabs label="Preview, checks and changes" selected={p.tab} onSelect={p.onTab} tabs={tabs} fill />;
}
