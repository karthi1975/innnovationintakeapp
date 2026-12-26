/** The editors of two kinds of requirement: questions asked in the app (which page), and a document someone must supply (which kind, how many, where its result goes). */
import { makeStyles } from '@fluentui/react-components';
import type { DoorRequirement, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { countOf } from '../adminWords.ts';
import { CommitInput, SelectField } from '../controls.tsx';
import { doorViewChoices } from './doorModel.ts';

const useStyles = makeStyles({
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  list: { margin: 0, paddingLeft: density.pad.cardH, ...textStyle.body },
});

export type Setter = (fields: Record<string, unknown>, clear?: string[]) => Promise<boolean>;

export function QuestionsKind({ r, definition, set }: { r: Extract<DoorRequirement, { kind: 'questions' }>; definition: Definition; set: Setter }) {
  const styles = useStyles();
  const views = doorViewChoices(definition, r.id, r.viewId);
  const view = definition.views.find((v) => v.id === r.viewId);
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  return (
    <>
      <SelectField
        label="Page of questions"
        hint="Only pages made of this IT domain's own questions are offered, and each page serves one requirement."
        value={views.some((v) => v.id === r.viewId) ? r.viewId : ''}
        placeholder="Choose a page"
        choices={views.map((v) => ({ value: v.id, label: v.title }))}
        onChange={(v) => v !== '' && void set({ viewId: v })}
      />
      {view ? (
        <>
          <p className={styles.note}>The page has {countOf(view.questionIds.length, 'question')}. Edit their wording under Questions.</p>
          <ul className={styles.list} aria-label="Questions on this page">
            {view.questionIds.map((id) => (
              <li key={id}>{byId.get(id)?.label ?? 'A question that no longer exists'}</li>
            ))}
          </ul>
        </>
      ) : (
        <p className={styles.note}>No page is chosen yet.</p>
      )}
    </>
  );
}

export function RequiredKind({ r, definition, set }: { r: RequiredDocumentRequirement; definition: Definition; set: Setter }) {
  const kinds = definition.documentKinds ?? [];
  const views = doorViewChoices(definition, r.id, r.resultViewId);
  return (
    <>
      <SelectField
        label="Kind of document"
        value={kinds.some((k) => k.id === r.documentKindId) ? r.documentKindId : ''}
        placeholder="Choose a kind of document"
        choices={kinds.map((k) => ({ value: k.id, label: k.label }))}
        onChange={(v) => v !== '' && void set({ documentKindId: v })}
        hint={kinds.length === 0 ? 'There are no document kinds yet. Add one under Document kinds.' : undefined}
      />
      <CommitInput
        label="Fewest files needed"
        hint="A whole number from 1 to 10."
        value={String(r.minFiles)}
        check={(t) => (/^\d+$/.test(t) && Number(t) >= 1 && Number(t) <= 10 ? null : 'Enter a whole number from 1 to 10.')}
        onCommit={(t) => void set({ minFiles: Number(t) })}
      />
      <SelectField
        label="Page that records the result"
        hint="Optional. Only pages made of this IT domain's own questions are offered."
        value={r.resultViewId !== undefined && views.some((v) => v.id === r.resultViewId) ? r.resultViewId : ''}
        placeholder="No page"
        choices={views.map((v) => ({ value: v.id, label: v.title }))}
        onChange={(v) => void (v === '' ? set({}, ['resultViewId']) : set({ resultViewId: v }))}
      />
    </>
  );
}
