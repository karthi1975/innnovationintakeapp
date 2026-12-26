/**
 * Definition editor (`/admin/types/:typeId`, administrators only): one request type's draft. Left, the outline of the areas; middle, the editor
 * of the selected item; right, the tabs (Try this rule, Preview, Checks, Changes). At the foot: the save line and the one main button, Publish…,
 * which opens its plan in place. Every edit is saved at once with the revision last seen. One administrator publishes (D-29); requests already
 * started keep their version (D-28).
 */
import { Spinner, makeStyles } from '@fluentui/react-components';
import type { AdminTypeSummary, DraftView } from '@intake/shared/api/admin';
import type { AnswerValue, Condition } from '@intake/shared/definitions/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NoDraft } from './NoDraft.tsx';
import { EditorHead } from '../../components/admin/EditorHead.tsx';
import { useEditorReads } from './useEditorReads.ts';
import { usePublishing } from './usePublishing.ts';
import { EditorNotices } from '../../components/admin/EditorNotices.tsx';
import { EditorArea } from '../../components/admin/EditorArea.tsx';
import { EditorFoot } from '../../components/admin/EditorFoot.tsx';
import { EditorRail, tabOpen } from '../../components/admin/EditorRail.tsx';
import { changedKeys, selectionFromParams, type Selection } from '../../components/admin/editorModel.ts';
import { useEditorChecks } from '../../components/admin/useEditorChecks.ts';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { useAdminDraft, useAdminTypes, useDiscard, useDiscardCount, useDraftDiff, usePublish, useServerLint, useVersion } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import { Link, useParams, useSearchParams } from 'react-router';
import { DiscardDialog } from '../../components/admin/DiscardDialog.tsx';
import { EditorNavigator } from '../../components/admin/EditorNavigator.tsx';
import { TypingContext } from '../../components/admin/typing.ts';
import { useDraftEditor } from '../../components/admin/useDraftEditor.ts';
import { AppSaveStatus } from '../../components/layout/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  sub: { ...textStyle.body, margin: 0, color: brand.slateGray },
  layout: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    columnGap: density.gap.section,
    rowGap: density.gap.section,
    alignItems: 'start',
    [media.wide]: { gridTemplateColumns: `${density.width.navigator} minmax(0, 1fr) ${density.width.editorRail}` },
  },
  empty: { ...textStyle.body, color: brand.slateGray },
});

const EMPTY: Readonly<Record<string, AnswerValue | undefined>> = {};

export function DefinitionEditor() {
  const { typeId = '' } = useParams();
  const types = useAdminTypes();
  const draft = useAdminDraft(typeId);
  const type = types.data?.items.find((t) => t.id === typeId);
  usePageTitle(type ? `Edit ${type.label}` : 'Edit request type');
  const styles = useStyles();

  if (draft.isPending || types.isPending) return <Spinner size="tiny" label="Loading the draft…" labelPosition="after" />;
  const failure = draft.isError || types.isError ? toApiFailure(draft.error ?? types.error) : null;
  const gone = failure !== null && (failure.status === 403 || failure.status === 404);
  // A first load that failed shows the full error. A later read that failed keeps the editor and the person's edits.
  if (failure !== null && (gone || draft.data === undefined || types.data === undefined)) {
    return (
      <div role="alert">
        <AppMessageBar intent="error" title={failure.status === 404 ? 'That request type does not exist.' : 'We could not load the draft.'}>
          {failure.message}{' '}
          <AppButton variant="secondary" onClick={() => void Promise.all([draft.refetch(), types.refetch()])}>
            Try again
          </AppButton>
        </AppMessageBar>
      </div>
    );
  }
  if (!type) {
    return (
      <div className={styles.page}>
        <AppMessageBar intent="error" title="That request type does not exist.">
          <Link to="/admin">Back to request types</Link>
        </AppMessageBar>
      </div>
    );
  }
  if (draft.data === undefined) return null;
  if (draft.data.draft === null) return <NoDraft type={type} typeId={typeId} />;
  return (
    <EditorLoaded
      key={typeId}
      typeId={typeId}
      type={type}
      initial={draft.data.draft}
      refreshFailed={failure?.message ?? null}
      onRefresh={() => void Promise.all([draft.refetch(), types.refetch()])}
    />
  );
}

function EditorLoaded({
  typeId,
  type,
  initial,
  refreshFailed,
  onRefresh,
}: {
  typeId: string;
  type: AdminTypeSummary;
  initial: DraftView;
  refreshFailed: string | null;
  onRefresh: () => void;
}) {
  const styles = useStyles();
  const me = useMe();
  const editor = useDraftEditor(typeId, initial, me.data?.name);
  const [params, setParams] = useSearchParams();
  const def = editor.definition;
  const selection = selectionFromParams(params);
  const tab = tabOpen(params.get('tab'), selection, def);
  const viewId = params.get('view') ?? def.views[0]?.id ?? '';
  const [answers, setAnswers] = useState<Record<string, AnswerValue | undefined>>({ ...EMPTY });
  const [discarding, setDiscarding] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [added, setAdded] = useState<{ id: string; message: string } | null>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const [highlightCleared, setHighlightCleared] = useState<string | null>(null);

  const diffQ = useDraftDiff(typeId, editor.revision);
  const published = useVersion(typeId, initial.basedOnVersion);
  const serverLint = useServerLint(typeId);
  const publish = usePublish(typeId);
  const discard = useDiscard(typeId);
  const discardCount = useDiscardCount(typeId, discarding);
  const merged = useEditorChecks(def, published.data?.definition, editor.serverLint ?? serverLint.data ?? null, editor.revision);

  const pub = usePublishing(typeId, type, editor, setDone, me.data?.name, merged.warnings);
  const doneRef = useRef<HTMLDivElement>(null);
  // After publishing (or discarding) the keyboard is taken to the message that says so.
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const diff = diffQ.data?.diff;
  const changes = diff?.entries.length ?? 0;
  const changed = useMemo(() => changedKeys(diff?.entries ?? []), [diff]);

  const go = (s: Selection | null): void => {
    setAdded((a) => (a && s?.area === 'question' && s.id === a.id ? a : null));
    const next = new URLSearchParams(params);
    next.delete('area');
    next.delete('item');
    // A rule opens on "Try this rule", whatever tab was open for the last thing.
    if (s?.area === 'routingRule') next.delete('tab');
    if (s) {
      next.set('area', s.area);
      if (s.id !== undefined) next.set('item', s.id);
    }
    setParams(next, { replace: true });
  };
  const setParam = (key: string, value: string): void => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };
  const setAnswer = (id: string, value: AnswerValue | undefined): void => setAnswers((a) => ({ ...a, [id]: value }));
  const explainOnServer = (condition: Condition, ans: Record<string, AnswerValue>) => adminService.explain(typeId, { condition, answers: ans });
  const { readAgain, focusEditor } = useEditorReads(typeId, editor, pub.unsaved, regionRef);
  // The Add panel unmounts after adding; keep keyboard focus in the editor instead of dropping it to the page.
  const addedId = added?.id;
  const landed = addedId !== undefined && selection?.area === 'question' && selection.id === addedId;
  useEffect(() => {
    if (landed && (document.activeElement === null || document.activeElement === document.body)) regionRef.current?.focus();
  }, [landed, addedId]);

  const highlightId = editor.lastEdited?.startsWith('question:') && editor.lastEdited !== highlightCleared ? editor.lastEdited.slice('question:'.length) : undefined;
  return (
    <TypingContext.Provider value={editor.typing}>
      <div className={styles.page}>
        <EditorHead typeId={typeId} label={type.label} basedOn={initial.basedOnVersion} changes={changes} />
        <div role="status" aria-live="polite" tabIndex={-1} ref={doneRef}>
          {done ? <AppMessageBar intent="success" title={done} /> : null}
        </div>
        <EditorNotices refreshFailed={refreshFailed} onRefresh={onRefresh} editor={editor} />

        <div className={styles.layout}>
          <EditorNavigator definition={def} selected={selection} onSelect={(s) => go(s)} changed={changed} added={added ?? undefined} onPicked={focusEditor} />
          <div aria-label="Editor" role="region" tabIndex={-1} ref={regionRef}>
            <EditorArea
              typeId={typeId}
              selection={selection}
              definition={def}
              send={editor.send}
              checks={merged}
              answers={answers}
              onAnswerChange={setAnswer}
              explainOnServer={explainOnServer}
              go={go}
              onCreated={(id, info) => {
                go({ area: 'question', id });
                const where = def.sections.find((x) => x.id === info.sectionId)?.title ?? 'its section';
                setAdded({ id, message: `Added “${info.label}” at the end of “${where}”.` });
              }}
              onImported={(res) => {
                editor.adopt(res.draft);
                editor.setLintFromServer(res.lint);
              }}
            />
          </div>
          <EditorRail
            typeId={typeId}
            definition={def}
            selection={selection}
            tab={tab}
            onTab={(id) => setParam('tab', id)}
            viewId={viewId}
            onViewChange={(id) => setParam('view', id)}
            answers={answers}
            onAnswerChange={setAnswer}
            highlightId={highlightId}
            onClear={() => setHighlightCleared(editor.lastEdited)}
            errors={merged.errors}
            warnings={merged.warnings}
            onGo={(s) => go(s)}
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
            onReadAgain={readAgain}
          />
        </div>

        <EditorFoot
          status={
            editor.status ? <AppSaveStatus status={editor.status} {...(editor.status.kind === 'failed' ? { onRetry: editor.retry } : {})} /> : <span>No changes sent yet</span>
          }
          errorsCount={merged.errors.length}
          changes={changes}
          editBlock={pub.editBlock}
          open={pub.publishing}
          onOpen={() => pub.setPublishing(true)}
          onDiscard={() => setDiscarding(true)}
          step={{
            typeLabel: type.label,
            nextVersion: pub.nextVersion,
            revision: editor.revision,
            diff,
            errors: merged.errors,
            warnings: merged.warnings,
            note: pub.note,
            setNote: pub.setNote,
            acknowledged: pub.acknowledged,
            setAcknowledged: pub.setAcknowledged,
            publish: (body) => publish.mutateAsync(body),
            onPublished: pub.onPublished,
            onCancel: () => pub.setPublishing(false),
            onReload: async () => {
              const ok = await readAgain();
              if (ok) {
                // The step closes, so the refusal and its button go with it; the page says what happened.
                pub.setPublishing(false);
                setDone('The draft was read again. Look at the changes, then publish.');
              }
              return ok;
            },
            onSettle: pub.settle,
          }}
        />
        {discarding ? (
          <DiscardDialog
            typeLabel={type.label}
            changes={discardCount.data ? discardCount.data.diff.entries.length : null}
            countFailed={discardCount.isError}
            publishedVersion={type.publishedVersion}
            onCancel={() => setDiscarding(false)}
            onDiscard={async () => {
              const res = await discard.mutateAsync();
              if (res.draft) editor.adopt(res.draft);
              setDiscarding(false);
              pub.reset();
              setDone(`The draft of ${type.label} was discarded.`);
              go(null);
            }}
          />
        ) : null}
      </div>
    </TypingContext.Provider>
  );
}
