import { describe, expect, it } from 'vitest';
import { StepWords } from './stepWords.ts';

describe('StepWords: the one place the words of every open step live', () => {
  it('keeps words per key, and a key with words counts as "typed" whether its step is open or not', () => {
    const w = new StepWords();
    expect(w.hasTyped()).toBe(false);
    w.set('foot:requestInfo', 'A message');
    expect(w.hasTyped()).toBe(true);
    w.setOpen('foot:requestInfo', true);
    expect(w.hasTyped()).toBe(true);
    w.set('foot:requestInfo', '   ');
    expect(w.hasTyped()).toBe(false);
  });

  it('a step that closes keeps its words for when it opens again; only delete removes them', () => {
    const w = new StepWords();
    w.setOpen('k', true);
    w.set('k', 'Words');
    w.setOpen('k', false);
    expect(w.get('k')).toBe('Words');
    w.delete('k');
    expect(w.hasTyped()).toBe(false);
    expect(w.get('k')).toBe('');
  });

  it('tells its listeners when words change', () => {
    const w = new StepWords();
    let n = 0;
    const off = w.subscribe(() => (n += 1));
    w.set('k', 'a');
    w.set('k', 'a');
    w.delete('k');
    off();
    w.set('k', 'b');
    expect(n).toBe(2);
  });

  it('after a Reload the place comes back, and words of a step that did not open again are handed over once to be copied', () => {
    const w = new StepWords<string>();
    w.remember('foot:requestInfo');
    w.setOpen('foot:requestInfo', true);
    w.set('foot:requestInfo', 'My long message');
    w.markReload();
    // the page starts again: nothing is open yet
    w.setOpen('foot:requestInfo', false);
    expect(w.resume()).toBe('foot:requestInfo');
    w.takeOrphans();
    expect(w.toCopy()).toBe('My long message');
    expect(w.get('foot:requestInfo')).toBe('');
    w.doneCopying();
    expect(w.toCopy()).toBeNull();
  });

  it('when the step opened again there is nothing to copy', () => {
    const w = new StepWords<string>();
    w.setOpen('k', true);
    w.set('k', 'x');
    w.markReload();
    w.setOpen('k', false);
    w.setOpen('k', true);
    w.takeOrphans();
    expect(w.toCopy()).toBeNull();
    expect(w.get('k')).toBe('x');
  });

  it('without words in an open step a Reload resumes nothing', () => {
    const w = new StepWords<string>();
    w.remember('foot:x');
    w.setOpen('k', true);
    w.markReload();
    expect(w.resume()).toBeUndefined();
  });

  it('held() lists keys with words whose step is not open, and tells the listeners when it changes', () => {
    const w = new StepWords();
    let told = 0;
    w.subscribe(() => told++);
    expect(w.held()).toEqual([]);
    w.setOpen('add:data', true);
    w.set('add:data', 'For Data.');
    expect(w.held()).toEqual([]);
    w.setOpen('add:data', false);
    expect(w.held()).toEqual(['add:data']);
    const same = w.held();
    w.set('other', '   ');
    expect(w.held()).toBe(same); // the same list while nothing changed: safe for useSyncExternalStore
    w.setOpen('add:data', true);
    expect(w.held()).toEqual([]);
    expect(told).toBeGreaterThan(2);
  });

  it('openTyped() is true only when an OPEN step has words', () => {
    const w = new StepWords();
    w.set('a', 'left behind');
    expect(w.hasTyped()).toBe(true);
    expect(w.openTyped()).toBe(false);
    w.setOpen('b', true);
    expect(w.openTyped()).toBe(false);
    w.set('b', 'here');
    expect(w.openTyped()).toBe(true);
  });

  it("showToCopy() moves one key's words to the copy box and deletes them", () => {
    const w = new StepWords();
    w.set('a', 'Words A');
    w.set('b', 'Words B');
    w.showToCopy('a');
    expect(w.toCopy()).toBe('Words A');
    expect(w.get('a')).toBe('');
    w.showToCopy('b');
    expect(w.toCopy()).toBe('Words A\n\nWords B');
    expect(w.held()).toEqual([]);
  });

  it('a step that is offered but whose box is not there yet keeps its words and its place: nothing is used up by reading', () => {
    const w = new StepWords<string>();
    w.remember('foot:step:back');
    w.setOpen('foot:step:back', true);
    w.set('foot:step:back', 'Typed.');
    w.markReload();
    w.setOpen('foot:step:back', false); // the old page goes away
    expect(w.resume()).toBe('foot:step:back');
    w.takeOrphans(() => true); // the page offers the step: its box is on its way
    expect(w.toCopy()).toBeNull();
    expect(w.get('foot:step:back')).toBe('Typed.');
    expect(w.resume()).toBe('foot:step:back'); // a second start of the page finds it again
    w.takeOrphans(() => true);
    w.setOpen('foot:step:back', true); // the box is really there: the place is no longer pending
    expect(w.resume()).toBeUndefined();
    expect(w.get('foot:step:back')).toBe('Typed.');
  });

  it('a step the page no longer offers is shown to copy before its words are deleted, never silently', () => {
    const w = new StepWords<string>();
    w.setOpen('foot:step:back', true);
    w.set('foot:step:back', 'Typed.');
    w.markReload();
    w.setOpen('foot:step:back', false);
    w.takeOrphans(() => false);
    expect(w.toCopy()).toBe('Typed.');
    expect(w.get('foot:step:back')).toBe('');
  });
});
