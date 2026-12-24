/**
 * Definition editor (`/admin/types/:typeId`, administrators only): one request type's draft, in three parts. Left, a
 * navigator of the areas (questions by section, pages, routing rules, workflow, rubric) with search and counts.
 * Middle, the editor of the selected item. Right, a tabbed rail: Preview (the draft in the real form renderer, with
 * sample answers), Checks (the linter in words) and Changes (the diff against the published version, with undo).
 * Every edit is saved at once as one typed operation with the revision last seen. Publishing opens a dialog that
 * says what changes first; one administrator publishes (D-29). Requests already started keep their version (D-28).
 *
 * HCI: Perceptibility (save status, change count, who changed what), Feedback (the preview and checks follow each
 * edit), Tolerance (undo a change, discard the draft after being told what is lost), Constraints (publishing is
 * unavailable while errors exist, and says why), Consistency (one primary action, "Publish…", always top right).
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { lintDefinition, type LintIssue } from '@intake/shared/lint/index';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ChangesPane } from '../../components/admin/ChangesPane.tsx';
import { ChecksPane } from '../../components/admin/ChecksPane.tsx';
import { DoorsArea } from '../../components/admin/doors/DoorsArea.tsx';
import { ConflictBar } from '../../components/admin/ConflictBar.tsx';
import { DiscardDialog } from '../../components/admin/DiscardDialog.tsx';
import { EditorNavigator } from '../../components/admin/EditorNavigator.tsx';
import { NewQuestion } from '../../components/admin/NewQuestion.tsx';
import { PreviewPane } from '../../components/admin/PreviewPane.tsx';
import { PublishDialog } from '../../components/admin/PublishDialog.tsx';
import { QuestionEditor } from '../../components/admin/QuestionEditor.tsx';
import { RoutingEditor } from '../../components/admin/RoutingEditor.tsx';
import { RubricView, WorkflowView } from '../../components/admin/ReadOnlyAreas.tsx';
import { TypingContext } from '../../components/admin/typing.ts';
import { useDraftEditor } from '../../components/admin/useDraftEditor.ts';
import { ViewEditor } from '../../components/admin/ViewEditor.tsx';
import { AREA_NAMES, changedKeys, selectionFromParams, type Selection } from '../../components/admin/editorModel.ts';
import { AppButton, AppMessageBar, AppTabs } from '../../components/common/index.ts';
import { AppSaveStatus } from '../../components/layout/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppPanel } from '../../components/reviewer/index.ts';
import { useAdminDraft, useAdminTypes, useDiscard, useDiscardCount, useDraftDiff, useOpenDraft, usePublish, useServerLint, useVersion } from '../../hooks/queries/useAdmin.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import type { AdminTypeSummary, DraftView, PublishResponse } from '@intake/shared/api/admin';
import type { Condition } from '@intake/shared/definitions/types';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  sub: { ...textStyle.body, margin: 0, color: brand.slateGray },
  headActions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline },
  standing: { ...textStyle.small, margin: 0, color: brand.slateGray },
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

function NoDraft({ type, typeId }: { type: AdminTypeSummary | undefined; typeId: string }) {
  const styles = useStyles();
  const open = useOpenDraft(typeId);
  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {type?.label ?? 'Request type'}
      </Text>
      <AppPanel title="No draft is open" prominent>
        <p>
          {type?.publishedVersion ? `Start a draft from version ${type.publishedVersion} to change its questions, rules and pages.` : 'This request type has nothing in it yet. Start a draft to add questions.'} Nothing changes for anyone until you publish.
        </p>
        {open.isError ? (
          <div role="alert">
            <AppMessageBar intent="error" title="The draft was not opened.">
              {toApiFailure(open.error).message}
            </AppMessageBar>
          </div>
        ) : null}
        <div>
          <AppButton variant="primary" disabledFocusable={open.isPending} onClick={() => open.mutate()}>
            Start a draft
          </AppButton>
        </div>
      </AppPanel>
    </div>
  );
}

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
  return <EditorLoaded key={typeId} typeId={typeId} type={type} initial={draft.data.draft} refreshFailed={failure?.message ?? null} onRefresh={() => void Promise.all([draft.refetch(), types.refetch()])} />;
}

function EditorLoaded({ typeId, type, initial, refreshFailed, onRefresh }: { typeId: string; type: AdminTypeSummary; initial: DraftView; refreshFailed: string | null; onRefresh: () => void }) {
  const styles = useStyles();
  const me = useMe();
  const editor = useDraftEditor(typeId, initial, me.data?.name);
  const [params, setParams] = useSearchParams();
  const def = editor.definition;

  const selection = selectionFromParams(params);
  const tab = params.get('tab') ?? 'preview';
  const viewId = params.get('view') ?? def.views[0]?.id ?? '';
  const [answers, setAnswers] = useState<Record<string, AnswerValue | undefined>>({ ...EMPTY });
  const [publishing, setPublishing] = useState(false);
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

  const local = useMemo(() => lintDefinition(def, { previousVersions: published.data ? [published.data.definition] : [] }), [def, published.data]);
  const server = editor.serverLint ?? serverLint.data ?? null;
  const merged = useMemo(() => {
    const seen = new Set<string>();
    const pick = (a: readonly LintIssue[], b: readonly LintIssue[]): LintIssue[] =>
      [...a, ...b].filter((i) => {
        const key = `${i.rule}|${i.path}|${i.message}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const use = server !== null && server.revision === editor.revision;
    const errors = pick(local.errors, use ? server.errors : []);
    const warnings = pick(local.warnings, use ? server.warnings : []);
    return { errors, warnings };
  }, [local, server, editor.revision]);

  const diff = diffQ.data?.diff;
  const changes = diff?.entries.length ?? 0;
  const changed = useMemo(() => changedKeys(diff?.entries ?? []), [diff]);

  const go = (s: Selection | null): void => {
    setAdded((a) => (a && s?.area === 'question' && s.id === a.id ? a : null));
    const next = new URLSearchParams(params);
    next.delete('area');
    next.delete('item');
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

  const rendered = (() => {
    if (!selection) return <p className={styles.empty}>Choose a question, page or rule on the left to edit it.</p>;
    if (selection.area === 'newQuestion') {
      return (
        <AppPanel title="Add a question">
          <NewQuestion definition={def} defaultSectionId={undefined} send={editor.send} onCreated={(id, info) => {
              go({ area: 'question', id });
              const where = def.sections.find((x) => x.id === info.sectionId)?.title ?? 'its section';
              setAdded({ id, message: `Added “${info.label}” at the end of “${where}”.` });
            }} />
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
            send={editor.send}
            onSelectQuestion={(id) => go(id ? { area: 'question', id } : null)}
            answers={answers}
            onAnswerChange={setAnswer}
            explainOnServer={explainOnServer}
          />
        </AppPanel>
      );
    }
    if (selection.area === 'view') {
      const v = def.views.find((x) => x.id === selection.id);
      return v ? (
        <AppPanel title={v.title}>
          <ViewEditor key={v.id} view={v} definition={def} send={editor.send} />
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
          <RoutingEditor key={r.domain} rule={r} definition={def} send={editor.send} answers={answers} onAnswerChange={setAnswer} explainOnServer={explainOnServer} />
        </AppPanel>
      ) : (
        <p className={styles.empty}>That routing rule is no longer in the draft.</p>
      );
    }
    if (selection.area === 'door' || selection.area === 'doorRequirement' || selection.area === 'documentKinds' || selection.area === 'documentKind' || selection.area === 'library') {
      return (
        <DoorsArea
          selection={selection}
          typeId={typeId}
          definition={def}
          send={editor.send}
          checks={merged}
          answers={answers}
          onAnswerChange={setAnswer}
          explainOnServer={explainOnServer}
          onSelect={go}
          onImported={(res) => {
            editor.adopt(res.draft);
            editor.setLintFromServer(res.lint);
          }}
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
  })();

  // The Add panel unmounts after adding; keep keyboard focus in the editor instead of dropping it to the page.
  const addedId = added?.id;
  const landed = addedId !== undefined && selection?.area === 'question' && selection.id === addedId;
  useEffect(() => {
    if (landed && (document.activeElement === null || document.activeElement === document.body)) regionRef.current?.focus();
  }, [landed, addedId]);

  const highlightId = editor.lastEdited?.startsWith('question:') && editor.lastEdited !== highlightCleared ? editor.lastEdited.slice('question:'.length) : undefined;
  const errorsCount = merged.errors.length;
  const warnCount = merged.warnings.length;
  const nextVersion = (type.publishedVersion ?? 0) + 1;

  const onPublished = (res: PublishResponse): void => {
    editor.adopt(res.draft);
    setPublishing(false);
    setDone(`Published ${type.label} version ${res.version}. Requests already started keep their version; new requests use version ${res.version}.`);
  };

  return (
    <TypingContext.Provider value={editor.typing}>
      <div className={styles.page}>
        <div className={styles.head}>
          <div>
            <Text as="h1" className={styles.title}>
              {type.label}
            </Text>
            <p className={styles.sub}>
              {initial.basedOnVersion ? `Draft from version ${initial.basedOnVersion}` : 'Draft, nothing published yet'} · {changes} {changes === 1 ? 'change' : 'changes'}
            </p>
          </div>
          <div className={styles.headActions}>
            {editor.status ? <AppSaveStatus status={editor.status} {...(editor.status.kind === 'failed' ? { onRetry: editor.retry } : {})} /> : <span>No changes sent yet</span>}
            <Link to={`/admin/types/${typeId}/versions`}>Version history</Link>
            <AppButton variant="secondary" onClick={() => setDiscarding(true)}>
              Discard draft…
            </AppButton>
            <AppButton
              variant="primary"
              aria-describedby={errorsCount > 0 || changes === 0 ? 'publish-blocked' : undefined}
              disabledFocusable={errorsCount > 0 || changes === 0}
              onClick={errorsCount > 0 || changes === 0 ? undefined : () => setPublishing(true)}
            >
              Publish…
            </AppButton>
          </div>
        </div>
        <p className={styles.standing}>Changes apply only to requests started after you publish.</p>
        {errorsCount > 0 || changes === 0 ? (
          <p id="publish-blocked" className={styles.standing}>
            {errorsCount > 0 ? `Publishing is unavailable while ${errorsCount} ${errorsCount === 1 ? 'error is' : 'errors are'} open. See Checks.` : 'There is nothing to publish yet.'}
          </p>
        ) : null}

        <div role="status" aria-live="polite">
          {done ? <AppMessageBar intent="success" title={done} /> : null}
        </div>
        {refreshFailed !== null ? (
          <div role="alert">
            <AppMessageBar intent="warning" title="We could not refresh the draft. What you see and your edits are still here.">
              {refreshFailed}{' '}
              <AppButton variant="secondary" onClick={onRefresh}>
                Try again
              </AppButton>
            </AppMessageBar>
          </div>
        ) : null}
        {editor.conflict ? <ConflictBar conflict={editor.conflict} waiting={editor.conflictsWaiting} onSeeTheirs={editor.seeTheirs} onReapply={editor.reapplyMine} onDismiss={editor.dismissConflict} /> : null}
        {editor.problem ? (
          <div role="alert">
            <AppMessageBar intent="error" title={editor.problem} />
          </div>
        ) : null}
        {editor.notice ? (
          <div role="status">
            <AppMessageBar intent="info" title={editor.notice}>
              <AppButton variant="ghost" onClick={editor.dismissNotice}>
                Dismiss
              </AppButton>
            </AppMessageBar>
          </div>
        ) : null}

        <div className={styles.layout}>
          <EditorNavigator definition={def} selected={selection} onSelect={(s) => go(s)} changed={changed} added={added ?? undefined} />
          <div aria-label="Editor" role="region" tabIndex={-1} ref={regionRef}>
            {rendered}
          </div>
          <AppTabs
            label="Preview, checks and changes"
            selected={tab}
            onSelect={(id) => setParam('tab', id)}
            tabs={[
              {
                id: 'preview',
                label: 'Preview',
                panel: (
                  <PreviewPane
                    definition={def}
                    viewId={viewId}
                    onViewChange={(id) => setParam('view', id)}
                    answers={answers}
                    onAnswerChange={setAnswer}
                    highlightId={highlightId}
                    onClear={() => setHighlightCleared(editor.lastEdited)}
                  />
                ),
              },
              {
                id: 'checks',
                label: 'Checks',
                note: errorsCount + warnCount === 0 ? 'None' : `${errorsCount} ${errorsCount === 1 ? 'error' : 'errors'}, ${warnCount} ${warnCount === 1 ? 'warning' : 'warnings'}`,
                panel: (
                  <ChecksPane
                    definition={def}
                    errors={merged.errors}
                    warnings={merged.warnings}
                    onGo={(s) => go(s)}
                    checking={serverLint.isPending}
                    serverProblem={serverLint.isError ? 'The server could not be asked. The checks shown are from your browser.' : null}
                    onCheckAgain={() => serverLint.mutate(undefined, { onSuccess: (l) => editor.setLintFromServer(l) })}
                  />
                ),
              },
              {
                id: 'changes',
                label: 'Changes',
                note: String(changes),
                panel: (
                  <ChangesPane
                    diff={diff}
                    loading={diffQ.isPending}
                    failed={diffQ.isError}
                    comparedTo={diffQ.data?.comparedTo}
                    published={published.data?.definition}
                    draft={def}
                    onGo={(s) => go(s)}
                    onUndo={(edit) => void editor.send(edit)}
                    onRetry={() => void diffQ.refetch()}
                  />
                ),
              },
            ]}
          />
        </div>

        {publishing ? (
          <PublishDialog
            typeLabel={type.label}
            nextVersion={nextVersion}
            revision={editor.revision}
            diff={diff}
            errors={merged.errors}
            warnings={merged.warnings}
            publish={(body) => publish.mutateAsync(body)}
            onPublished={onPublished}
            onCancel={() => setPublishing(false)}
            onReload={() => {
              setPublishing(false);
              void adminService.getDraft(typeId).then((r) => r.draft && editor.adopt(r.draft));
            }}
          />
        ) : null}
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
              setDone(`The draft of ${type.label} was discarded.`);
              go(null);
            }}
          />
        ) : null}
      </div>
    </TypingContext.Provider>
  );
}

export type { Question };
