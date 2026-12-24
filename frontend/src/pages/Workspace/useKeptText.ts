/** Words typed in a step that failed, kept across "Reload" (which starts the page again) and given back to the step that opens next (QA F5). */
import { useEffect, useMemo, useState } from 'react';
import type { StepTextKeeper } from '../../components/reviewer/index.ts';
import type { OpenStep } from './useCoordinatorDesk.ts';

/** Held by the page above the desk, which outlives a reload. A plain object with methods: the desk never touches its fields. */
export class KeptText {
  private text: string | null = null;
  private step: OpenStep = { kind: 'none' };
  private key = '';
  private restoringNow = false;
  private claimedNow = false;
  fail(text: string, step: OpenStep, key: string): void {
    this.text = text;
    this.step = step;
    this.key = key;
    this.restoringNow = false;
    this.claimedNow = false;
  }
  clear(): void {
    this.text = null;
    this.restoringNow = false;
  }
  /** Reload is about to start the page again: the next step to open may take the text. */
  restore(): void {
    if (this.text !== null) this.restoringNow = true;
  }
  get restoring(): boolean {
    return this.restoringNow && this.text !== null;
  }
  /** The step to open again after a reload, or none. */
  get reopen(): OpenStep | undefined {
    return this.restoring ? this.step : undefined;
  }
  /** Only the step with the same key takes the words, once. */
  take(key: string): string | undefined {
    if (!this.restoring || this.claimedNow || key !== this.key) return undefined;
    this.claimedNow = true;
    return this.text ?? undefined;
  }
  /** Words that nothing took back. */
  get unclaimed(): string | null {
    return this.restoring && !this.claimedNow ? this.text : null;
  }
}

export function useKeptText(kept: KeptText | undefined, currentStep: OpenStep) {
  const [orphan, setOrphan] = useState<string | null>(null);
  const keeper = useMemo<StepTextKeeper>(() => ({ fail: (text, key) => kept?.fail(text, currentStep, key), take: (key) => kept?.take(key) }), [kept, currentStep]);
  // When the step does not come back after the reload, the words are shown so that they can be copied.
  useEffect(() => {
    if (!kept?.restoring) return undefined;
    const t = window.setTimeout(() => {
      setOrphan(kept.unclaimed);
      kept.clear();
    }, 400);
    return () => window.clearTimeout(t);
  }, [kept]);
  return { keeper, orphan, clearOrphan: () => setOrphan(null) };
}
