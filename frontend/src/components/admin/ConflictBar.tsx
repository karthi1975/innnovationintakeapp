/**
 * ConflictBar: someone else changed the same item. It says who (the server's sentence), keeps the person's change
 * safe in words, and offers the two ways on: "See theirs" (read the draft as it is now) and "Reapply mine" (send the
 * change again on top of theirs). Nothing is lost silently.
 */
import { describeEntityKey } from '@intake/shared/definitions/edits';
import { useState } from 'react';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { waitingSentence } from './fieldNames.ts';
import type { EditConflict } from './draftEditor.ts';

export interface ConflictBarProps {
  conflict: EditConflict;
  /** How many conflicts wait, this one included. */
  waiting?: number;
  onSeeTheirs: () => Promise<unknown>;
  onReapply: () => Promise<void>;
  onDismiss: () => Promise<void>;
}

export function ConflictBar({ conflict, waiting = 1, onSeeTheirs, onReapply, onDismiss }: ConflictBarProps) {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<unknown>) => () => {
    setBusy(true);
    f().finally(() => setBusy(false));
  };
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title={`${describeEntityKey(conflict.entity)} was changed by someone else.`}>
        {conflict.message.replace(/ Your change was not saved\.$/, '')} {waitingSentence([conflict.mine, ...conflict.also])}{' '}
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
        <AppButton variant="ghost" disabledFocusable={busy} onClick={busy ? undefined : run(onDismiss)}>
          Keep theirs
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
