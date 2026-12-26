/** EditorArea: the editor of whatever is selected in the navigator (a question, a page, a routing rule, the doors, the read-only areas). */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import type { LintIssue } from '@intake/shared/lint/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { pad } from '../common/styles.ts';
import { AppPanel } from '../reviewer/index.ts';
import { DoorsArea } from './doors/DoorsArea.tsx';
import { AREA_NAMES, type Selection } from './editorModel.ts';
import { NewQuestion, type NewQuestionProps, type QuestionInWriting } from './NewQuestion.tsx';
import { QuestionEditor } from './QuestionEditor.tsx';
import { RubricView, WorkflowView } from './ReadOnlyAreas.tsx';
import { RoutingEditor } from './RoutingEditor.tsx';
import { ViewEditor } from './ViewEditor.tsx';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { ExplainResponse, ImportLibraryResponse } from '@intake/shared/api/admin';

const useStyles = makeStyles({
  empty: {
    ...textStyle.body,
    margin: 0,
    color: brand.slateGray,
    ...pad(density.pad.cardV, density.pad.cardH),
  },
});

export interface EditorAreaProps {
  typeId: string;
  selection: Selection | null;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  checks: { errors: readonly LintIssue[]; warnings: readonly LintIssue[] };
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
  go: (s: Selection | null) => void;
  /** The question being written under "Add a question", kept by the page. */
  written: QuestionInWriting | null;
  onWrite: NewQuestionProps['onWrite'];
  onCreated: (id: string, info: { label: string; sectionId: string }) => void;
  onImported: (res: ImportLibraryResponse) => void;
}

export function EditorArea({
  typeId,
  selection,
  definition: def,
  send,
  checks,
  answers,
  onAnswerChange,
  explainOnServer,
  go,
  written,
  onWrite,
  onCreated,
  onImported,
}: EditorAreaProps) {
  const styles = useStyles();
  if (!selection) return <p className={styles.empty}>Choose a question, page or rule on the left to edit it.</p>;
  if (selection.area === 'newQuestion') {
    return (
      <AppPanel title="Add a question">
        <NewQuestion definition={def} written={written} onWrite={onWrite} send={send} onCreated={onCreated} />
      </AppPanel>
    );
  }
  if (selection.area === 'question') {
    const q = def.questions.find((x) => x.id === selection.id);
    if (!q) return <p className={styles.empty}>That question is no longer in the draft.</p>;
    return (
      <AppPanel title={q.label}>
        <QuestionEditor
          key={q.id}
          question={q}
          definition={def}
          send={send}
          onSelectQuestion={(id) => go(id ? { area: 'question', id } : null)}
          answers={answers}
          onAnswerChange={onAnswerChange}
          explainOnServer={explainOnServer}
        />
      </AppPanel>
    );
  }
  if (selection.area === 'view') {
    const v = def.views.find((x) => x.id === selection.id);
    return v ? (
      <AppPanel title={v.title}>
        <ViewEditor key={v.id} view={v} definition={def} send={send} />
      </AppPanel>
    ) : (
      <p className={styles.empty}>That page is no longer in the draft.</p>
    );
  }
  if (selection.area === 'routingRule') {
    const r = def.routing.rules.find((x) => x.domain === selection.id);
    const label = def.domains.find((d) => d.id === selection.id)?.label ?? selection.id ?? '';
    return r ? (
      <AppPanel title={`Routing: ${label}`}>
        <RoutingEditor key={r.domain} rule={r} definition={def} send={send} answers={answers} onAnswerChange={onAnswerChange} explainOnServer={explainOnServer} />
      </AppPanel>
    ) : (
      <p className={styles.empty}>That routing rule is no longer in the draft.</p>
    );
  }
  if (
    selection.area === 'door' ||
    selection.area === 'doorRequirement' ||
    selection.area === 'documentKinds' ||
    selection.area === 'documentKind' ||
    selection.area === 'library'
  ) {
    return (
      <DoorsArea
        selection={selection}
        typeId={typeId}
        definition={def}
        send={send}
        checks={checks}
        answers={answers}
        onAnswerChange={onAnswerChange}
        explainOnServer={explainOnServer}
        onSelect={go}
        onImported={onImported}
      />
    );
  }
  if (selection.area === 'workflow') {
    return (
      <AppPanel title={AREA_NAMES.workflow}>
        <WorkflowView definition={def} />
      </AppPanel>
    );
  }
  return (
    <AppPanel title={AREA_NAMES.rubric}>
      <RubricView definition={def} />
    </AppPanel>
  );
}
