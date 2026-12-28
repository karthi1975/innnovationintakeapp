/**
 * EditorWorkspace: one request type's draft, as a workspace that fills the window. Above, the compact
 * head with the save line and the one main button, Publish…. Left, the outline of the areas; middle, the editor of the selected item; right, the tabs
 * (Try this rule, Preview, Checks, Changes). Each pane scrolls on its own and the page does not. From 900 the right pane opens in the middle's place;
 * under 900 wide or 600 tall it is one column with ordinary scrolling. Every edit is saved at once with the revision last seen. One administrator
 * publishes (D-29); requests already started keep their version (D-28).
 */
import { makeStyles, mergeClasses } from '@fluentui/react-components';
import type { AdminTypeSummary, DraftView } from '@intake/shared/api/admin';
import type { AnswerValue, Condition } from '@intake/shared/definitions/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EditorHead } from '../../components/admin/EditorHead.tsx';
import { useEditorPlace } from './useEditorPlace.ts';
import { useKeptWords } from './useKeptWords.ts';
import { useDiscarding } from './useDiscarding.ts';
import { usePublishing } from './usePublishing.ts';
import { EditorNotices } from '../../components/admin/EditorNotices.tsx';
import { EditorArea } from '../../components/admin/EditorArea.tsx';
import { KeptItem } from '../../components/admin/KeptItem.tsx';
import { EditorMiddle } from '../../components/admin/EditorMiddle.tsx';
import { PublishStep } from '../../components/admin/PublishStep.tsx';
import { VersionsBox } from '../../components/admin/VersionsBox.tsx';
import type { QuestionInWriting } from '../../components/admin/NewQuestion.tsx';
import { EditorRail, findingsWords } from '../../components/admin/EditorRail.tsx';
import { changedKeys, keyOfSelection } from '../../components/admin/editorModel.ts';
import { useEditorChecks } from '../../components/admin/useEditorChecks.ts';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { useDraftDiff, usePublish, useServerLint, useVersion } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import { DiscardDialog } from '../../components/admin/DiscardDialog.tsx';
import { EditorNavigator } from '../../components/admin/EditorNavigator.tsx';
import { TypingContext } from '../../components/admin/typing.ts';
import { useDraftEditor } from '../../components/admin/useDraftEditor.ts';
import { AppSaveStatus } from '../../components/layout/index.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { density, media } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    [media.workspace]: { flexGrow: 1, minHeight: 0 },
  },
  // However much there is to say, the panes keep their room.
  top: { flexShrink: 0 },
  // Nothing to say takes no room.
  notices: {
    '& > :not(:empty)': { marginTop: density.gap.inline },
    [media.workspace]: { maxHeight: density.noticesMax, overflowY: 'auto' },
  },
  panes: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    columnGap: density.gap.section,
    rowGap: density.gap.section,
    [media.workspace]: {
      flexGrow: 1,
      minHeight: 0,
      gridTemplateRows: 'minmax(0, 1fr)',
    },
    [media.twoOfThree]: { gridTemplateColumns: `${density.width.navigator} minmax(0, 1fr)` },
    [media.threePanes]: {
      gridTemplateColumns: `${density.width.navigator} minmax(0, 1fr) ${density.width.editorRail}`,
    },
  },
  side: { display: 'flex', flexDirection: 'column', minWidth: 0, [media.workspace]: { minHeight: 0 } },
  away: { display: 'none' },
});

const EMPTY: Readonly<Record<string, AnswerValue | undefined>> = {};

export interface EditorWorkspaceProps {
  typeId: string;
  type: AdminTypeSummary;
  initial: DraftView;
  refreshFailed: string | null;
  onRefresh: () => void;
}

export function EditorWorkspace({ typeId, type, initial, refreshFailed, onRefresh }: EditorWorkspaceProps) {
  const styles = useStyles();
  const me = useMe();
  const editor = useDraftEditor(typeId, initial, me.data?.name);
  const def = editor.definition;
  const [answers, setAnswers] = useState<Record<string, AnswerValue | undefined>>({ ...EMPTY });
  const [done, setDone] = useState<string | null>(null);
  const [added, setAdded] = useState<{ id: string; message: string } | null>(null);
  const [written, setWritten] = useState<QuestionInWriting | null>(null);
  const words = useKeptWords(editor, written);
  const [highlightCleared, setHighlightCleared] = useState<string | null>(null);

  const diffQ = useDraftDiff(typeId, editor.revision);
  const published = useVersion(typeId, initial.basedOnVersion);
  const serverLint = useServerLint(typeId);
  const publish = usePublish(typeId);
  const merged = useEditorChecks(def, published.data?.definition, editor.serverLint ?? serverLint.data ?? null, editor.revision);

  const pub = usePublishing(typeId, type, editor, setDone, me.data?.name, merged.warnings);
  const at = useEditorPlace(def, pub.publishing);
  const discarding = useDiscarding(typeId, editor, (draft) => {
    words.store.clear();
    setWritten(null);
    if (draft) editor.adopt(draft);
    pub.reset();
    setDone(`The draft of ${type.label} was discarded.`);
    at.go(null);
  });
  // "Discarded" (or published) tells what just happened; once the person edits again it is old news and goes. The line is taken out of the page in one step.
  const doneAt = useRef(editor.edits);
  useEffect(() => {
    if (done === null) doneAt.current = editor.edits;
    else if (editor.edits !== doneAt.current) setDone(null);
  }, [done, editor.edits]);
  const doneRef = useRef<HTMLDivElement>(null);
  // After publishing (or discarding) the keyboard is taken to the message that says so, but never out of a box the person is writing in by then.
  useEffect(() => {
    if (done && !document.activeElement?.matches('input, textarea, select')) doneRef.current?.focus();
  }, [done]);

  const diff = diffQ.data?.diff;
  const changes = diff?.entries.length ?? 0;
  const changed = useMemo(() => changedKeys(diff?.entries ?? []), [diff]);

  // The words about a question just added belong to it: another item takes them away.
  const addedNow = added !== null && at.selection?.area === 'question' && at.selection.id === added.id ? added.message : undefined;
  const setAnswer = (id: string, value: AnswerValue | undefined): void => setAnswers((a) => ({ ...a, [id]: value }));
  const explainOnServer = (condition: Condition, ans: Record<string, AnswerValue>) => adminService.explain(typeId, { condition, answers: ans });
  const highlightId = editor.lastEdited?.startsWith('question:') && editor.lastEdited !== highlightCleared ? editor.lastEdited.slice('question:'.length) : undefined;
  return (
    <TypingContext.Provider value={editor.typing}>
      <div className={styles.page} data-fill-window="">
        <div className={styles.top}>
          <EditorHead
            label={type.label}
            basedOn={initial.basedOnVersion}
            changes={changes}
            errorsCount={merged.errors.length}
            status={
              editor.status ? <AppSaveStatus status={editor.status} {...(editor.status.kind === 'failed' ? { onRetry: editor.retry } : {})} /> : <span>No changes sent yet</span>
            }
            editBlock={pub.editBlock}
            publishOpen={at.view === 'publish'}
            versionsOpen={at.view === 'versions'}
            onPublish={() => {
              pub.setPublishing(true);
              at.show('publish');
            }}
            onVersions={() => (at.view === 'versions' ? at.close('versions') : at.show('versions'))}
            onDiscard={discarding.ask}
            discarding={discarding.open}
            publishRef={at.publishRef}
            versionsRef={at.versionsRef}
            side={
              at.twoPanes ? (
                <AppButton variant="secondary" onClick={at.toggleSide}>
                  {at.sideOpen ? 'Back to the editor' : `Preview and checks: ${findingsWords(merged.errors.length, merged.warnings.length)}`}
                </AppButton>
              ) : null
            }
          />
          <div className={styles.notices}>
            <div role="status" aria-live="polite" tabIndex={-1} ref={doneRef}>
              {done ? <AppMessageBar intent="success" title={done} /> : null}
            </div>
            <EditorNotices refreshFailed={refreshFailed} onRefresh={onRefresh} editor={editor} />
          </div>
        </div>

        <div className={styles.panes}>
          <EditorNavigator
            typeId={typeId}
            definition={def}
            selected={at.selection}
            onSelect={at.choose}
            changed={changed}
            notSaved={words.items}
            added={addedNow}
            reveal={at.reveal}
          />
          <EditorMiddle
            view={at.view}
            itemKey={at.itemKey}
            paneRef={at.editorRef}
            className={at.sideOpen ? styles.away : undefined}
            form={
              <KeptItem key={at.itemKey} store={words.store} item={at.selection ? keyOfSelection(at.selection) : ''}>
                <EditorArea
                  typeId={typeId}
                  selection={at.selection}
                  definition={def}
                  send={editor.send}
                  checks={merged}
                  answers={answers}
                  onAnswerChange={setAnswer}
                  explainOnServer={explainOnServer}
                  go={at.go}
                  written={written}
                  onWrite={setWritten}
                  onCreated={(id, info) => {
                    at.go({ area: 'question', id });
                    const where = def.sections.find((x) => x.id === info.sectionId)?.title ?? 'its section';
                    setAdded({ id, message: `Added “${info.label}” at the end of “${where}”.` });
                  }}
                  onImported={(res) => {
                    void editor.takeNew(res.draft, res.entities);
                    editor.setLintFromServer(res.lint);
                  }}
                />
              </KeptItem>
            }
            step={
              pub.publishing ? (
                <PublishStep
                  typeLabel={type.label}
                  nextVersion={pub.nextVersion}
                  revision={editor.revision}
                  diff={diff}
                  errors={merged.errors}
                  warnings={merged.warnings}
                  notSaved={words.items.size}
                  note={pub.note}
                  setNote={pub.setNote}
                  acknowledged={pub.acknowledged}
                  setAcknowledged={pub.setAcknowledged}
                  blockedText={pub.editBlock}
                  publish={(body) => publish.mutateAsync({ ...body, ...editor.draftId })}
                  onPublished={pub.onPublished}
                  onTrouble={() => at.show('publish')}
                  onCancel={() => {
                    at.close('publish');
                    pub.setPublishing(false);
                  }}
                  movedBy={editor.movedBy}
                  onReload={async () => {
                    const ok = await pub.readAgain();
                    if (ok) {
                      // The step closes, so the refusal and its button go with it; the page says what happened.
                      pub.setPublishing(false);
                      setDone('The draft was read again. Look at the changes, then publish.');
                    }
                    return ok;
                  }}
                  onSettle={pub.settle}
                />
              ) : null
            }
            versions={<VersionsBox typeId={typeId} onClose={() => at.close('versions')} />}
          />
          <section aria-label="Preview and checks" className={mergeClasses(styles.side, at.twoPanes && !at.sideOpen && styles.away)}>
            <EditorRail
              typeId={typeId}
              definition={def}
              selection={at.selection}
              tab={at.tab}
              onTab={(id) => at.setParam('tab', id)}
              viewId={at.viewId}
              onViewChange={(id) => at.setParam('view', id)}
              answers={answers}
              onAnswerChange={setAnswer}
              highlightId={highlightId}
              onClear={() => setHighlightCleared(editor.lastEdited)}
              errors={merged.errors}
              warnings={merged.warnings}
              onGo={at.goTo}
              checking={serverLint.isPending}
              serverProblem={serverLint.isError ? 'The server could not be asked. The checks shown are from your browser.' : null}
              onCheckAgain={() => serverLint.mutate(undefined, { onSuccess: (l) => editor.setLintFromServer(l) })}
              diff={diff}
              diffLoading={diffQ.isPending}
              diffFailed={diffQ.isError}
              comparedTo={diffQ.data?.comparedTo}
              published={published.data?.definition}
              onUndo={(edit) => void editor.send(edit)}
              onRetryDiff={() => void diffQ.refetch()}
              revision={editor.revision}
              unsaved={pub.unsaved}
              onReadAgain={pub.readAgain}
            />
          </section>
        </div>
        {discarding.open ? (
          <DiscardDialog
            typeLabel={type.label}
            changes={discarding.changes}
            {...words.lost}
            countFailed={discarding.countFailed}
            sent={discarding.sent}
            publishedVersion={type.publishedVersion}
            onCancel={discarding.cancel}
            onDiscard={discarding.discard}
          />
        ) : null}
      </div>
    </TypingContext.Provider>
  );
}
