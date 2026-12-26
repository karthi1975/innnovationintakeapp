/**
 * useDiscarding: the Discard question of the editor. Saves on their way finish first, then the server counts what
 * would be lost (again whenever something is saved while the box is open). The same wait comes before the discard is
 * sent, so no save lands after it. "Keep editing" closes the box until
 * then, and a discard that still waits is not sent.
 */
import type { DraftView } from '@intake/shared/api/admin';
import { useRef, useState } from 'react';
import type { DraftEditor } from '../../components/admin/draftEditor.ts';
import { useDiscard, useDiscardCount } from '../../hooks/queries/useAdmin.ts';

export interface Discarding {
  open: boolean;
  /** How many changes would be lost; `null` while saves are on their way, while it is being counted, or when it could not be. */
  changes: number | null;
  countFailed: boolean;
  /** The discard went to the server and has no answer yet: it cannot be taken back. */
  sent: boolean;
  ask: () => void;
  cancel: () => void;
  discard: () => Promise<void>;
}

export function useDiscarding(typeId: string, { settled, revision }: DraftEditor, onDiscarded: (draft: DraftView | null) => void): Discarding {
  const [open, setOpen] = useState(false);
  /** The opening of the box whose saves have all been answered; each opening counts afresh. */
  const [quiet, setQuiet] = useState(0);
  const opening = useRef(0);
  const discard = useDiscard(typeId);
  const count = useDiscardCount(typeId, revision, quiet, open && quiet > 0);
  return {
    open,
    changes: count.data ? count.data.diff.entries.length : null,
    countFailed: count.isError,
    sent: discard.isPending,
    ask: () => {
      const mine = ++opening.current;
      setQuiet(0);
      setOpen(true);
      void settled().then(() => {
        if (opening.current === mine) setQuiet(mine);
      });
    },
    cancel: () => {
      opening.current += 1;
      setOpen(false);
    },
    discard: async () => {
      const mine = opening.current;
      await settled();
      if (opening.current !== mine) return;
      const res = await discard.mutateAsync();
      onDiscarded(res.draft);
      setOpen(false);
    },
  };
}
