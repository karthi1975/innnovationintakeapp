/**
 * IntakeForm (`/submissions/:id/edit`, and `/submissions/:id/review` opened at the check page): Form mode
 * (D-51). Round 1, one question per page, autosaved; opens where the person stopped (Ease); the last page is
 * "Check your answers" with a Change link per answer; Send is blocked with the reason until round 1 is complete.
 * It also carries the AI suggestions, when there are any, as cards under their questions (AI-1..AI-5).
 * HCI: Ease/Comfort, Memory and load (one chunk per page), Tolerance ("Send to the intake team"), Constraints,
 * Perceptibility (save status in words), Learned helplessness (every failure has a next step).
 */
import { makeStyles } from '@fluentui/react-components';
import { useEffect, useMemo } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { AppFilesDisclosure } from '../../components/attachments/index.ts';
import { AppLink, AppMessageBar } from '../../components/common/index.ts';
import { HelpSummaryContext } from '../../components/fields/AppFieldFrame.tsx';
import { SponsorFactsContext, useSponsorFacts } from '../../components/renderer/AppFormRenderer.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { SubmissionForm, answersOf, pageOfQuestion, resumePoint } from '../../components/submission/index.ts';
import { useAiSuggestions, useDecideSuggestion } from '../../hooks/queries/useAiPrefill.ts';
import { useSubmission } from '../../hooks/queries/useSubmissions.ts';
import { useDefinition } from '../../hooks/queries/useTypes.ts';
import { NARRATIVE_QUESTION_ID } from './DescribeIdea.tsx';
import { isSubmitterView, Loading, LoadFailed, NotSubmitterView } from './pageState.tsx';
import type { SubmitterSubmissionResponse } from '@intake/shared/api/submissions';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { density } from '../../theme/density.ts';

const ROUND1 = 'round1';
/** The idea box's help is an example description of an idea, not a reason for asking. */
const HELP_SUMMARIES = { [NARRATIVE_QUESTION_ID]: 'See an example' } as const;

const useStyles = makeStyles({
  // Files sit under the form, in the form's own column.
  files: { maxWidth: density.width.form },
});

export function IntakeForm({ atCheck = false }: { atCheck?: boolean }) {
  const { id = '' } = useParams();
  const submission = useSubmission(id);
  const type = submission.data && isSubmitterView(submission.data) ? submission.data.view.typeId : undefined;
  const definition = useDefinition(type, submission.data && isSubmitterView(submission.data) ? submission.data.definitionVersion : undefined);
  usePageTitle('Your idea');
  if (submission.isPending) return <Loading what="your request" />;
  if (submission.isError) return <LoadFailed what="your request" error={submission.error} onRetry={() => void submission.refetch()} />;
  if (!isSubmitterView(submission.data)) return <NotSubmitterView />;
  if (definition.isPending) return <Loading what="the questions" />;
  if (definition.isError) return <LoadFailed what="the questions" error={definition.error} onRetry={() => void definition.refetch()} />;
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

  if (!editable) {
    return (
      <AppMessageBar intent="info" title="This request can no longer be edited here.">
        {submission.view.stage.id === 'draft' ? 'You are not allowed to change it.' : 'It has been sent. You can read it on its page.'}{' '}
        <AppLink to={`/submissions/${id}`}>Open this request</AppLink>
      </AppMessageBar>
    );
  }

  const drafting = stage === 'draft';
  const aiEntry = view?.layout.kind === 'paged' && view.layout.aiEntry === 'freeText';

  return (
    <HelpSummaryContext.Provider value={HELP_SUMMARIES}>
      <SponsorFactsContext.Provider value={sponsorFacts}>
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
            ? { kind: 'transition', transitionId: 'submit', label: 'Send to the intake team', onDone: (res) => void navigate(`/submissions/${res.submission.audience === 'submitter' ? res.submission.view.id : id}/sent`) }
            : { kind: 'return', label: 'Done, back to the questions', onDone: () => void navigate(`/submissions/${id}/respond`) }
        }
        suggestions={suggestions.data ?? []}
        onDecide={(input) => decide.mutateAsync(input)}
      />
      </SponsorFactsContext.Provider>
      <div className={styles.files}>
        <AppFilesDisclosure
          submissionId={id}
          requestName={submission.view.reference ?? (submission.view.title || 'your request')}
          title="Files"
          note="optional"
          initialCount={submission.view.attachments.length}
        />
      </div>
    </HelpSummaryContext.Provider>
  );
}
