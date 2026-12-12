/**
 * useAutosave: per-question autosave for one view of one request (HCI Ease, Perceptibility, Tolerance;
 * DESIGN-intake-ux 6.16, D-38).
 *
 *  - Answers live in memory only. Nothing is written to localStorage, sessionStorage or IndexedDB.
 *  - A change is saved after a short pause, or at once on `flush()` (blur, Continue, Save and finish
 *    later). Saves are serialised: one request in flight, carrying `expectedVersion`.
 *  - A failed save keeps the answer, retries with a growing delay (`Not saved. Trying again… (n of N)`),
 *    then stops at `failed` until `retry()`.
 *  - A 409 whose `currentAnswers` differs from what this page last knew is a real conflict: the person
 *    chooses "theirs" or "mine" per question. A stale version with no real difference is adopted silently.
 *  - Values the form would reject are held back (the form already shows that error inline) and kept.
 */
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import { isCannotAnswer, isFollowUpId, sameValue, validateAnswer } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { FormConflict } from '../components/renderer/types.ts';
import type { SaveStatus } from '../components/layout/AppSaveStatus.tsx';
import { toApiFailure } from '../services/submissionService.ts';
import { useSaveAnswers } from './queries/useSubmissions.ts';

export type AutosaveStatus = { kind: 'idle' } | SaveStatus;

export interface AutosaveOptions {
  submissionId: string;
  viewId: string;
  /** The questions the answers are checked against (a follow-up question may be added to it). */
  definition: Pick<Definition, 'questions'>;
  initialAnswers: AnswerMap;
  initialVersion: number;
  /** Quiet time before a typed change is sent. */
  debounceMs?: number;
  /** One entry per automatic retry; its length is the "of N" in the status. */
  retryDelaysMs?: readonly number[];
}

export const DEFAULT_DEBOUNCE_MS = 1000;
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000];

/** The waits autosave uses. A test provides short ones; the app uses the defaults. */
export const AutosaveTimingContext = createContext<{ debounceMs: number; retryDelaysMs: readonly number[] }>({
  debounceMs: DEFAULT_DEBOUNCE_MS,
  retryDelaysMs: DEFAULT_RETRY_DELAYS_MS,
});

const clock = (): string => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

type Outcome = 'saved' | 'nothing' | 'retry' | 'conflict' | 'adopted' | 'fatal';

export function useAutosave(opts: AutosaveOptions) {
  const timing = useContext(AutosaveTimingContext);
  const { submissionId, viewId, definition, initialAnswers, initialVersion, debounceMs = timing.debounceMs, retryDelaysMs = timing.retryDelaysMs } = opts;
  const mutation = useSaveAnswers(submissionId);
  const save = mutation.mutateAsync;

  const [answers, setAnswers] = useState<Record<QuestionId, AnswerValue | undefined>>(() => ({ ...initialAnswers }));
  const [status, setStatus] = useState<AutosaveStatus>({ kind: 'idle' });
  const [unsaved, setUnsaved] = useState(0);
  const [conflicts, setConflicts] = useState<Record<QuestionId, FormConflict>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<QuestionId, string>>({});
  const [problem, setProblem] = useState<string | null>(null);

  const dirty = useRef(new Map<QuestionId, AnswerValue | null>());
  const known = useRef<Record<QuestionId, AnswerValue | undefined>>({ ...initialAnswers });
  const version = useRef(initialVersion);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);
  const conflictsRef = useRef<Record<QuestionId, FormConflict>>({});
  const alive = useRef(true);
  const questions = useMemo(() => new Map(definition.questions.map((q) => [q.id, q] as const)), [definition.questions]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
    };
  }, []);

  /** The changes the form would accept; the rest stay in memory with their inline error. */
  const sendable = useCallback((): Record<QuestionId, AnswerValue | null> => {
    const out: Record<QuestionId, AnswerValue | null> = {};
    for (const [id, value] of dirty.current) {
      const q = questions.get(id);
      // "I can't answer this" is a valid answer to a follow-up, whatever its type.
      if (value === null || (isFollowUpId(id) && isCannotAnswer(value)) || (q && validateAnswer(q, value).ok)) out[id] = value;
    }
    return out;
  }, [questions]);

  const refreshCount = (): void => setUnsaved(dirty.current.size);

  const once = useCallback(async (): Promise<Outcome> => {
    const batch = sendable();
    if (Object.keys(batch).length === 0) return 'nothing';
    try {
      const res = await save({ viewId, answers: batch, expectedVersion: version.current });
      version.current = res.version;
      for (const [id, value] of Object.entries(batch)) {
        known.current[id] = value === null ? undefined : value;
        const now = dirty.current.get(id);
        if (now !== undefined && sameValue(now === null ? undefined : now, value === null ? undefined : value)) dirty.current.delete(id);
      }
      if (alive.current) {
        refreshCount();
        setFieldErrors({});
        setProblem(null);
      }
      return 'saved';
    } catch (error) {
      const f = toApiFailure(error);
      if (f.code === 'CONFLICT' && f.error?.currentVersion !== undefined) {
        version.current = f.error.currentVersion;
        const real: Record<QuestionId, FormConflict> = {};
        for (const [id, theirsRaw] of Object.entries(f.error.currentAnswers ?? {})) {
          const theirs = (theirsRaw ?? undefined) as AnswerValue | undefined;
          const mine = dirty.current.get(id);
          if (mine === undefined) continue;
          // Their value only matters if it is not what this page already knew.
          if (sameValue(theirs, known.current[id])) continue;
          if (sameValue(theirs, mine === null ? undefined : mine)) {
            known.current[id] = theirs;
            dirty.current.delete(id);
            continue;
          }
          real[id] = { theirs, mine: mine === null ? undefined : mine };
        }
        refreshCount();
        if (Object.keys(real).length > 0) {
          conflictsRef.current = real;
          if (alive.current) setConflicts(real);
          return 'conflict';
        }
        return 'adopted';
      }
      if (f.retryable) return 'retry';
      if (f.code === 'VALIDATION' && f.error?.fieldErrors) {
        const next: Record<QuestionId, string> = {};
        for (const [id, msgs] of Object.entries(f.error.fieldErrors)) next[id] = msgs[0] ?? 'This answer needs fixing.';
        if (alive.current) setFieldErrors(next);
      }
      if (alive.current) setProblem(f.message);
      return 'fatal';
    }
  }, [save, sendable, viewId]);

  const drain = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    const p = (async (): Promise<boolean> => {
      let failures = 0;
      for (;;) {
        if (!alive.current) return false;
        if (Object.keys(conflictsRef.current).length > 0) return false;
        if (Object.keys(sendable()).length === 0) {
          if (alive.current) setStatus((s) => (s.kind === 'idle' ? s : { kind: 'saved', at: s.kind === 'saved' ? s.at : clock() }));
          return true;
        }
        if (alive.current) setStatus({ kind: 'saving' });
        const r = await once();
        if (r === 'saved' || r === 'adopted') {
          failures = 0;
          if (r === 'saved' && alive.current) setStatus({ kind: 'saved', at: clock() });
          continue;
        }
        if (r === 'nothing') return true;
        if (r === 'conflict') {
          if (alive.current) setStatus({ kind: 'saved', at: clock() });
          return false;
        }
        if (r === 'fatal') {
          if (alive.current) setStatus({ kind: 'failed' });
          return false;
        }
        failures += 1;
        if (failures > retryDelaysMs.length) {
          if (alive.current) setStatus({ kind: 'failed' });
          return false;
        }
        if (alive.current) setStatus({ kind: 'retrying', attempt: failures, of: retryDelaysMs.length });
        await sleep(retryDelaysMs[failures - 1] ?? 1000);
      }
    })().finally(() => {
      running.current = null;
    });
    running.current = p;
    return p;
  }, [once, retryDelaysMs, sendable]);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    // A save already running may finish before the latest change was added: loop until quiet.
    for (let i = 0; i < 20; i += 1) {
      const ok = await drain();
      if (!ok) return false;
      if (Object.keys(sendable()).length === 0) return true;
    }
    return false;
  }, [drain, sendable]);

  const change = useCallback(
    (id: QuestionId, value: AnswerValue | undefined) => {
      setAnswers((prev) => ({ ...prev, [id]: value }));
      dirty.current.set(id, value === undefined ? null : value);
      refreshCount();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void drain(), debounceMs);
    },
    [drain, debounceMs],
  );

  const resolveConflict = useCallback(
    (id: QuestionId, keep: 'theirs' | 'mine') => {
      const c = conflictsRef.current[id];
      if (!c) return;
      if (keep === 'theirs') {
        known.current[id] = c.theirs;
        dirty.current.delete(id);
        setAnswers((prev) => ({ ...prev, [id]: c.theirs }));
      } else {
        known.current[id] = c.theirs;
      }
      const { [id]: _gone, ...rest } = conflictsRef.current;
      void _gone;
      conflictsRef.current = rest;
      setConflicts(rest);
      refreshCount();
      if (Object.keys(rest).length === 0) void drain();
    },
    [drain],
  );

  /**
   * The server wrote this answer itself (an accepted AI suggestion): show it, treat it as saved, and move to
   * the version the server answered with.
   */
  const adopt = useCallback((id: QuestionId, value: AnswerValue, newVersion: number | undefined) => {
    known.current[id] = value;
    dirty.current.delete(id);
    if (newVersion !== undefined) version.current = newVersion;
    setAnswers((prev) => ({ ...prev, [id]: value }));
    refreshCount();
  }, []);

  /** The answer as the person sees it now: typed and not yet saved, or last saved. */
  const valueOf = useCallback((id: QuestionId): AnswerValue | undefined => {
    const d = dirty.current.get(id);
    return d === undefined ? known.current[id] : (d ?? undefined);
  }, []);

  const setVersion = useCallback((v: number) => {
    version.current = v;
  }, []);

  const retry = useCallback(() => {
    void drain();
  }, [drain]);

  return { answers, change, adopt, setVersion, valueOf, flush, retry, status, unsaved, conflicts, resolveConflict, fieldErrors, problem, version: () => version.current, hasUnsaved: () => dirty.current.size > 0 };
}
