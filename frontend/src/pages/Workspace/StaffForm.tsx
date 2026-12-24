/**
 * StaffForm: the work pane's form for the intake coordinator (ARCH-all-screens, "Functions the mock-up does not show": forms the
 * coordinator fills in, carried answers, "Mark answered"). It is drawn only where the stage has a form; the IT request has none in
 * triage, so there the pane holds what to settle and the routing and nothing of this.
 *
 *   <StaffForm definition={definition} answers={record.answers} editable={editable} viewId={viewId} onView={switchView} auto={auto}
 *     carried={carried} carriedBusy={busy} onConfirmCarried={confirm} facts={routing.facts} phiWarning={phi}
 *     isPrivate={isPrivate} visiblePending={visiblePending} markBusy={busy} onMark={mark} onTyped={typed} />
 *
 * Above the form: the forms of the stage (more than one: a switch), the carried-forward proposals, the save problems. An answer is private
 * until it is marked answered (D-25, D-41); each answer says so, and "Mark all answered" publishes the ones typed. Where nobody can edit in
 * this stage, the answers of the other views are read, folded, and a view nobody answered is named once in one line (D-77). The request
 * itself is the left pane, not drawn here.
 * It owns no data: the page holds autosave and every write.
 */
import { makeStyles } from '@fluentui/react-components';
import type { CarriedItem } from '@intake/shared/api/workspace';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useMemo } from 'react';
import { AppButton, AppDisclosure } from '../../components/common/index.ts';
import { AppFormRenderer } from '../../components/renderer/AppFormRenderer.tsx';
import type { FormDefinition } from '../../components/renderer/types.ts';
import { AppAnswerList, AppCarriedForward } from '../../components/reviewer/index.ts';
import { SaveProblems } from '../../components/submission/SaveProblems.tsx';
import type { useAutosave } from '../../hooks/useAutosave.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

type Auto = Pick<ReturnType<typeof useAutosave>, 'status' | 'problem' | 'answers' | 'fieldErrors' | 'conflicts' | 'resolveConflict' | 'change' | 'flush'>;

export interface StaffFormProps {
  definition: Definition;
  /** The answers stored on the request, for the read-only views. */
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  /** The views this person can edit in this stage, without the decision view. */
  editable: readonly string[];
  viewId: string | undefined;
  /** Switching form: the page settles the save first. */
  onView: (id: string) => void;
  auto: Auto;
  carried: readonly CarriedItem[];
  carriedBusy: boolean;
  onConfirmCarried: (items: readonly CarriedItem[]) => void;
  facts: Readonly<Record<string, number>>;
  phiWarning: boolean;
  isPrivate: (questionId: string) => boolean;
  /** Answers of the open form that are typed and not yet visible to the submitter. */
  visiblePending: readonly string[];
  markBusy: boolean;
  onMark: (ids: readonly string[]) => void;
  onTyped: (questionId: string) => void;
}

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  muted: { color: brand.slateGray },
  tabs: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, margin: 0, padding: 0, listStyleType: 'none' },
  note: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.section, rowGap: density.gap.tight },
  heading: { ...textStyle.heading, margin: 0 },
  footer: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, ...textStyle.small, color: brand.slateGray },
});

export function StaffForm({
  definition,
  answers,
  editable,
  viewId,
  onView,
  auto,
  carried,
  carriedBusy,
  onConfirmCarried,
  facts,
  phiWarning,
  isPrivate,
  visiblePending,
  markBusy,
  onMark,
  onTyped,
}: StaffFormProps) {
  const styles = useStyles();
  const formDefinition = useMemo<FormDefinition>(
    () => ({ sections: definition.sections, questions: definition.questions, views: definition.views.map((v) => ({ ...v, contextViewIds: [] })) }),
    [definition],
  );
  const byId = useMemo(() => new Map(definition.questions.map((q) => [q.id, q] as const)), [definition.questions]);
  const activeView = definition.views.find((v) => v.id === viewId);
  const submitterViewId = definition.workflow.stages.find((s) => s.kind === 'draft')?.editable[0]?.viewId;

  const questionFooter = (q: Question) => {
    if (!(activeView?.questionIds.includes(q.id) ?? false) || !isAnswered(auto.answers[q.id])) return null;
    return isPrivate(q.id) ? (
      <div className={styles.footer}>
        <span>Not yet visible to the submitter</span>
        <AppButton variant="ghost" aria-label={`Mark answered: ${q.label}`} onClick={() => onMark([q.id])}>
          Mark answered
        </AppButton>
      </div>
    ) : (
      <div className={styles.footer}>
        <span>Visible to the submitter</span>
      </div>
    );
  };

  if (!(viewId && activeView)) {
    // A view whose questions are all door questions is never filled in here (door answers live in the doors store).
    const allDoor = (v: { questionIds: readonly string[] }): boolean => v.questionIds.length > 0 && v.questionIds.every((q) => byId.get(q)?.scope === 'door');
    const views = definition.views.filter((v) => v.id !== submitterViewId && !editable.includes(v.id) && !allDoor(v));
    const questionsOf = (v: { questionIds: readonly string[] }): Question[] => v.questionIds.map((q) => byId.get(q)).filter((q): q is Question => q !== undefined);
    const hasAnswers = (v: { questionIds: readonly string[] }): boolean => questionsOf(v).some((q) => isAnswered(answers[q.id]));
    const filled = views.filter(hasAnswers);
    const empty = views.filter((v) => !hasAnswers(v));
    // Nothing is said when nothing is in it: an empty card, or "No answers can be changed", tells the coordinator nothing here.
    if (filled.length === 0) return null;
    return (
      <section className={styles.root} aria-label="Answers so far">
        <h2 className={styles.heading}>Answers so far</h2>
        <span className={styles.muted}>No answers can be changed while the request is in this stage.</span>
        {filled.map((v) => (
          <AppDisclosure key={v.id} title={v.title}>
            <AppAnswerList questions={questionsOf(v)} answers={answers} />
          </AppDisclosure>
        ))}
        {empty.length > 0 ? <span className={styles.muted}>{`Nothing yet in: ${empty.map((v) => v.title).join(', ')}.`}</span> : null}
      </section>
    );
  }

  return (
    <div className={styles.root}>
      <span className={styles.muted}>Your answers are saved as you go and stay private to the team until you mark them answered. The submitter sees only the answers you mark.</span>
      {editable.length > 1 ? (
        <nav aria-label="Forms for this stage">
          <ul className={styles.tabs}>
            {editable.map((v) => (
              <li key={v}>
                <AppButton variant="secondary" aria-current={v === viewId ? 'true' : undefined} onClick={() => onView(v)}>
                  {definition.views.find((x) => x.id === v)?.title ?? v}
                </AppButton>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <AppCarriedForward items={carried} questions={definition.questions} busy={carriedBusy} onConfirm={onConfirmCarried} />
      <SaveProblems auto={auto} />
      {visiblePending.length > 0 ? (
        <div className={styles.note}>
          <span>{`${visiblePending.length === 1 ? '1 answer is' : `${visiblePending.length} answers are`} not yet visible to the submitter.`}</span>
          <AppButton variant="secondary" disabledFocusable={markBusy} onClick={() => onMark(visiblePending)}>
            Mark all answered
          </AppButton>
        </div>
      ) : null}
      <AppFormRenderer
        key={viewId}
        definition={formDefinition}
        viewId={viewId}
        answers={auto.answers}
        fieldErrors={auto.fieldErrors}
        facts={facts}
        phiWarning={phiWarning}
        conflicts={auto.conflicts}
        onResolveConflict={auto.resolveConflict}
        onChange={(qid, value) => {
          onTyped(qid);
          auto.change(qid, value);
        }}
        onBlur={() => void auto.flush()}
        questionFooter={questionFooter}
      />
    </div>
  );
}
