import type { Question } from '@intake/shared/definitions/types';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildGuide, canFold, settleFolds, statusOf, unfold, type Facts } from './guide.ts';

const q = (id: string, extra: Partial<Question> = {}): Question => ({ id, sectionId: 's', label: id, type: 'shortText', groups: [1], ...extra }) as Question;
const none: Facts = { answered: false, suggestion: false, required: false, invalid: false };
const f = (over: Partial<Facts>): Facts => ({ ...none, ...over });

describe('statusOf (R2)', () => {
  it('needs an answer when required, empty and no suggestion', () => expect(statusOf(f({ required: true }))).toBe('needsAnswer'));
  it('is optional when empty and not required', () => expect(statusOf(none)).toBe('optional'));
  it('is to-check when a suggestion is open, empty or beside a typed answer', () => {
    expect(statusOf(f({ required: true, suggestion: true }))).toBe('toCheck');
    expect(statusOf(f({ answered: true, suggestion: true }))).toBe('toCheck');
  });
  it('needs a fix when answered but invalid', () => expect(statusOf(f({ answered: true, invalid: true }))).toBe('needsFix'));
  it('is answered when answered and valid', () => expect(statusOf(f({ answered: true, required: true }))).toBe('answered'));
});

describe('order (R1)', () => {
  it('keeps the view order when nothing depends on anything', () => {
    const g = buildGuide([q('a'), q('b'), q('c')], {});
    expect(g.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });
  it('lists a revealed question directly under its parent, even when listed away from it', () => {
    const child = q('kid', { visibleWhen: { eq: [{ answer: 'a' }, 'yes'] } } as Partial<Question>);
    const g = buildGuide([q('a'), q('b'), q('c'), child], {});
    expect(g.items.map((i) => i.id)).toEqual(['a', 'kid', 'b', 'c']);
    expect(g.items[1]).toMatchObject({ parentId: 'a', revealed: true });
  });
  it('puts grandchildren under their own parent and keeps sibling view order', () => {
    const k1 = q('k1', { visibleWhen: { answered: { answer: 'a' } } } as Partial<Question>);
    const k2 = q('k2', { visibleWhen: { answered: { answer: 'a' } } } as Partial<Question>);
    const gk = q('gk', { visibleWhen: { answered: { answer: 'k1' } } } as Partial<Question>);
    const g = buildGuide([q('a'), q('b'), gk, k2, k1], {});
    expect(g.items.map((i) => i.id)).toEqual(['a', 'k2', 'k1', 'gk', 'b']);
  });
  it('leaves a question in place when its condition reads only facts or questions not listed', () => {
    const x = q('x', { visibleWhen: { eq: [{ answer: 'elsewhere' }, 1] } } as Partial<Question>);
    const y = q('y', { visibleWhen: { isTrue: { fact: 'flag' } } } as Partial<Question>);
    const g = buildGuide([q('a'), x, y], {});
    expect(g.items.map((i) => i.id)).toEqual(['a', 'x', 'y']);
    expect(g.items.every((i) => i.parentId === undefined)).toBe(true);
  });
  it('does not loop or drop questions on a cycle', () => {
    const a = q('a', { visibleWhen: { answered: { answer: 'b' } } } as Partial<Question>);
    const b = q('b', { visibleWhen: { answered: { answer: 'a' } } } as Partial<Question>);
    expect(buildGuide([a, b], {}).items.map((i) => i.id).sort()).toEqual(['a', 'b']);
  });
});

describe('Next (R3) and counts', () => {
  const qs = ['title', 'desc', 'p1', 'p2', 'p3', 'p4', 'p5', 'opt'].map((id) => q(id));
  it('one-line draft: Title and Description to check, 5 needed, Next = Title', () => {
    const facts: Record<string, Facts> = {
      title: f({ required: true, suggestion: true }),
      desc: f({ required: true, suggestion: true }),
      p1: f({ required: true }), p2: f({ required: true }), p3: f({ required: true }), p4: f({ required: true }), p5: f({ required: true }),
      opt: none,
    };
    const g = buildGuide(qs, facts);
    expect(g.nextId).toBe('title');
    expect(g.counts).toEqual({ answered: 0, toCheck: 2, needed: 5 });
  });
  it('an optional question is never Next', () => {
    const g = buildGuide([q('o'), q('r')], { o: none, r: f({ required: true }) });
    expect(g.nextId).toBe('r');
    expect(buildGuide([q('o')], { o: none }).nextId).toBeUndefined();
  });
  it('a reveal adds a needed question under its parent and counts honestly', () => {
    const kid = q('kid', { visibleWhen: { answered: { answer: 'a' } } } as Partial<Question>);
    const g = buildGuide([q('a'), q('b'), kid], { a: f({ answered: true, required: true }), b: none, kid: f({ required: true }) });
    expect(g.items.map((i) => i.id)).toEqual(['a', 'kid', 'b']);
    expect(g.nextId).toBe('kid');
    expect(g.counts).toEqual({ answered: 1, toCheck: 0, needed: 1 });
  });
  it('an invalid answer is Next and counts as needing an answer', () => {
    const g = buildGuide([q('a'), q('b')], { a: f({ answered: true, invalid: true, required: true }), b: f({ answered: true }) });
    expect(g.nextId).toBe('a');
    expect(g.items[0]?.status).toBe('needsFix');
    expect(g.counts).toEqual({ answered: 1, toCheck: 0, needed: 1 });
  });
  it('all answered: no Next, none needed, everything foldable', () => {
    const g = buildGuide([q('a'), q('b')], { a: f({ answered: true }), b: f({ answered: true }) });
    expect(g.nextId).toBeUndefined();
    expect(g.counts).toEqual({ answered: 2, toCheck: 0, needed: 0 });
    expect(g.allDone).toBe(true);
  });
  it('is not allDone with an optional empty question? yes it is, optional never blocks', () => {
    expect(buildGuide([q('a'), q('o')], { a: f({ answered: true }), o: none }).allDone).toBe(true);
    expect(buildGuide([], {}).allDone).toBe(false);
  });
  it('a missing facts entry is treated as empty and optional', () => {
    expect(buildGuide([q('a')], {}).items[0]?.status).toBe('optional');
  });
});

describe('what may fold, and when (R5, R6)', () => {
  const g = buildGuide(
    [q('a'), q('b'), q('c'), q('d')],
    { a: f({ answered: true }), b: f({ answered: true, suggestion: true }), c: f({ answered: true, invalid: true }), d: f({ required: true }) },
  );
  it('only an answered, valid question without a suggestion may fold', () => {
    expect(g.items.map((i) => canFold(i.status))).toEqual([true, false, false, false]);
  });
  it('a settle folds every foldable question', () => {
    expect([...settleFolds(new Set(), g, { cursorInList: false })]).toEqual(['a']);
  });
  it('a settle while the cursor is in the list changes nothing', () => {
    const before = new Set<string>();
    expect(settleFolds(before, g, { cursorInList: true })).toBe(before);
  });
  it('Go to next settles even with the cursor in the list', () => {
    expect([...settleFolds(new Set(), g, { cursorInList: true, goToNext: true })]).toEqual(['a']);
  });
  it('Change unfolds one question and leaves the others', () => {
    expect([...unfold(new Set(['a', 'x']), 'a')]).toEqual(['x']);
  });
  it('a settle keeps a Change-unfolded question open only until the next settle (it folds again)', () => {
    const open = unfold(new Set(['a']), 'a');
    expect([...settleFolds(open, g, { cursorInList: false })]).toEqual(['a']);
  });
  it('a folded question that stops being foldable (emptied, suggestion) is shown open without a settle', () => {
    const later = buildGuide([q('a')], { a: f({ required: true }) });
    expect(settleFolds(new Set(['a']), later, { cursorInList: true }).has('a')).toBe(true);
  });
});

describe('the guided pieces hold no question id literal', () => {
  const FILES = [
    'src/components/layouts/guide.ts',
    'src/components/layouts/GuidedLayout.tsx',
    'src/components/layouts/AppFoldedAnswer.tsx',
    'src/components/layout/AppTwoPane.tsx',
    'src/components/submission/AppSendBar.tsx',
    'src/components/submission/AppDraftHint.tsx',
  ];
  it.each(FILES)('%s has no dotted id-like string literal and no seed id', (file) => {
    const src = readFileSync(resolve(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(src).not.toMatch(/['"`][a-z][A-Za-z0-9]*\.[a-z][A-Za-z0-9.]*['"`]/);
    expect(src).not.toMatch(/basics|strat\.|narrative|NARRATIVE/);
  });
});
