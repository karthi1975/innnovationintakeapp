/**
 * IntakeForm (`/submissions/:id/edit`, and `/submissions/:id/review` opened at the check page): Form mode
 * (D-51). Round 1, one question per page, autosaved; opens where the person stopped (Ease); the last page is
 * "Check your answers" with a Change link per answer; Send is blocked with the reason until round 1 is complete.
 * It also carries the AI suggestions, when there are any, as cards under their questions (AI-1..AI-5).
 * HCI: Ease/Comfort, Memory and load (one chunk per page), Tolerance ("Send to the intake team"), Constraints,
 * Perceptibility (save status in words), Learned helplessness (every failure has a next step).
 */
import { makeStyles } from '@fluentui/react-components';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Definition } from '@intake/shared/definitions/types';
import { effectiveAnswers } from '@intake/shared/engine/answers/index';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AppFilesDisclosure, countedFiles } from '../../components/attachments/index.ts';
import {
  AnswerChecksContext,
  AppRoutingSuggestions,
  checkKey,
  checkPageRoutingFor,
  checksNow,
  CheckPageRoutingContext,
  reviewQuestionIds,
  summarizeRouting,
  type AnswerChecksState,
  type RoutingPreviewDefinition,
} from '../../components/routing/index.ts';
import { REVIEW_NARRATIVE_QUESTION_ID } from '../../components/routing/RoutingReviewContext.ts';
import { AppLink, AppMessageBar } from '../../components/common/index.ts';
import { HeldWhileReadOnly } from '../../components/fields/readOnly.tsx';
import { SponsorFactsContext, useSponsorFacts } from '../../components/renderer/AppFormRenderer.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { namesItsParts } from '../../components/submission/SubmissionForm.tsx';
import { SubmissionForm, answersOf, pageOfQuestion, resumePoint } from '../../components/submission/index.ts';
import { UnsentWords } from '../../components/submission/UnsentWords.tsx';
import { useAiChecks } from '../../hooks/queries/useAiChecks.ts';
import { useAiSuggestions, useDecideSuggestion } from '../../hooks/queries/useAiPrefill.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition, useTypes } from '../../hooks/queries/useTypes.ts';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from './pageState.tsx';
import type { SubmissionResponse, SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { KeptCheck } from '../../services/submissionService.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { density } from '../../theme/density.ts';

const ROUND1 = 'round1';

/**
 * The routing preview is shown only when the definition says the requester's answers route the request
 * (`workflow.routingConfirmation: 'none'`) and carries the domains and rules to run the shared engine with.
 * Behaviour follows the definition, never the type id.
 */
function routingPreviewOf(definition: PinnedDefinition): RoutingPreviewDefinition | undefined {
  const d = definition as PinnedDefinition & Partial<Pick<Definition, 'domains' | 'routing'>> & { workflow?: Partial<Definition['workflow']> };
  if (d.workflow?.routingConfirmation !== 'none' || d.domains === undefined || d.routing === undefined) return undefined;
  return { domains: d.domains, routing: d.routing, questions: d.questions, workflow: { routingConfirmation: 'none' } };
}

const useStyles = makeStyles({
  // Files sit under the form, in the form's own column.
  files: { maxWidth: density.width.form },
});

export function IntakeForm({ atCheck = false }: { atCheck?: boolean }) {
  const { id = '' } = useParams();
  // One page per request: when the address moves to another request, nothing typed here is carried over to it (W9).
  return <IntakeFormPage key={id} id={id} atCheck={atCheck} />;
}

/** The browser tab while the form does not name it itself: the first-round view's title ("Your idea" for Innovation). */
function TabTitle({ title }: { title: string }) {
  usePageTitle(title);
  return null;
}

function IntakeFormPage({ id, atCheck }: { id: string; atCheck: boolean }) {
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  // A form that names its parts is titled by the part it shows (`PartsLayout`).
  const title =
    definition.data && namesItsParts(definition.data, ROUND1) && submission.data && isSubmitterView(submission.data) && submission.data.editableViewIds.includes(ROUND1)
      ? undefined
      : (definition.data?.views.find((v) => v.id === ROUND1)?.title ?? 'Your idea');
  return (
    <>
      {title === undefined ? null : <TabTitle title={title} />}
      <IntakeFormBody submission={submission} definition={definition} atCheck={atCheck} />
    </>
  );
}

function IntakeFormBody({ submission, definition, atCheck }: { submission: ReturnType<typeof useSubmission>; definition: ReturnType<typeof useDefinition>; atCheck: boolean }) {
  // A failed re-read with the request already on screen is not "could not load": the form keeps what is typed (W1).
  if (submission.data === undefined)
    return submission.isError ? <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} /> : <Loading what="your request" />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  if (definition.data === undefined)
    return definition.isError ? <LoadFailed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} /> : <Loading what="the questions" />;
  return <IntakeFormLoaded submission={submission.data} definition={definition.data} atCheck={atCheck} />;
}

function IntakeFormLoaded({ submission, definition, atCheck }: { submission: SubmitterSubmissionResponse; definition: PinnedDefinition; atCheck: boolean }) {
  const styles = useStyles();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const id = submission.view.id;
  const suggestions = useAiSuggestions(id);
  const decide = useDecideSuggestion(id.length > 0 ? id : '');
  const stage = submission.view.stage.id;
  const editable = submission.editableViewIds.includes(ROUND1);
  const offersAi = useTypes().data?.find((t) => t.id === submission.view.typeId)?.aiDraft === true;
  const view = definition.views.find((v) => v.id === ROUND1);
  // The approved list is judged only while the request is a draft; a reply to an analyst never blocks on it.
  const sponsorFacts = useSponsorFacts(stage === 'draft');

  // Where the person starts when the address names no step: the question a link asked for, the check page
  // when it was opened as "review", or the first page that still needs an answer (chosen once, on arrival).
  const start = useMemo(() => {
    const answers = answersOf(submission.view.answers);
    const question = search.get('question');
    if (question) return pageOfQuestion(definition, ROUND1, answers, question);
    const resume = resumePoint(definition, ROUND1, answers);
    return atCheck ? resume.total : resume.page;
    // The start is chosen once, when the draft is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The step is in the address (`?step=3`, counted from 1; one past the last question is the check page), so
  // the Back button moves between steps and a reload stays where the person was.
  const stepParam = Number(search.get('step'));
  const stepInAddress = Number.isInteger(stepParam) && stepParam >= 1;
  const page = stepInAddress ? stepParam - 1 : start;
  useEffect(() => {
    if (!stepInAddress) setSearch({ step: String(start + 1) }, { replace: true });
  }, [stepInAddress, start, setSearch]);

  const preview = useMemo(() => (stage === 'draft' ? routingPreviewOf(definition) : undefined), [stage, definition]);
  const reviewIds = useMemo(() => (offersAi && stage === 'draft' ? reviewQuestionIds(definition) : new Set<string>()), [offersAi, stage, definition]);
  // The checks the person kept (C2). Kept is by question and phrase; a check that no longer applies is simply not matched.
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const keep = useCallback((c: Parameters<AnswerChecksState['keep']>[0]) => setKept((k) => new Set(k).add(checkKey(c))), []);
  const undo = useCallback(
    (c: Parameters<AnswerChecksState['undo']>[0]) =>
      setKept((k) => {
        const next = new Set(k);
        next.delete(checkKey(c));
        return next;
      }),
    [],
  );
  // The AI layer of the checks (C2): the word checks show at once; this only adds checks a read of the description finds. It never holds Send.
  const aiRead = useAiChecks(id, preview !== undefined);
  const ai = useMemo<AnswerChecksState['ai']>(
    () => (aiRead.enabled ? { items: aiRead.items, running: aiRead.running, failed: aiRead.failed, ensure: aiRead.ensure } : undefined),
    [aiRead.enabled, aiRead.items, aiRead.running, aiRead.failed, aiRead.ensure],
  );
  const checksState = useMemo<AnswerChecksState | null>(() => (preview ? { questions: preview, kept, keep, undo, ai } : null), [preview, kept, keep, undo, ai]);
  const checkRouting = useMemo(() => (preview ? checkPageRoutingFor(preview, { questions: preview, kept, ai }) : null), [preview, kept, ai]);
  /** The kept checks that still apply to these answers, in the shape the server takes with Send. */
  const keptChecksFor = useCallback(
    (answers: Parameters<typeof checksNow>[1]): KeptCheck[] =>
      preview
        ? checksNow(preview, answers, ai?.items)
            .filter((c) => kept.has(checkKey(c)))
            .map((c) => ({ questionId: c.questionId, phrase: c.phrase }))
        : [],
    [preview, kept, ai],
  );

  if (!editable) {
    return (
      <>
        <AppMessageBar intent="info" title="This request can no longer be edited here.">
          {submission.view.stage.id === 'draft' ? 'You are not allowed to change it.' : 'It has been sent. You can read it on its page.'}{' '}
          <AppLink to={`/submissions/${id}`}>Open this request</AppLink>
        </AppMessageBar>
        <UnsentWords id={id} />
      </>
    );
  }

  const drafting = stage === 'draft';
  // A type whose answers route at Send names its destination on the check page; until it can, the button must not promise "the intake team".
  const sendLabel = preview ? 'Send the request' : 'Send to the intake team';
  // Where the request went, for the confirmation page: the names of the routed IT domains (none: the intake coordinator).
  const routedNames = (res: { submission: SubmissionResponse }): string[] | undefined => {
    if (!preview || res.submission.audience !== 'submitter') return undefined;
    const sent = res.submission;
    const data = summarizeRouting(preview, effectiveAnswers(preview, answersOf(sent.view.answers)));
    return [...data.needed, ...data.toCheck, ...data.alsoNeeded].map((l) => l.label);
  };
  // Routing questions (`ai.whenNotStated`) take their AI suggestions in the "Review what we understood" block, one at a time,
  // and never through the one-screen "describe it" page, which would accept them all at once. The definition decides, not the type.
  const reviewing = reviewIds.size > 0;
  const aiEntry = offersAi && !reviewing && view?.layout.kind === 'paged' && view.layout.aiEntry === 'freeText';
  // The block sits on the description's page and from the first routing question on (and on the check page), not between.
  const firstReviewId = view?.questionIds.find((q) => reviewIds.has(q));
  const answersNow = answersOf(submission.view.answers);
  const showReview =
    reviewing &&
    (page === pageOfQuestion(definition, ROUND1, answersNow, REVIEW_NARRATIVE_QUESTION_ID) ||
      (firstReviewId !== undefined && page >= pageOfQuestion(definition, ROUND1, answersNow, firstReviewId)));

  const files = (
    <div className={styles.files}>
      <HeldWhileReadOnly label="Files of this request">
        <AppFilesDisclosure
          submissionId={id}
          requestName={submission.view.reference ?? (submission.view.title || 'your request')}
          title="Files"
          note="optional"
          initialCount={countedFiles(submission.view.attachments)}
        />
      </HeldWhileReadOnly>
    </div>
  );

  return (
    <>
      <SponsorFactsContext.Provider value={sponsorFacts}>
        <CheckPageRoutingContext.Provider value={checkRouting}>
          <AnswerChecksContext.Provider value={checksState}>
            <SubmissionForm
              submission={submission}
              definition={definition}
              viewId={ROUND1}
              heading={submission.view.title || 'Your new request'}
              titleQuestionId="basics.title"
              initialPage={page}
              page={page}
              onPageChange={(i) => setSearch({ step: String(i + 1) })}
              badge={drafting ? { text: 'Draft, not sent', variant: 'neutral' } : { text: 'Asked to look again', variant: 'warning' }}
              modeSwitch={drafting && aiEntry ? { label: 'Describe it and let AI draft the answers instead', to: `/submissions/${id}/describe` } : undefined}
              finish={
                drafting
                  ? {
                      kind: 'transition',
                      transitionId: 'submit',
                      label: sendLabel,
                      keptChecks: keptChecksFor,
                      onDone: (res) => {
                        const routedTo = routedNames(res);
                        void navigate(`/submissions/${res.submission.audience === 'submitter' ? res.submission.view.id : id}/sent`, routedTo ? { state: { routedTo } } : undefined);
                      },
                    }
                  : { kind: 'return', label: 'Done, back to the questions', onDone: () => void navigate(`/submissions/${id}/respond`) }
              }
              suggestions={suggestions.data ?? []}
              reviewQuestionIds={reviewing ? reviewIds : undefined}
              intro={showReview ? <AppRoutingSuggestions /> : undefined}
              onDecide={(input) => decide.mutateAsync(input)}
              after={files}
              preview={preview}
            />
          </AnswerChecksContext.Provider>
        </CheckPageRoutingContext.Provider>
      </SponsorFactsContext.Provider>
    </>
  );
}
