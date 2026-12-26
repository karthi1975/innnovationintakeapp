/**
 * ViewEditor: one page of the form (a "view"): its title, how it is laid out (one question per page, or many on one
 * screen), the order of its questions, and which questions share a page. Reordering is by "Move up" and "Move down"
 * buttons and a position list, so it works from the keyboard without drag and drop.
 *
 * HCI: Flexibility (a position list as well as the buttons), Constraints (a question can be added once), Mapping
 * (layout is named for what the person sees), Tolerance (removing a question from a page does not delete it).
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Definition, LayoutSpec, View } from '@intake/shared/definitions/types';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { CommitInput, SelectField } from './controls.tsx';
import { useKeptAdd } from './useKeptAdd.ts';

export interface ViewEditorProps {
  view: View;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
}

const PAGED: LayoutSpec = { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' };
const SECTIONED: LayoutSpec = { kind: 'sectioned', chunkSize: 5, outline: 'side', context: ['earlierAnswers'], density: 'comfortable', aiEntry: 'none' };

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: density.gap.inline, rowGap: density.gap.tight, ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white },
  name: { flexGrow: 1, minWidth: density.width.term, overflowWrap: 'anywhere', ...textStyle.body },
  position: { width: density.width.shortInput },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, alignItems: 'flex-end' },
});

export function ViewEditor({ view, definition, send }: ViewEditorProps) {
  const styles = useStyles();
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const ids = view.questionIds;
  const reorder = (from: number, to: number): void => {
    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (moved === undefined) return;
    next.splice(to, 0, moved);
    void send({ op: 'viewReorderQuestions', viewId: view.id, questionIds: next });
  };
  const notInView = definition.questions.filter((q) => !ids.includes(q.id));
  const layoutKind = view.layout.kind;
  const paged = view.layout.kind === 'paged' ? view.layout : null;
  const sectioned = view.layout.kind === 'sectioned' ? view.layout : null;
  const setLayout = (layout: LayoutSpec): void => void send({ op: 'update', collection: 'view', id: view.id, set: { layout } });

  return (
    <div className={styles.root}>
      <CommitInput
        label="Page title"
        required
        value={view.title}
        check={(t) => (t === '' ? 'A page needs a title.' : null)}
        onCommit={(t) => void send({ op: 'update', collection: 'view', id: view.id, set: { title: t } })}
      />
      <SelectField
        label="How the page is laid out"
        value={layoutKind}
        choices={[
          { value: 'paged', label: 'One question (or group) per screen, with Continue' },
          { value: 'sectioned', label: 'Many questions on one screen, by section' },
        ]}
        onChange={(v) => setLayout(v === 'paged' ? PAGED : SECTIONED)}
      />
      {paged ? (
        <SelectField
          label="What shares a screen"
          value={paged.chunkBy}
          choices={[
            { value: 'question', label: 'Each question on its own screen' },
            { value: 'pageGroup', label: 'Questions with the same page group together' },
          ]}
          onChange={(v) => setLayout({ ...paged, chunkBy: v as 'question' | 'pageGroup' })}
        />
      ) : null}
      {sectioned ? (
        <SelectField
          label="Questions shown at a time"
          value={String(sectioned.chunkSize)}
          choices={[3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: `${n} at a time` }))}
          onChange={(v) => setLayout({ ...sectioned, chunkSize: Number(v) })}
        />
      ) : null}

      <div role="group" aria-label="Questions on this page">
        <Text as="h3" className={styles.heading}>
          Questions on this page ({ids.length})
        </Text>
        <ul className={styles.list}>
          {ids.map((id, i) => {
            const q = byId.get(id);
            const label = q?.label ?? `A question that no longer exists (${id})`;
            return (
              <li key={id} className={styles.row}>
                <span className={styles.name}>{`${i + 1}. ${label}`}</span>
                <AppButton variant="secondary" aria-label={`Move “${label}” up`} disabledFocusable={i === 0} onClick={i === 0 ? undefined : () => reorder(i, i - 1)}>
                  Move up
                </AppButton>
                <AppButton variant="secondary" aria-label={`Move “${label}” down`} disabledFocusable={i === ids.length - 1} onClick={i === ids.length - 1 ? undefined : () => reorder(i, i + 1)}>
                  Move down
                </AppButton>
                <div className={styles.position}>
                  <SelectField label={`Position of “${label}”`} hideLabel value={String(i)} choices={ids.map((_, n) => ({ value: String(n), label: `Position ${n + 1}` }))} onChange={(v) => reorder(i, Number(v))} />
                </div>
                <AppButton variant="ghost" aria-label={`Take “${label}” off this page`} onClick={() => void send({ op: 'viewRemoveQuestion', viewId: view.id, questionId: id })}>
                  Take off this page
                </AppButton>
                {paged && q ? (
                  <div className={styles.name}>
                    <CommitInput
                      label={`Page group of “${label}”`}
                      hint="Questions with the same name share a screen."
                      value={q.pageGroup ?? ''}
                      onCommit={(t) => void send({ op: 'update', collection: 'question', id: q.id, ...(t === '' ? { clear: ['pageGroup'] } : { set: { pageGroup: t } }) })}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        {ids.length === 0 ? <p className={styles.note}>This page has no questions, so people cannot use it. Add one below.</p> : null}
      </div>

      {notInView.length > 0 ? (
        <AddToView questions={notInView.map((q) => ({ value: q.id, label: q.label }))} onAdd={(id) => void send({ op: 'viewAddQuestion', viewId: view.id, questionId: id })} />
      ) : (
        <p className={styles.note}>Every question is already on this page.</p>
      )}
    </div>
  );
}


function AddToView({ questions, onAdd }: { questions: { value: string; label: string }[]; onAdd: (id: string) => void }) {
  const styles = useStyles();
  const { value: pick, change, added } = useKeptAdd('question', '', (id) => id === '' || questions.some((q) => q.value === id));
  return (
    <div className={styles.actions}>
      <SelectField label="Add a question to this page" value={pick} placeholder="Choose a question" choices={questions} onChange={change} />
      <AppButton
        variant="secondary"
        disabledFocusable={pick === ''}
        onClick={
          pick === ''
            ? undefined
            : () => {
                onAdd(pick);
                added('');
              }
        }
      >
        Add to this page
      </AppButton>
    </div>
  );
}
