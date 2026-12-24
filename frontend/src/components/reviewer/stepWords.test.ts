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
});
