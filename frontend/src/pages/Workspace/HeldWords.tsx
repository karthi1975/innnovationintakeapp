/**
 * HeldWords: words left under a step that is not open (the choice changed under them) are never lost unseen: each stands in the foot as one
 * quiet line, at once, with "Open it" (the step opens with its words; refused as any other step is while an open step has words; shown to
 * copy where the step cannot open any more) and "Delete it". Not announced: the refusal beside Send says what holds it back.
 */
import { makeStyles } from '@fluentui/react-components';
import { useRef, useSyncExternalStore } from 'react';
import type { WorkspaceView } from '@intake/shared/api/workspace';
import { AppButton } from '../../components/common/index.ts';
import { useStepWords } from '../../components/reviewer/index.ts';
import { density, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { heldLine, type HeldContext } from './heldWords.ts';
import type { DeskStep } from './useDeskStep.ts';
import type { useCoordinatorDesk } from './useCoordinatorDesk.ts';

const useStyles = makeStyles({
  list: { listStyleType: 'none', margin: 0, paddingLeft: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  line: { ...textStyle.body, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, color: text.muted },
});

const footButton = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="group"][aria-label="Next step"] button');
const focusFoot = (): void => footButton()?.focus();
const NO_WORDS: readonly string[] = [];
const none = (): readonly string[] => NO_WORDS;

/** The keys with words that are not in an open step (empty without a store). */
export function useHeldKeys(): readonly string[] {
  const words = useStepWords();
  return useSyncExternalStore(words?.subscribe ?? ((): (() => void) => () => undefined), words?.held ?? none, none);
}

export function HeldWords({ d, view, step }: { d: ReturnType<typeof useCoordinatorDesk>; view: WorkspaceView; step: DeskStep }) {
  const styles = useStyles();
  const words = useStepWords();
  const keys = useHeldKeys();
  const box = useRef<HTMLUListElement>(null);
  if (words === null || keys.length === 0) return null;
  const routing = view.routing;
  const footSteps: Record<string, string> = {};
  [...step.quiet, ...(step.action ? [step.action] : [])].forEach((a) => (footSteps[a.transitionId] = a.label));
  const ctx: HeldContext = {
    rows: routing.rows,
    canAdd: routing.canAdd ?? routing.canChange,
    canChange: routing.canChange,
    checkDomains: view.keptChecks?.[0]?.domains ?? [],
    flags: view.misrouteFlags.filter((f) => f.status === 'open'),
    footSteps,
    undo: view.undo.available,
    requester: d.record.submitter.name,
  };
  const lines = keys.map((k) => heldLine(k, ctx));
  const openIt = (key: string): void => {
    const line = lines.find((l) => l.key === key);
    if (line === undefined) return;
    if (line.step === null) {
      if (words.openTyped()) d.refuse();
      else {
        words.showToCopy(key);
        requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-label="Your words"]')?.focus());
      }
      return;
    }
    // The line is about to go: Cancel later must find a button that stays, so the cursor rests on the foot's first button, then goes to the box.
    if (!words.openTyped()) focusFoot();
    if (line.step.kind === 'routing') d.setRoutingStep(line.step.step);
    else if (line.step.kind === 'foot') d.setFootKey(line.step.key);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-step-key="${CSS.escape(key)}"]`)?.focus());
  };
  const deleteIt = (key: string): void => {
    // Focus moves first, to the next line or the foot's first button, so it is never lost with the line.
    const next = [...(box.current?.querySelectorAll<HTMLElement>('[data-held-open]') ?? [])].find((b) => b.dataset.heldOpen !== key);
    (next ?? footButton())?.focus();
    words.delete(key);
  };
  return (
    <ul ref={box} className={styles.list} aria-label="Words not sent">
      {lines.map((l) => (
        <li key={l.key} className={styles.line}>
          <span id={`held-${l.key}`}>{l.sentence}</span>
          <AppButton variant="ghost" data-held-open={l.key} aria-describedby={`held-${l.key}`} onClick={() => openIt(l.key)}>
            Open it
          </AppButton>
          <AppButton variant="ghost" aria-describedby={`held-${l.key}`} onClick={() => deleteIt(l.key)}>
            Delete it
          </AppButton>
        </li>
      ))}
    </ul>
  );
}
