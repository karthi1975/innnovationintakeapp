/** RemoveQuestionDialog: before a question is removed, what else depends on it. The button names the question. */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles } from '@fluentui/react-components';
import type { Condition, Definition, Question } from '@intake/shared/definitions/types';
import { collectRefs } from '@intake/shared/engine/condition/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog } from '../common/index.ts';

const useStyles = makeStyles({
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  list: { margin: 0, paddingLeft: density.pad.cardH, ...textStyle.body },
});

/** What else in the definition reads or lists this question, in words. */
export function dependentsOf(def: Definition, id: string): string[] {
  const out: string[] = [];
  const reads = (c: Condition | boolean | undefined): boolean => typeof c === 'object' && c !== null && collectRefs(c).some((r) => 'answer' in r && r.answer === id);
  for (const q of def.questions) {
    if (q.id === id) continue;
    if (reads(q.visibleWhen)) out.push(`The question “${q.label}” is shown only depending on this answer.`);
    if (reads(q.required)) out.push(`The question “${q.label}” is required depending on this answer.`);
    if (q.carryForward?.from === id) out.push(`The question “${q.label}” is filled from this answer.`);
  }
  for (const v of def.views) if (v.questionIds.includes(id)) out.push(`It is on the page “${v.title}”.`);
  const labelOf = (domain: string): string => def.domains.find((d) => d.id === domain)?.label ?? domain;
  for (const r of def.routing.rules) if (r.mode === 'computed' && reads(r.when)) out.push(`The routing rule for ${labelOf(r.domain)} reads this answer.`);
  for (const r of def.routing.rules) if (r.mode === 'manual' && r.factIds.includes(id)) out.push(`The routing rule for ${labelOf(r.domain)} shows this answer to the analyst.`);
  for (const rb of def.rubrics) for (const c of rb.criteria) if (c.evidenceQuestionIds.includes(id)) out.push(`The rubric criterion “${c.label}” uses it as evidence.`);
  for (const t of def.workflow.transitions)
    for (const r of t.requires) if ('condition' in r && reads(r.condition)) out.push(`The step “${t.label}” has a requirement that reads this answer.`);
  return out;
}

export interface RemoveQuestionDialogProps {
  question: Question;
  definition: Definition;
  onKeep: () => void;
  onRemove: () => void;
}

export function RemoveQuestionDialog({ question: q, definition, onKeep, onRemove }: RemoveQuestionDialogProps) {
  const styles = useStyles();
  const dependents = dependentsOf(definition, q.id);
  return (
    <AppDialog open modalType="alert" onOpenChange={(_, d) => !d.open && onKeep()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Remove “{q.label}”?</DialogTitle>
          <DialogContent>
            {dependents.length === 0 ? (
              <p>Nothing else depends on this question.</p>
            ) : (
              <>
                <p>This is used elsewhere. Removing it leaves these without it, and the checks will say what to fix:</p>
                <ul className={styles.list}>
                  {dependents.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </>
            )}
            <p className={styles.note}>Requests already started keep their version. Undo it from Changes until you publish.</p>
          </DialogContent>
          <DialogActions>
            <AppButton variant="secondary" onClick={onKeep}>
              Keep it
            </AppButton>
            <AppButton variant="danger" onClick={onRemove}>
              Remove “{q.label}”
            </AppButton>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
