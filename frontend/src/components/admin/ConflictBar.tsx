/**
 * ConflictBar: someone else changed the same item. It says who (the server's sentence), keeps the person's change
 * safe in words, and offers the two ways on: "See theirs" (read the draft as it is now) and "Reapply mine" (send the
 * change again on top of theirs). When it was changed again since, it says so and offers both again. A change also waits here when the draft began
 * anew, and when the server refused it as it was sent again (`news`). Nothing is lost silently.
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

function titleOf({ entity, message, again, gone, news }: EditConflict): string {
  const item = describeEntityKey(entity);
  if (news === 'refused') return `Your change to ${item} was not saved.`;
  if (news === 'unread') return 'The draft is not the same any more.';
  if (news === 'draft' && !gone) return `Your change to ${item} is waiting.`;
  if (gone) return `${item} is not in the draft any more.`;
  if (again && message.startsWith('You changed')) return `${item} was changed again.`;
  return `${item} was changed ${again ? 'again ' : ''}by someone else.`;
}

export function ConflictBar({ conflict, waiting = 1, onSeeTheirs, onReapply, onDismiss }: ConflictBarProps) {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<unknown>) => () => {
    setBusy(true);
    f().finally(() => setBusy(false));
  };
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title={titleOf(conflict)}>
        {conflict.message.replace(/ Your change was not saved\.$/, '')} {waitingSentence([conflict.mine, ...conflict.also], conflict.again || conflict.gone || conflict.news !== null)}{' '}
        {conflict.theirsShown && !conflict.gone && conflict.news === null ? 'You are looking at their version.' : ''}
        {waiting > 1 ? ` ${waiting - 1} more ${waiting === 2 ? 'change is' : 'changes are'} waiting after this one.` : ''}
        <span> </span>
        {conflict.theirsShown ? null : (
          <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onSeeTheirs)}>
            {conflict.news === 'unread' ? 'Read the draft again' : 'See theirs'}
          </AppButton>
        )}{' '}
        <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onReapply)}>
          Reapply mine
        </AppButton>{' '}
        <AppButton variant="ghost" disabledFocusable={busy} onClick={busy ? undefined : run(onDismiss)}>
          {conflict.news === 'refused' ? 'Keep what is saved' : 'Keep theirs'}
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
