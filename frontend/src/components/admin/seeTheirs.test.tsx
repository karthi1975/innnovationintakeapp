/** "See theirs" counts as told only what it put on screen, and the bar says only what is true of it. */
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { adminService } from '../../services/adminService.ts';
import { api } from '../../services/api.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ConflictBar } from './ConflictBar.tsx';
import type { EditConflict } from './draftEditor.ts';
import { useDraftEditor } from './useDraftEditor.ts';

let fake: FakeAdminApi;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
});
afterEach(() => fake.uninstall());

type Call = { url?: string; data?: string };
const update = (set: Partial<Question>, id = 'q.size') => ({ op: 'update', collection: 'question', id, set }) as DefinitionEdit;
const saved = (id = 'q.size') => fake.draftOf().definition.questions.find((q) => q.id === id);
const pause = () => act(async () => void (await new Promise((done) => setTimeout(done, 30))));

/** A conflict on the wording of q.size: theirs is "Theirs 1", mine is "Mine". */
async function conflicted() {
  const initial = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper });
  fake.otherAdminEdit(update({ label: 'Theirs 1' }));
  await act(async () => void (await result.current.send(update({ label: 'Mine' }))));
  expect(result.current.conflict).not.toBeNull();
  return { result, shown: () => result.current.definition.questions.find((q) => q.id === 'q.size')?.label };
}
/** The next call that fits is answered by the server at once, and its answer is held until it is let go. */
function holdAnswer(fits: (c: Call) => boolean): () => void {
  const real = api.defaults.adapter as unknown as (c: Call) => Promise<unknown>;
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  let held = false;
  api.defaults.adapter = (async (c: Call) => {
    const mine = !held && fits(c);
    if (mine) held = true;
    const res = await real(c);
    if (mine) await gate;
    return res;
  }) as never;
  return release;
}
const wordsOf = (conflict: EditConflict): string => {
  const nothing = () => Promise.resolve();
  const { unmount } = renderWithProviders(<ConflictBar definition={{} as never} conflict={conflict} onSeeTheirs={nothing} onReapply={nothing} onDismiss={nothing} />);
  const words = screen.getByRole('alert').textContent ?? '';
  unmount();
  return words;
};

it('an old read that arrives after a save of mine: a newer change of theirs is shown before it counts as told', async () => {
  const { result, shown } = await conflicted();
  const readArrives = holdAnswer((c) => /\/draft$/.test(c.url ?? ''));
  let seen: Promise<unknown> = Promise.resolve();
  act(() => void (seen = result.current.seeTheirs()));
  await pause();
  fake.otherAdminEdit(update({ label: 'Theirs 2' }));
  const secondArrives = holdAnswer((c) => /edits$/.test(c.url ?? '') && String(c.data).includes('Second'));
  const sent: Promise<unknown>[] = [];
  act(() => void sent.push(result.current.send(update({ label: 'First' }, 'q.cost')), result.current.send(update({ label: 'Second' }, 'q.cost'))));
  await pause();
  readArrives();
  await pause();
  // The second save has no answer yet: nothing may say that theirs is on screen while the old text is.
  expect(result.current.conflict?.theirsShown === true && shown() !== 'Theirs 2').toBe(false);
  secondArrives();
  await act(async () => void (await Promise.all([seen, ...sent])));
  expect([result.current.conflict?.theirsShown, shown()]).toEqual([true, 'Theirs 2']);
  fake.otherAdminEdit(update({ label: 'Theirs 3' }));
  await act(async () => void (await result.current.reapplyMine()));
  expect([saved()?.label, saved('q.cost')?.label]).toEqual(['Theirs 3', 'Second']);
  await act(async () => void (await result.current.reapplyMine()));
  expect(saved()?.label).toBe('Mine');
});

it('Reapply mine pressed while the second save has no answer does not go over the newer change', async () => {
  const { result } = await conflicted();
  const readArrives = holdAnswer((c) => /\/draft$/.test(c.url ?? ''));
  act(() => void result.current.seeTheirs());
  await pause();
  fake.otherAdminEdit(update({ label: 'Theirs 2' }));
  const secondArrives = holdAnswer((c) => /edits$/.test(c.url ?? '') && String(c.data).includes('Second'));
  act(() => void [result.current.send(update({ label: 'First' }, 'q.cost')), result.current.send(update({ label: 'Second' }, 'q.cost'))]);
  await pause();
  readArrives();
  await pause();
  let reapplied: Promise<unknown> = Promise.resolve();
  act(() => void (reapplied = result.current.reapplyMine()));
  secondArrives();
  await act(async () => void (await reapplied));
  await pause();
  expect(saved()?.label).toBe('Theirs 2');
  expect(result.current.conflict).not.toBeNull();
});

it('several people saving at once is not a change of the item: it is not saved, and Try again sends it', async () => {
  const { result } = await conflicted();
  const real = api.defaults.adapter as unknown as (c: Call) => Promise<unknown>;
  let busy = true;
  api.defaults.adapter = (async (c: Call) => {
    if (!busy || !/edits$/.test(c.url ?? '')) return real(c);
    busy = false;
    const error = { code: 'CONFLICT', message: 'The draft is being changed by several people at once. Try again.', entity: 'definition' };
    throw new AxiosError(error.message, '409', c as never, {}, { status: 409, data: { error } } as never);
  }) as never;
  await act(async () => void (await result.current.reapplyMine()));
  expect(result.current.conflict).toBeNull();
  expect([result.current.status?.kind, saved()?.label]).toEqual(['failed', 'Theirs 1']);
  act(() => result.current.retry());
  await waitFor(() => expect(saved()?.label).toBe('Mine'));
});

it('See theirs of an item they removed says that it is gone, not that it is on screen', async () => {
  const { result } = await conflicted();
  expect(wordsOf(result.current.conflict!)).toContain('was changed by someone else.');
  fake.otherAdminEdit({ op: 'remove', collection: 'question', id: 'q.size' });
  await act(async () => void (await result.current.seeTheirs()));
  const words = wordsOf(result.current.conflict!);
  expect(words).toContain('is not in the draft any more.');
  expect(words).not.toContain('You are looking at their version.');
});

/** Counts the reads of the draft, and runs `during` while each is on its way. After 20 it fails them, so a loop without an end ends the test. */
function countReads(during: (n: number) => Promise<unknown> | void = () => undefined): () => number {
  const real = api.defaults.adapter as unknown as (c: Call) => Promise<unknown>;
  let reads = 0;
  api.defaults.adapter = (async (c: Call) => {
    if (!/\/draft$/.test(c.url ?? '')) return real(c);
    reads += 1;
    if (reads > 20) throw new AxiosError('too many reads', 'ERR_NETWORK', c as never);
    const res = await real(c);
    await during(reads);
    return res;
  }) as never;
  return () => reads;
}
const NOT_READ = 'We could not read their version just now. Your change is still waiting: try again.';

it('a server whose revision fell below the page’s (its data was loaded again) is read once, and the new draft is what the person is told of', async () => {
  const { result } = await conflicted();
  await act(async () => void (await result.current.send(update({ label: 'Cost mine' }, 'q.cost'))));
  fake.openDraft('innovation');
  const reads = countReads();
  await act(async () => void (await result.current.seeTheirs()));
  expect(reads()).toBe(1);
  expect(result.current.problem).toBeNull();
  expect(result.current.revision).toBe(1);
  expect(result.current.conflict).toMatchObject({ news: 'draft', theirsShown: true, currentRevision: 1, message: 'The form was loaded again. You see the draft as it is now.' });
  await act(() => result.current.settled());
});

it('a server that does not say how a draft began: nothing is taken, and nothing counts as told', async () => {
  delete fake.draftOf().start;
  const { result } = await conflicted();
  const before = result.current.conflict;
  await act(async () => void (await result.current.send(update({ label: 'Cost mine' }, 'q.cost'))));
  delete fake.openDraft('innovation').start;
  await act(async () => void (await result.current.seeTheirs()));
  expect(result.current.problem).toBe(NOT_READ);
  expect(result.current.conflict).toEqual(before);
  expect(fake.edits().every((e) => !('draftId' in e))).toBe(true);
});

it('saves of mine that keep coming while it reads: three reads at most, then it says so', async () => {
  const { result } = await conflicted();
  const before = result.current.conflict;
  const reads = countReads((n) => result.current.send(update({ label: `Cost ${n}` }, 'q.cost')));
  await act(async () => void (await result.current.seeTheirs()));
  expect(reads()).toBe(3);
  expect(result.current.problem).toBe(NOT_READ);
  expect(result.current.conflict).toEqual(before);
});
