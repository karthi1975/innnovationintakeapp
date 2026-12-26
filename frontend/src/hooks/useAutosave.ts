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
 *  - Non-stop typing is still saved: the pause is capped at `maxWaitMs` from the first unsaved change.
 *  - A 401 (the session ended) is retried like a dropped connection, and again at once when the person signs in
 *    again (`announceSignedBackIn`); the answer stays in memory the whole time.
 *  - A conflict that turns out to be only a newer version re-reads the request, so answers this page did not send
 *    (a colleague's) are shown before Send (`readCurrent`); unsaved typing is never touched.
 */
import type { AnswerValue, Definition, QuestionId } from '@intake/shared/definitions/types';
import { isCannotAnswer, isFollowUpId, sameValue, validateAnswer } from '@intake/shared/engine/answers/index';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { FormConflict } from '../components/renderer/types.ts';
import type { SaveStatus } from '../components/layout/AppSaveStatus.tsx';
import { toApiFailure } from '../services/submissionService.ts';
import { refusedForms } from './refusedForms.ts';
import { retryWait } from './retryWait.ts';
import { useSaveAnswers } from './queries/useSubmissions.ts';
import { onSignedBackIn } from './useAutosaveSession.ts';

export type AutosaveStatus = { kind: 'idle' } | SaveStatus;

export interface AutosaveOptions {
  submissionId: string;
  viewId: string;
  /** The questions the answers are checked against (a follow-up question may be added to it). */
  definition: Pick<Definition, 'questions'>;
  initialAnswers: AnswerMap;
  initialVersion: number;
  /**
   * The form (viewId) a question belongs to, when the page saves more than one form (the reply page: the question asked again in `round1`,
   * the reply and follow-ups in `infoResponse`). Returns undefined for a question of `viewId`. Each save names one form; saves go one after
   * another, each with the version the last one returned. Without it every question is saved under `viewId`.
   */
  viewIdOf?: (id: QuestionId) => string | undefined;
  /** Quiet time before a typed change is sent. */
  debounceMs?: number;
  /** One entry per automatic retry; its length is the "of N" in the status. */
  retryDelaysMs?: readonly number[];
  /** The longest an unsaved change waits while the person keeps typing. */
  maxWaitMs?: number;
  /**
   * Reads the request again (the answers and version the server holds now). Used after a stale-version conflict to show
   * answers this page did not send. Optional: without it, only the questions this page sent are known.
   */
  readCurrent?: () => Promise<{ answers: Record<QuestionId, AnswerValue | undefined>; version: number } | undefined>;
}

export const DEFAULT_DEBOUNCE_MS = 1000;
export const DEFAULT_MAX_WAIT_MS = 5000;
export const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [1000, 2000, 4000, 8000, 16000];

/** The waits autosave uses. A test provides short ones; the app uses the defaults. */
export const AutosaveTimingContext = createContext<{ debounceMs: number; retryDelaysMs: readonly number[]; maxWaitMs?: number }>({
  debounceMs: DEFAULT_DEBOUNCE_MS,
  retryDelaysMs: DEFAULT_RETRY_DELAYS_MS,
  maxWaitMs: DEFAULT_MAX_WAIT_MS,
});

const clock = (): string => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

type Outcome = 'saved' | 'nothing' | 'retry' | 'conflict' | 'adopted' | 'fatal';

export function useAutosave(opts: AutosaveOptions) {
  const timing = useContext(AutosaveTimingContext);
  const { submissionId, viewId, definition, initialAnswers, initialVersion, debounceMs = timing.debounceMs, retryDelaysMs = timing.retryDelaysMs, readCurrent } = opts;
  const maxWaitMs = opts.maxWaitMs ?? timing.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  const readCurrentRef = useRef(readCurrent);
  readCurrentRef.current = readCurrent;
  const viewIdOfRef = useRef(opts.viewIdOf);
  viewIdOfRef.current = opts.viewIdOf;
  const mutation = useSaveAnswers(submissionId);
  const save = mutation.mutateAsync;

  const [answers, setAnswers] = useState<Record<QuestionId, AnswerValue | undefined>>(() => ({ ...initialAnswers }));
  const [status, setStatus] = useState<AutosaveStatus>({ kind: 'idle' });
  const [unsaved, setUnsaved] = useState(0);
  const [conflicts, setConflicts] = useState<Record<QuestionId, FormConflict>>({});
  const [{ problem, fieldErrors }, setSaid] = useState<{ problem: string | null; fieldErrors: Record<QuestionId, string> }>({ problem: null, fieldErrors: {} });
  const [refusals] = useState(() => refusedForms((text, fields) => setSaid({ problem: text, fieldErrors: fields })));
  const setProblem = useCallback((text: string) => setSaid((s) => ({ ...s, problem: text })), []);

  const dirty = useRef(new Map<QuestionId, AnswerValue | null>());
  const known = useRef<Record<QuestionId, AnswerValue | undefined>>({ ...initialAnswers });
  const version = useRef(initialVersion);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  /** When the first change of the current burst of typing was made (the maximum wait counts from here). */
  const burstStart = useRef<number | undefined>(undefined);
  /** Every value sent for each question since the last confirmed save: a reply that never arrived may still have been written. */
  const sent = useRef(new Map<QuestionId, (AnswerValue | null)[]>());
  /** How many times each question was changed here, so a decision that answers later can tell the person typed since. */
  const edits = useRef(new Map<QuestionId, number>());
  /** While above zero, nothing is sent (a suggestion decision is on its way and moves the version). */
  const holds = useRef(0);
  /** Answers a colleague gave to questions the person has typed in, seen only by a re-read: the next save of them becomes a conflict. */
  const stale = useRef(new Map<QuestionId, AnswerValue | undefined>());
  /** After a newer version was taken without reading it: the questions whose current value is known anyway (null once a read worked). */
  const blind = useRef<Set<QuestionId> | null>(null);
  const waiters = useRef<(() => void)[]>([]);
  /** Ends the wait between two tries at once (the connection came back, or the person signed in again). */
  const wake = useRef<(() => void) | null>(null);
  /** Told when a save failed and will be tried again (`saveNow` ends there). */
  const onFailed = useRef<(() => void) | null>(null);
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

  const formOf = useCallback((id: QuestionId): string => viewIdOfRef.current?.(id) ?? viewId, [viewId]);

  /** The form to save next: the first one with something to send that has not failed in this round. */
  const nextForm = useCallback(
    (skip: ReadonlySet<string>): string | undefined => {
      for (const id of Object.keys(sendable())) {
        const f = formOf(id);
        if (!skip.has(f)) return f;
      }
      return undefined;
    },
    [sendable, formOf],
  );

  const refreshCount = (): void => setUnsaved(dirty.current.size);

  /**
   * After a stale version: read what the server holds now and show the answers this page did not send (a colleague's),
   * without touching anything typed here (unsaved, in conflict) or the questions of this conflict.
   */
  const refreshFromServer = useCallback(async (skip: Record<QuestionId, FormConflict>): Promise<boolean> => {
    const read = readCurrentRef.current;
    if (!read) return false;
    let current: Awaited<ReturnType<typeof read>>;
    // A read that began before a save and arrives after it is older than this form: its answers are never applied (they would take the box back
    // to the old text). It is read again, at most twice more; if it is still older nothing is applied and the read counts as not made.
    for (let tries = 0; ; tries++) {
      try {
        current = await read();
      } catch {
        return false;
      }
      if (!current) return false;
      if (!alive.current) return true;
      if (current.version >= version.current) break;
      if (tries >= 2) return false;
    }
    const changed: Record<QuestionId, AnswerValue | undefined> = {};
    if (current.version > version.current) version.current = current.version;
    const ids = new Set([...Object.keys(current.answers), ...Object.keys(known.current), ...dirty.current.keys(), ...Object.keys(skip)]);
    for (const id of ids) {
      const fresh = current.answers[id];
      if (dirty.current.has(id) || id in skip || id in conflictsRef.current) {
        const mine = dirty.current.get(id);
        const seen =
          sameValue(fresh, known.current[id]) ||
          (sent.current.get(id) ?? []).some((v) => sameValue(fresh, v === null ? undefined : v)) ||
          (mine !== undefined && sameValue(fresh, mine === null ? undefined : mine)) ||
          (id in skip && sameValue(fresh, skip[id]?.theirs)) ||
          (id in conflictsRef.current && sameValue(fresh, conflictsRef.current[id]?.theirs));
        // The newer version covers an answer to a question the person has typed in that this page has not seen: sending their
        // words under it would replace it silently. Keep the unseen value; the next save of that question meets a conflict.
        if (!seen) stale.current.set(id, fresh);
        continue;
      }
      if (sameValue(fresh, known.current[id])) continue;
      known.current[id] = fresh;
      changed[id] = fresh;
    }
    blind.current = null;
    if (Object.keys(changed).length > 0) setAnswers((prev) => ({ ...prev, ...changed }));
    return true;
  }, []);

  const once = useCallback(
    async function once(form: string): Promise<Outcome> {
      // The form is gone: no save starts, whatever was waiting.
      if (!alive.current) return 'nothing';
      // One save carries the questions of one form; the others follow, each with the version this one returns.
      const batch = Object.fromEntries(Object.entries(sendable()).filter(([id]) => formOf(id) === form));
      const known0 = blind.current;
      if (known0) {
        const unknown = Object.keys(batch).filter((id) => !known0.has(id));
        if (unknown.length > 0 && !(await refreshFromServer({}))) {
          // Their current answers cannot be read: these questions are kept here, unsaved, and tried again; nothing is overwritten.
          for (const id of unknown) delete batch[id];
          if (alive.current) setProblem('Someone else saved changes and we could not check them yet. Some of your words are kept here and not saved yet. Trying again.');
          if (Object.keys(batch).length === 0) return 'retry';
        } else if (unknown.length > 0) {
          // Read now: the batch is rebuilt against what was just read.
          return once(form);
        }
      }
      const unseen: Record<QuestionId, FormConflict> = {};
      for (const id of Object.keys(batch)) {
        if (!stale.current.has(id)) continue;
        const theirs = stale.current.get(id);
        stale.current.delete(id);
        const mine = dirty.current.get(id);
        if (sameValue(theirs, known.current[id]) || sameValue(theirs, mine === null || mine === undefined ? undefined : mine)) continue;
        unseen[id] = { theirs, mine: mine === null || mine === undefined ? undefined : mine };
        delete batch[id];
      }
      if (Object.keys(unseen).length > 0) {
        conflictsRef.current = { ...conflictsRef.current, ...unseen };
        if (alive.current) setConflicts(conflictsRef.current);
        return 'conflict';
      }
      if (Object.keys(batch).length === 0) return 'nothing';
      for (const [id, value] of Object.entries(batch)) sent.current.set(id, [...(sent.current.get(id) ?? []), value]);
      try {
        const res = await save({ viewId: form, answers: batch, expectedVersion: version.current });
        version.current = res.version;
        for (const [id, value] of Object.entries(batch)) {
          sent.current.delete(id);
          known.current[id] = value === null ? undefined : value;
          const now = dirty.current.get(id);
          if (now !== undefined && sameValue(now === null ? undefined : now, value === null ? undefined : value)) dirty.current.delete(id);
        }
        if (alive.current) {
          refreshCount();
          refusals.saved(form);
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
            // A reply that never arrived: the server holds what this page sent, which is not someone else's change.
            if ((sent.current.get(id) ?? []).some((v) => sameValue(theirs, v === null ? undefined : v))) {
              known.current[id] = theirs;
              sent.current.delete(id);
              if (sameValue(theirs, mine === null ? undefined : mine)) dirty.current.delete(id);
              continue;
            }
            if (sameValue(theirs, mine === null ? undefined : mine)) {
              known.current[id] = theirs;
              dirty.current.delete(id);
              continue;
            }
            real[id] = { theirs, mine: mine === null ? undefined : mine };
          }
          refreshCount();
          const read = await refreshFromServer(real);
          if (Object.keys(real).length > 0) {
            conflictsRef.current = real;
            if (alive.current) setConflicts(real);
            return 'conflict';
          }
          // The newer answers could not be read: only the questions of this save are known to match (the refusal named every
          // difference among them). Any other question stays unsaved until a read works, so a colleague's answer is never replaced unseen.
          if (!read) blind.current = new Set(Object.keys(batch));
          return 'adopted';
        }
        // The session ended (401): the answer stays here and the save is tried again, here and when the person signs in again.
        if (f.status === 401) {
          if (alive.current) setProblem('You were signed out.');
          return 'retry';
        }
        if (f.retryable) return 'retry';
        const bad = f.code === 'VALIDATION' ? Object.entries(f.error?.fieldErrors ?? {}) : [];
        if (alive.current) refusals.refuse(form, f.message, Object.fromEntries(bad.map(([id, msgs]) => [id, msgs[0] ?? 'This answer needs fixing.'])));
        return 'fatal';
      }
    },
    [save, sendable, formOf, refreshFromServer, refusals, setProblem],
  );

  const drain = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    const p = (async (): Promise<boolean> => {
      let failures = 0;
      /** Forms whose save failed for good in this run (until `retry()`): the others still go. A form whose reply may have been lost is tried again first, since the version is not known until then. */
      const refused = new Set<string>();
      for (;;) {
        while (holds.current > 0) await new Promise<void>((resolve) => waiters.current.push(resolve));
        if (!alive.current) return false;
        if (Object.keys(conflictsRef.current).length > 0) return false;
        if (Object.keys(sendable()).length === 0) {
          if (alive.current) setStatus((s) => (s.kind === 'idle' ? s : { kind: 'saved', at: s.kind === 'saved' ? s.at : clock() }));
          return true;
        }
        const form = nextForm(refused);
        if (form === undefined) {
          if (alive.current) setStatus({ kind: 'failed' });
          return false;
        }
        if (alive.current) setStatus({ kind: 'saving' });
        const r = await once(form);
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
          refused.add(form);
          continue;
        }
        failures += 1;
        if (failures > retryDelaysMs.length) {
          refused.add(form);
          failures = 0;
          continue;
        }
        if (alive.current) setStatus({ kind: 'retrying', attempt: failures, of: retryDelaysMs.length });
        onFailed.current?.();
        await retryWait(retryDelaysMs[failures - 1] ?? 1000, wake);
      }
    })().finally(() => {
      running.current = null;
    });
    running.current = p;
    return p;
  }, [once, retryDelaysMs, sendable, nextForm]);

  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    burstStart.current = undefined;
    // A save already running may finish before the latest change was added: loop until quiet.
    for (let i = 0; i < 20; i += 1) {
      const ok = await drain();
      if (!ok) return false;
      if (Object.keys(sendable()).length === 0) return true;
    }
    return false;
  }, [drain, sendable]);

  /** Saves at once, for a press that waits for it: `false` as soon as one save fails. The retries go on by themselves; a save that is only slow is waited for. */
  const saveNow = useCallback((): Promise<boolean> => {
    const failed = new Promise<boolean>((resolve) => (onFailed.current = () => resolve(false)));
    wake.current?.();
    return Promise.race([flush(), failed]);
  }, [flush]);

  const change = useCallback(
    (id: QuestionId, value: AnswerValue | undefined) => {
      setAnswers((prev) => ({ ...prev, [id]: value }));
      dirty.current.set(id, value === undefined ? null : value);
      edits.current.set(id, (edits.current.get(id) ?? 0) + 1);
      refreshCount();
      clearTimeout(timer.current);
      // The pause restarts with each keystroke, but never waits longer than `maxWaitMs` from the first unsaved change.
      const now = Date.now();
      burstStart.current ??= now;
      const wait = Math.max(0, Math.min(debounceMs, maxWaitMs - (now - burstStart.current)));
      timer.current = setTimeout(() => {
        burstStart.current = undefined;
        void drain();
      }, wait);
    },
    [drain, debounceMs, maxWaitMs],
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
  const adopt = useCallback((id: QuestionId, value: AnswerValue, newVersion: number | undefined, since?: number) => {
    known.current[id] = value;
    if (newVersion !== undefined) version.current = newVersion;
    // The person typed in this question after pressing Use: their words stay, and are saved over the suggestion.
    if (since !== undefined && (edits.current.get(id) ?? 0) !== since) {
      refreshCount();
      return;
    }
    dirty.current.delete(id);
    setAnswers((prev) => ({ ...prev, [id]: value }));
    refreshCount();
  }, []);

  /** How many times this question was changed here; compare before and after a decision to see whether the person typed in between. */
  const editCount = useCallback((id?: QuestionId): number => {
    if (id !== undefined) return edits.current.get(id) ?? 0;
    let total = 0;
    for (const n of edits.current.values()) total += n;
    return total;
  }, []);

  /** True while this question holds words the server has not got (typed and not yet saved, or not acceptable to save). */
  const isUnsaved = useCallback((id: QuestionId): boolean => dirty.current.has(id), []);

  /** Pauses sending while a suggestion decision is on its way (it moves the version). Returns the function that lets saving go on; twice is harmless. */
  const hold = useCallback((): (() => void) => {
    holds.current += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      holds.current -= 1;
      if (holds.current > 0) return;
      const waiting = waiters.current;
      waiters.current = [];
      for (const resume of waiting) resume();
      if (dirty.current.size > 0 && waiting.length === 0) timer.current = setTimeout(() => void drain(), 0);
    };
  }, [drain]);

  /** The answer as the person sees it now: typed and not yet saved, or last saved. */
  const valueOf = useCallback((id: QuestionId): AnswerValue | undefined => {
    const d = dirty.current.get(id);
    return d === undefined ? known.current[id] : (d ?? undefined);
  }, []);

  /**
   * A decision was refused for a stale version: move to the version the server named, and learn what changed in it the
   * same safe way a save conflict does (answers shown, typed words kept), so the retry never builds on answers this page has not seen.
   */
  const catchUp = useCallback(
    async (currentVersion: number): Promise<boolean> => {
      // The version is taken from the answers that were read, never named on its own: a version this page has not read
      // would let the next save write over answers it has not seen.
      const read = await refreshFromServer({});
      return read && version.current >= currentVersion;
    },
    [refreshFromServer],
  );

  /**
   * An answer typed on a page that was rebuilt comes back (`value`, null = cleared). `from` is what it was typed over; `current` what the server holds
   * now. When they differ a colleague changed it meanwhile: the next save meets the conflict (theirs shown, mine offered) and sends nothing.
   */
  const restore = useCallback(
    (id: QuestionId, value: AnswerValue | null, from: AnswerValue | undefined, current: AnswerValue | undefined) => {
      known.current[id] = from;
      if (!sameValue(current, from)) stale.current.set(id, current);
      change(id, value === null ? undefined : value);
    },
    [change],
  );

  const setVersion = useCallback((v: number) => {
    version.current = v;
  }, []);

  const retry = useCallback(() => {
    void drain();
  }, [drain]);

  // The connection came back, or the person signed in again: send what was waiting at once, not after the next wait.
  useEffect(() => {
    const restart = (): void => {
      if (!alive.current || dirty.current.size === 0) return;
      if (running.current) wake.current?.();
      else void drain();
    };
    const off = onSignedBackIn(restart);
    window.addEventListener('online', restart);
    return () => {
      off();
      window.removeEventListener('online', restart);
    };
  }, [drain]);

  // When the form goes away nothing new is sent: a save already in flight may finish, but no retry, queued batch or follow-up
  // save starts (`alive` is false). Leaving with unsaved words is the leave dialog's decision, and "Leave" means they are given up.
  return {
    answers,
    change,
    adopt,
    editCount,
    isUnsaved,
    hold,
    catchUp,
    setVersion,
    valueOf,
    flush,
    saveNow,
    retry,
    status,
    unsaved,
    conflicts,
    resolveConflict,
    fieldErrors,
    problem,
    version: () => version.current,
    unsavedAnswers: (): Record<QuestionId, { value: AnswerValue | null; from: AnswerValue | undefined }> =>
      Object.fromEntries([...dirty.current].map(([id, value]) => [id, { value, from: known.current[id] }])),
    restore,
    hasUnsaved: () => dirty.current.size > 0,
  };
}
