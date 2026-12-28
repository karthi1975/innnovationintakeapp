/**
 * WorkPane: the right pane of the coordinator's desk, top to bottom (ARCH-all-screens screen 2):
 *   what was just done and what went wrong; the one thing to settle first (an answer that disagrees with the requester's own words, or a
 *   domain that says it is not for them); the stage's form where it has one; the IT domains with their reasons and states, and "Not needed.
 *   Add one:"; then the folds (what the IT domains need, summary, follow-ups).
 * A type that asks for its routing to be confirmed keeps the routing panel of before for the rows; every other type has the rows and
 * the add line of this wave. The page holds the one open step (`useCoordinatorDesk`); this part only draws it.
 */
import { makeStyles } from '@fluentui/react-components';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { RoutingDecisionView, WorkspaceView } from '@intake/shared/api/workspace';
import type { Definition } from '@intake/shared/definitions/types';
import { decidingAnswers, type RoutingDecision } from '@intake/shared/engine/routing/index';
import { intakeRoleInText } from '@intake/shared/policy/roleLabel';
import { useMemo } from 'react';
import { AppMessageBar } from '../../components/common/index.ts';
import { useEvidence, useRequestText } from '../../components/evidence/index.ts';
import type { DomainReasonRef } from '../../components/domainFacts/index.ts';
import { changeEffect } from './routingPreview.ts';
import type { RoutingChange } from '../../components/routing/index.ts';
import { AppAddDomains, AppDomainRoutes, AppRoutingPanel, AppSettleFirst } from '../../components/routing/index.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle } from '../../theme/density.ts';
import { withoutOldDecision } from './decisionApplies.ts';
import { PaneHead } from './PaneHead.tsx';
import { StaffForm } from './StaffForm.tsx';
import { WorkFolds } from './WorkFolds.tsx';
import type { useCoordinatorDesk } from './useCoordinatorDesk.ts';

type Desk = ReturnType<typeof useCoordinatorDesk>;

export interface WorkPaneProps {
  d: Desk;
  submission: StaffSubmissionResponse;
  view: WorkspaceView;
  definition: Definition;
  requestName: string;
  /** A step was just taken and the page was drawn again: its words, for the done note. */
  stepDone: string | null;
  phiWarning: boolean;
}

const useStyles = makeStyles({
  pane: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  heading: { ...textStyle.heading, margin: 0 },
  muted: { color: brand.slateGray, margin: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
});

export function WorkPane({ d, submission, view, definition, requestName, stepDone, phiWarning }: WorkPaneProps) {
  const styles = useStyles();
  const evidence = useEvidence();
  const requestText = useRequestText();
  const twoPanes = useMediaQuery(mediaQuery.desk);
  const record = submission.submission;
  const routing = view.routing;
  const requester = record.submitter.name;
  const reviewing = definition.workflow.routingAddStages?.includes(view.stage.id) === true;
  const confirms = routing.confirmationNeeded !== false;
  const openFlags = view.misrouteFlags.filter((f) => f.status === 'open');
  // A pressable reason says the short name of the question ("Existing IT service: No"), as the request pane does (ADR-S4).
  const deciders = useMemo(() => {
    const short = new Map(definition.questions.map((q) => [q.id, q.shortLabel] as const));
    // The stored decisions are given too: a domain a person or the AI added counts among the others a count rule reads (Project Management).
    const plain = (v: RoutingDecisionView): RoutingDecision => ({ routed: v.routed, reason: v.reason, ...(v.source ? { source: v.source } : {}) });
    const overrides = Object.fromEntries(routing.rows.flatMap((r) => (r.override ? [[r.domain, plain(r.override)] as const] : [])));
    const manualDecisions = Object.fromEntries(routing.rows.flatMap((r) => (r.manualDecision ? [[r.domain, plain(r.manualDecision)] as const] : [])));
    return decidingAnswers(definition, record.answers, { overrides, manualDecisions }).map((d) => ({
      ...d,
      answers: d.answers.map((a) => ({ ...a, label: short.get(a.questionId) ?? a.label })),
    }));
  }, [definition, record.answers, routing.rows]);

  // A press on a reason: in two panes the words are marked in the request on the left; in one column they are said under the line.
  const answerOf = (questionId: string) => requestText?.answers.find((a) => a.questionId === questionId);
  const press = twoPanes
    ? {
        onReason: (ref: DomainReasonRef) => {
          const a = ref.kind === 'answer' ? answerOf(ref.questionId) : undefined;
          evidence?.show({
            claimId: `reason:${ref.kind === 'answer' ? ref.questionId : ref.quote}`,
            quote: ref.kind === 'answer' ? (a?.text ?? '') : ref.quote,
            ...(ref.kind === 'answer' ? { questionId: ref.questionId, whole: true } : {}),
            ...(a ? { label: a.label } : {}),
          });
        },
      }
    : { wordsUnder: (ref: DomainReasonRef): string | undefined => (ref.kind === 'answer' ? answerOf(ref.questionId)?.text : ref.quote) };

  // The stage the coordinator's "Request more information" leads to: there the pane says what was asked.
  const askTarget = definition.workflow.transitions.find((t) => t.id === 'requestInfo')?.to;
  const askedHere = typeof askTarget === 'string' && askTarget === view.stage.id;
  const noteText = d.done?.text ?? stepDone;
  // A closed request has nothing left to settle.
  const closed = definition.workflow.stages.find((s) => s.id === view.stage.id)?.kind === 'terminal';
  // The decision (and its answers) is shown only while the request is in the stage it led to: after a reopen it no longer applies.
  const shownAnswers = useMemo(() => withoutOldDecision(definition, view.stage.id, record.answers), [definition, view.stage.id, record.answers]);
  const rows = routing.rows;
  // Who else joins or goes by the rule with a change, named in each step's sentence before it is sent (the shared engine, run on this page's answers).
  const whatIf = (change: RoutingChange) => changeEffect(definition, record.answers, rows, change);
  // "Who should review it?" is drawn by the add line itself when nobody is routed; a second heading would only say it again.
  const heading = rows.some((r) => r.routed === true || r.routed === null) ? 'IT domains' : null;

  return (
    <div className={styles.pane}>
      <PaneHead noteText={noteText} noteKey={d.done?.seq ?? 'step'} questions={definition.questions} answers={shownAnswers} askedHere={askedHere} id={record.id} />

      <AppSettleFirst
        {...press}
        checks={closed ? [] : (view.keptChecks ?? [])}
        flags={closed ? [] : openFlags}
        addable={routing.canAdd ?? routing.canChange}
        reviewing={reviewing}
        requesterName={requester}
        otherStepOpen={d.footKey !== 'none'}
        whatIf={whatIf}
        step={d.routingStep}
        onStep={d.setRoutingStep}
        onAdd={async (domains, reason) => d.add(domains, reason)}
        onDismiss={d.dismissCheck}
        onResolveFlag={d.resolveFlag}
        onDone={(text) => d.setDone(d.addedWords(text))}
        describeError={d.describeError}
      />

      <StaffForm
        definition={definition}
        answers={shownAnswers}
        editable={d.editable}
        viewId={d.viewId}
        onView={d.switchView}
        auto={d.auto}
        carried={d.carried}
        carriedBusy={d.actions.confirmCarried.isPending}
        onConfirmCarried={(items) => void d.confirmCarried(items)}
        facts={routing.facts}
        phiWarning={phiWarning}
        isPrivate={d.isPrivate}
        visiblePending={d.visiblePending}
        markBusy={d.actions.commitAnswers.isPending}
        onMark={(ids) => void d.markAnswered(ids)}
        onTyped={(qid) => d.setTyped((t) => new Set(t).add(qid))}
      />

      {rows.length > 0 ? (
        confirms ? (
          <AppRoutingPanel
            routing={routing}
            aiCheck={view.aiRoutingCheck}
            requestName={requestName}
            decider={intakeRoleInText(definition)}
            flaggedDomains={new Set(openFlags.map((f) => f.domain))}
            describeError={d.describeError}
            onDecide={d.decide}
            onAdd={d.add}
            onClear={d.clear}
            onConfirm={d.confirmRouting}
          />
        ) : (
          <section className={styles.group} aria-label={heading ?? 'Who should review it?'}>
            {heading ? <h2 className={styles.heading}>{heading}</h2> : null}
            {view.aiRoutingCheck?.line ? <p className={styles.muted}>{view.aiRoutingCheck.line}</p> : null}
            <AppDomainRoutes
              {...press}
              rows={rows}
              whatIf={whatIf}
              deciders={deciders}
              states={view.domains}
              sent={(view.domains?.length ?? 0) > 0}
              reviewing={reviewing}
              requesterName={requester}
              canChange={routing.canChange}
              blockedReason={['triage', 'assessment'].includes(view.stage.id) ? routing.changeBlockedReason : undefined}
              flagged={new Set(openFlags.map((f) => f.domain))}
              step={d.routingStep}
              onStep={d.setRoutingStep}
              onDecide={d.decide}
              onClear={d.clear}
              onDone={(text) => d.setDone(text)}
              describeError={d.describeError}
            />
            <AppAddDomains
              whatIf={whatIf}
              rows={rows}
              canAdd={routing.canAdd ?? routing.canChange}
              canChange={routing.canChange}
              reviewing={reviewing}
              requesterName={requester}
              step={d.routingStep}
              onStep={d.setRoutingStep}
              onAdd={d.add}
              onClear={d.clear}
              onDone={(text) => d.setDone(d.addedWords(text))}
              describeError={d.describeError}
            />
          </section>
        )
      ) : null}

      <WorkFolds
        submission={submission}
        view={view}
        definition={definition}
        requestName={requestName}
        onSendFollowUps={async (followUpIds, reason) => {
          const expectedVersion = await d.settled();
          const res = await d.actions.step.mutateAsync({ transitionId: 'requestInfo', expectedVersion, reason, followUpIds });
          d.auto.setVersion(res.submission.version);
          d.onStep('Request more information');
        }}
      />
      <div role="status" aria-live="polite">
        {d.notPublished ? (
          <AppMessageBar intent="warning" title="Not published">
            {d.notPublished}
          </AppMessageBar>
        ) : null}
      </div>
    </div>
  );
}
