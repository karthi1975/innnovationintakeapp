/**
 * ConflictBar: someone else changed the same item. It says who (the server's sentence), keeps the person's change
 * safe in words, and offers the two ways on: "See theirs" (read the draft as it is now) and "Reapply mine" (send the
 * change again on top of theirs). When it was changed again since, it says so and offers both again. A change also waits here when the draft began
 * anew, and when the server refused it as it was sent again (`news`). Nothing is lost silently.
 */
import type { Definition } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { waitingSentence } from './fieldNames.ts';
import { conflictWords, itemWords, whoChanged } from './itemWords.ts';
import type { EditConflict } from './draftEditor.ts';

export interface ConflictBarProps {
  conflict: EditConflict;
  /** The draft as it is shown, to name the item in its own words. */
  definition: Definition;
  /** How many conflicts wait, this one included. */
  waiting?: number;
  onSeeTheirs: () => Promise<unknown>;
  onReapply: () => Promise<void>;
  onDismiss: () => Promise<void>;
}

const capital = (w: string): string => w.charAt(0).toUpperCase() + w.slice(1);

const ownWindow = (message: string): boolean => message.startsWith('You changed');

function titleOf({ entity, message, again, gone, news }: EditConflict, definition: Definition): string {
  const item = itemWords(definition, entity);
  if (news === 'refused') return `Your change to ${item} was not saved.`;
  if (news === 'unread') return 'The draft is not the same any more.';
  if (news === 'draft' && !gone) return `Your change to ${item} is waiting.`;
  if (gone) return `${capital(item)} is not in the draft any more.`;
  const who = whoChanged(message);
  const more = again ? ' again' : '';
  if (ownWindow(message)) return `You changed ${item}${more} in another window.`;
  if (who) return `${who.by} changed ${item}${more} on ${who.when}.`;
  return `${capital(item)} was changed${more} by someone else.`;
}

export function ConflictBar({ conflict, definition, waiting = 1, onSeeTheirs, onReapply, onDismiss }: ConflictBarProps) {
  const [busy, setBusy] = useState(false);
  const run = (f: () => Promise<unknown>) => () => {
    setBusy(true);
    f().finally(() => setBusy(false));
  };
  const own = ownWindow(conflict.message);
  // The title says who changed it when it is a plain conflict; in the other cases (gone, waiting, a draft begun anew) the server's sentence is said.
  const said = conflict.gone || conflict.news !== null || (!own && !whoChanged(conflict.message));
  const waiting1 = waitingSentence([conflict.mine, ...conflict.also], conflict.again || conflict.gone || conflict.news !== null);
  return (
    <div role="alert">
      <AppMessageBar intent="warning" title={titleOf(conflict, definition)}>
        {said ? `${conflictWords(conflict.message.replace(/ Your change was not saved\.$/, ''), undefined)} ` : ''}
        {own ? waiting1.replace(/^Your change/, 'Your change here') : waiting1}{' '}
        {conflict.theirsShown && !conflict.gone && conflict.news === null ? `You are looking at ${own ? 'the other' : 'their'} version.` : ''}
        {waiting > 1 ? ` ${waiting - 1} more ${waiting === 2 ? 'change is' : 'changes are'} waiting after this one.` : ''}
        <span> </span>
        {conflict.theirsShown ? null : (
          <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onSeeTheirs)}>
            {conflict.news === 'unread' ? 'Read the draft again' : own ? 'See the other version' : 'See theirs'}
          </AppButton>
        )}{' '}
        <AppButton variant="secondary" disabledFocusable={busy} onClick={busy ? undefined : run(onReapply)}>
          Reapply mine
        </AppButton>{' '}
        <AppButton variant="ghost" disabledFocusable={busy} onClick={busy ? undefined : run(onDismiss)}>
          {conflict.news === 'refused' ? 'Keep what is saved' : own ? 'Keep the other version' : 'Keep theirs'}
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
