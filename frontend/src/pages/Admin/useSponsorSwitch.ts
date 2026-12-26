/**
 * useSponsorSwitch: "Make inactive" and "Make active" on a sponsor's line. It acts at once (no dialog), says what it did in one note with Undo, and
 * sends the version the list was read at, so a sponsor someone else changed in the meantime is refused, never overwritten. The same goes for Undo:
 * it carries the version the press returned. A lost answer is not "not done": the page's doubt (ReadAgainProvider) says it could not tell.
 */
import type { AdminSponsorDto } from '@intake/shared/api/sponsors';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { inactiveNote } from '../../components/admin/sponsors/SponsorForm.tsx';
import { isAnswerLost } from '../../components/reviewer/answerLost.ts';
import { LOST_TEXT } from '../../components/reviewer/answerLost.ts';
import { ADMIN_SPONSORS_QUERY_KEY, useUpdateSponsor } from '../../hooks/queries/useSponsors.ts';
import { toApiFailure } from '../../services/submissionService.ts';

export interface SwitchNote {
  /** A new note each time, so a focused one is made again. */
  id: number;
  text: string;
  undo?: (() => void) | undefined;
  /** The line left the list that is shown: focus goes to the note. */
  focus: boolean;
}
export interface SwitchProblem {
  /** "Not changed." or "Not undone." */
  notDone: string;
  text: string;
}

const withActive = (s: AdminSponsorDto, active: boolean, expectedVersion: number) => ({
  name: s.name,
  email: s.email,
  department: s.department,
  title: s.title,
  active,
  expectedVersion,
});

/** `stays(active)`: whether a line with this status is still in the list that is shown (the Show choice). */
export function useSponsorSwitch(stays: (active: boolean) => boolean) {
  const update = useUpdateSponsor();
  const qc = useQueryClient();
  const [note, setNote] = useState<SwitchNote | null>(null);
  const [problem, setProblem] = useState<SwitchProblem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const counter = useRef(0);
  /** Which line's button takes focus once it is drawn (read by the page after each draw). */
  const focusRow = useRef<string | null>(null);
  const busyNow = useRef(false);

  const fail = (error: unknown, s: AdminSponsorDto, notDone: string): void => {
    if (isAnswerLost(error)) {
      setProblem({ notDone, text: LOST_TEXT });
      return;
    }
    const f = toApiFailure(error);
    if (f.code === 'CONFLICT') {
      void qc.invalidateQueries({ queryKey: ADMIN_SPONSORS_QUERY_KEY });
      setProblem({ notDone, text: `Someone else changed ${s.name} since this list was read. Their change is kept.` });
      return;
    }
    setProblem({ notDone, text: f.message });
  };

  const run = async (s: AdminSponsorDto, active: boolean, version: number, done: (saved: AdminSponsorDto) => void, notDone: string): Promise<void> => {
    if (busyNow.current) return;
    busyNow.current = true;
    setBusy(s.id);
    setProblem(null);
    setNote(null);
    try {
      done(await update.mutateAsync({ sponsorId: s.id, body: withActive(s, active, version) }));
    } catch (error) {
      fail(error, s, notDone);
    } finally {
      busyNow.current = false;
      setBusy(null);
    }
  };

  const flip = (s: AdminSponsorDto): Promise<void> =>
    run(
      s,
      !s.active,
      s.version,
      (saved) => {
        counter.current += 1;
        const leaves = !stays(saved.active);
        setNote({
          id: counter.current,
          text: saved.active ? `${saved.name} is now active.` : inactiveNote(saved.name),
          focus: leaves,
          undo: () =>
            void run(
              saved,
              s.active,
              saved.version,
              () => {
                counter.current += 1;
                const back = stays(s.active);
                focusRow.current = back ? s.id : null;
                setNote({ id: counter.current, text: 'Undone.', focus: !back });
              },
              'Not undone.',
            ),
        });
      },
      'Not changed.',
    );

  /** The line whose button should take focus, once it is drawn; asking for it clears it when `found`. */
  const focusWhenDrawn = (draw: (id: string) => boolean): void => {
    const id = focusRow.current;
    if (id !== null && draw(id)) focusRow.current = null;
  };

  return { note, problem, busy, flip, focusWhenDrawn, clearProblem: () => setProblem(null), clearNote: () => setNote(null) };
}
