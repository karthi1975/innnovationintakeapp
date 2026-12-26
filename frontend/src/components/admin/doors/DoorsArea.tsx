/**
 * The Doors area of the definition editor ("IT domains" on screen): the editor for whatever the person chose in the
 * navigator. An IT domain (guidance, contacts, what it needs), one requirement, the kinds of document, or the
 * library import. Each is one panel with its own heading.
 */
import type { ExplainResponse, ImportLibraryResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { AnswerValue, Condition, Definition } from '@intake/shared/definitions/types';
import { AppPanel } from '../../reviewer/index.ts';
import type { Selection } from '../editorModel.ts';
import { DocumentKindEditor, DocumentKindsList } from './DocumentKindEditor.tsx';
import { DoorOverview } from './DoorOverview.tsx';
import type { Checks } from './EntityChecks.tsx';
import { LibraryImport } from './LibraryImport.tsx';
import { RequirementEditor } from './RequirementEditor.tsx';

export interface DoorsAreaProps {
  selection: Selection;
  typeId: string;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  checks: Checks;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
  onSelect: (s: Selection | null) => void;
  onImported: (res: ImportLibraryResponse) => void;
}

const gone = (what: string) => <AppPanel title={`That ${what} is no longer in the draft.`}>{null}</AppPanel>;

export function DoorsArea({ selection, typeId, definition: def, send, checks, answers, onAnswerChange, explainOnServer, onSelect, onImported }: DoorsAreaProps) {
  switch (selection.area) {
    case 'door': {
      const d = def.domains.find((x) => x.id === selection.id);
      if (!d) return gone('IT domain');
      return (
        <AppPanel title={d.label}>
          <DoorOverview domain={d.id} definition={def} send={send} checks={checks} onSelect={onSelect} />
        </AppPanel>
      );
    }
    case 'doorRequirement': {
      const r = (def.doorRequirements ?? []).find((x) => x.id === selection.id);
      if (!r) return gone('requirement');
      return (
        <AppPanel title={r.label}>
          <RequirementEditor
            key={r.id}
            requirement={r}
            definition={def}
            send={send}
            checks={checks}
            answers={answers}
            onAnswerChange={onAnswerChange}
            explainOnServer={explainOnServer}
            onRemoved={() => onSelect({ area: 'door', id: r.domain })}
          />
        </AppPanel>
      );
    }
    case 'documentKinds':
      return (
        <AppPanel title="Document kinds">
          <DocumentKindsList definition={def} send={send} onSelect={(id) => onSelect({ area: 'documentKind', id })} />
        </AppPanel>
      );
    case 'documentKind': {
      const k = (def.documentKinds ?? []).find((x) => x.id === selection.id);
      if (!k) return gone('kind of document');
      return (
        <AppPanel title={k.label}>
          <DocumentKindEditor key={k.id} kind={k} definition={def} send={send} checks={checks} onRemoved={() => onSelect({ area: 'documentKinds' })} />
        </AppPanel>
      );
    }
    default:
      return (
        <AppPanel title="Import from library">
          <LibraryImport typeId={typeId} definition={def} onImported={onImported} />
        </AppPanel>
      );
  }
}
