/** The conflict bar names who changed the item once, in the title: "You changed … in another window", or "Dana Cho changed … on <date>". */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ConflictBar } from './ConflictBar.tsx';
import type { EditConflict } from './draftEditor.ts';

const AT = '2026-12-27T20:34:00.000Z';
const definition = { questions: [{ id: 'q.owner', label: 'Business owner' }] } as never;
const conflict = (over: Partial<EditConflict>): EditConflict => ({
  entity: 'question:q.owner',
  message: `Dana Cho changed question "q.owner" at ${AT}, after you opened it. Reload it to see their change, then redo yours.`,
  currentRevision: 3,
  mine: { op: 'set', collection: 'questions', id: 'q.owner', set: { label: 'Mine' } } as never,
  also: [],
  theirsShown: false,
  again: false,
  gone: false,
  news: null,
  ...over,
});
const show = (c: EditConflict) =>
  renderWithProviders(<ConflictBar conflict={c} definition={definition} onSeeTheirs={async () => undefined} onReapply={async () => undefined} onDismiss={async () => undefined} />);
const alert = () => screen.getByRole('alert');
const once = (text: string, part: string) => expect(text.split(part).length - 1).toBe(1);

describe('the title of the conflict bar', () => {
  it('own other window: "You changed the question “…” in another window." and no second sentence saying it', () => {
    show(conflict({ message: `You changed question "q.owner" at ${AT}, after you opened it. Reload it.` }));
    expect(alert()).toHaveTextContent('You changed the question “Business owner” in another window.');
    expect(alert()).not.toHaveTextContent('someone else');
    once(alert().textContent ?? '', 'in another window');
    expect(alert()).toHaveTextContent('Your change here was not saved:');
    expect(screen.getByRole('button', { name: 'See the other version' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reapply mine' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep the other version' })).toBeInTheDocument();
  });
  it('own other window, changed again', () => {
    show(conflict({ message: `You changed question "q.owner" at ${AT}, after you opened it.`, again: true }));
    expect(alert()).toHaveTextContent('You changed the question “Business owner” again in another window.');
    once(alert().textContent ?? '', 'in another window');
  });
  it('own other window, after looking: "You are looking at the other version."', () => {
    show(conflict({ message: `You changed question "q.owner" at ${AT}, after you opened it.`, theirsShown: true }));
    expect(alert()).toHaveTextContent('You are looking at the other version.');
    expect(screen.queryByRole('button', { name: 'See the other version' })).toBeNull();
  });
  it('own other window, item gone: words for one’s own window, own buttons', () => {
    show(conflict({ message: `You changed question "q.owner" at ${AT}, after you opened it.`, gone: true }));
    expect(alert()).toHaveTextContent('The question “Business owner” is not in the draft any more.');
    expect(alert()).not.toHaveTextContent('someone else');
    expect(screen.getByRole('button', { name: 'Keep the other version' })).toBeInTheDocument();
  });
  it('somebody else, named: "Dana Cho changed the question “…” on December 27, 2026 at 1:34 PM." once', () => {
    show(conflict({}));
    const when = new Date(AT).toLocaleString('en-US', { dateStyle: 'long', timeStyle: 'short' });
    expect(alert()).toHaveTextContent(`Dana Cho changed the question “Business owner” on ${when}.`);
    once(alert().textContent ?? '', 'Dana Cho');
    once(alert().textContent ?? '', when);
    expect(alert()).toHaveTextContent('Your change was not saved:');
    expect(screen.getByRole('button', { name: 'See theirs' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep theirs' })).toBeInTheDocument();
  });
  it('somebody else, changed again, and after looking', () => {
    show(conflict({ again: true, theirsShown: true }));
    expect(alert()).toHaveTextContent(/Dana Cho changed the question “Business owner” again on /);
    expect(alert()).toHaveTextContent('You are looking at their version.');
  });
  it('somebody else, not named in the message: says someone else, once', () => {
    show(conflict({ message: 'Something changed after you opened it.' }));
    expect(alert()).toHaveTextContent('The question “Business owner” was changed by someone else.');
  });
});
