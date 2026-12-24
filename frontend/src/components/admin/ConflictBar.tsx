/**
 * ConflictBar: someone else changed the same item. It says who (the server's sentence), keeps the person's change
 * safe in words, and offers the two ways on: "See theirs" (read the draft as it is now) and "Reapply mine" (send the
 * change again on top of theirs). Nothing is lost silently.
 */
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import { describeEntityKey } from '@intake/shared/definitions/edits';
import { useState } from 'react';
import { AppButton, AppMessageBar } from '../common/index.ts';
import type { EditConflict } from './useDraftEditor.ts';

export interface ConflictBarProps {
  conflict: EditConflict;
  /** How many conflicts wait, this one included. */
  waiting?: number;
  onSeeTheirs: () => Promise<void>;
  onReapply: () => Promise<void>;
  onDismiss: () => void;
}

const mineWords = (e: DefinitionEdit): string => {
  if (e.op === 'update') {
    const names = Object.keys(e.set ?? {}).concat(e.clear ?? []).join(', ') || 'it';
    // The words themselves, so the person can see what "Reapply mine" would send.
    const words = Object.values(e.set ?? {}).filter((v): v is string => typeof v === 'string' && v !== '');
    const shown = words.length === 1 ? ` (“${words[0]!.length > 90 ? `${words[0]!.slice(0, 90)}…` : words[0]}”)` : '';
    return `Your change to ${names}${shown}`;
  }
  if (e.op === 'setVisibleWhen') return 'Your change to the show or hide rule';
  if (e.op === 'setRequired') return 'Your change to whether it is required';
  if (e.op === 'remove') return 'Your removal';
  return 'Your change';
};

export function ConflictBar({ conflict, waiting = 1, onSeeTheirs, onReapply, onDismiss }: ConflictBarProps) {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<void>) => () => {
    setBusy(true);
    f().finally(() => setBusy(false));
  };
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title={`${describeEntityKey(conflict.entity)} was changed by someone else.`}>
        {conflict.message} {mineWords(conflict.mine)} was not saved.{' '}
        {conflict.theirsShown ? 'You are looking at their version.' : ''}
        {waiting > 1 ? ` ${waiting - 1} more ${waiting === 2 ? 'change is' : 'changes are'} waiting after this one.` : ''}
        <span> </span>
        {conflict.theirsShown ? null : (
          <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onSeeTheirs)}>
            See theirs
          </AppButton>
        )}{' '}
        <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onReapply)}>
          Reapply mine
        </AppButton>{' '}
        <AppButton variant="ghost" onClick={onDismiss}>
          Keep theirs
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
