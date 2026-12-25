/** The editor's list of unsaved edits: replayed in order, replaced by newer edits of the same item, never lost silently. */
import type { DraftView } from '@intake/shared/api/admin';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AxiosError } from 'axios';
import { api } from '../../services/api.ts';
import { adminService } from '../../services/adminService.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import { useDraftEditor } from './useDraftEditor.ts';

let fake: FakeAdminApi;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
});
afterEach(() => fake.uninstall());

async function open() {
  const initial: DraftView = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { ...renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper }), client };
}
const label = (id: string, label: string) => ({ op: 'update', collection: 'question', id, set: { label } }) as const;
const labelOf = (id: string): string | undefined => fake.draftOf().definition.questions.find((q) => q.id === id)?.label;
const idle = () => new Promise((r) => setTimeout(r, 50));

function isEditTo(c: { url?: string; data?: string }, id: string): boolean {
  return /draft\/edits$/.test(c.url ?? '') && String(c.data ?? '').includes(`"${id}"`);
}

describe('unsaved edits', () => {
  it('two failed edits are both replayed by Try again, and the line stays Not saved until then', async () => {
    const { result } = await open();
    fake.failEdits = 2;
    await act(async () => { await result.current.send(label('q.size', 'A')); await result.current.send(label('q.cost', 'B')); });
    expect(result.current.status).toEqual({ kind: 'failed' });
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.status?.kind).toBe('saved'));
    expect([labelOf('q.size'), labelOf('q.cost')]).toEqual(['A', 'B']);
  });

  it('a newer saved edit of the same item is not put back by Try again', async () => {
    const { result } = await open();
    fake.failEdits = 1;
    await act(async () => { await result.current.send(label('q.size', 'OLD')); });
    expect(result.current.status).toEqual({ kind: 'failed' });
    await act(async () => { await result.current.send(label('q.size', 'NEW')); });
    expect(labelOf('q.size')).toBe('NEW');
    expect(result.current.status?.kind).toBe('saved');
    act(() => result.current.retry());
    await idle();
    expect(labelOf('q.size')).toBe('NEW');
  });

  it('a rename made while the add was failing is kept: the add goes out with the new name', async () => {
    const { result } = await open();
    const base = fake.draftOf().definition.questions.find((q) => q.id === 'q.size') as Question;
    fake.failEdits = 1;
    await act(async () => {
      void result.current.send({ op: 'add', collection: 'question', item: { ...base, id: 'q.new', label: 'Old name' } });
      await result.current.send(label('q.new', 'New name'));
    });
    await waitFor(() => expect(labelOf('q.new')).toBe('New name'));
    expect(result.current.status?.kind).toBe('saved');
    expect(result.current.problem).toBeNull();
  });

  it('an edit that cannot be replayed on Try again is named and kept, and the line does not claim Saved', async () => {
    const { result } = await open();
    const base = fake.draftOf().definition.questions.find((q) => q.id === 'q.size') as Question;
    fake.failEdits = 2;
    await act(async () => {
      await result.current.send({ op: 'add', collection: 'question', item: { ...base, id: 'q.new', label: 'Mine' } });
      await result.current.send(label('q.cost', 'B'));
    });
    fake.otherAdminEdit({ op: 'add', collection: 'question', item: { ...base, id: 'q.new', label: 'Theirs' } });
    act(() => result.current.retry());
    await waitFor(() => expect(labelOf('q.cost')).toBe('B'));
    await waitFor(() => expect(result.current.conflict?.message).toMatch(/changed .* while you were working|no longer applies/));
    expect(result.current.status?.kind).not.toBe('saved');
    expect(result.current.status?.kind).not.toBe('failed');
    expect(labelOf('q.new')).toBe('Theirs');
  });

  it('every conflict is kept: they show one after the other', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.size', 'Theirs 1'));
    fake.otherAdminEdit(label('q.cost', 'Theirs 2'));
    await act(async () => { await result.current.send({ ...label('q.size', 'M1') }); await result.current.send(label('q.cost', 'M2')); });
    expect(result.current.conflictsWaiting).toBe(2);
    const first = result.current.conflict?.entity;
    act(() => result.current.dismissConflict());
    expect(result.current.conflictsWaiting).toBe(1);
    expect(result.current.conflict?.entity).not.toBe(first);
  });

  describe('with a conflict on one item and a failed edit on another', () => {
    async function setup() {
      const hook = await open();
      fake.failEdits = 1;
      await act(async () => { await hook.result.current.send(label('q.cost', 'Cost mine')); });
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      await act(async () => { await hook.result.current.send(label('q.size', 'Size mine')); });
      expect(hook.result.current.conflict).not.toBeNull();
      expect(hook.result.current.status).toEqual({ kind: 'failed' });
      return hook;
    }
    it('See theirs keeps the failed edit of the other item', async () => {
      const { result } = await setup();
      await act(async () => { await result.current.seeTheirs(); });
      expect(result.current.status).toEqual({ kind: 'failed' });
      act(() => result.current.retry());
      await waitFor(() => expect(labelOf('q.cost')).toBe('Cost mine'));
      expect(labelOf('q.size')).toBe('Theirs');
    });
    it('Reapply mine saves mine and keeps the failed edit of the other item', async () => {
      const { result } = await setup();
      await act(async () => { await result.current.reapplyMine(); });
      expect(labelOf('q.size')).toBe('Size mine');
      expect(result.current.status).toEqual({ kind: 'failed' });
    });
    it('Discard (adopt) clears the failed edit and the conflict', async () => {
      const { result } = await setup();
      const server = (await adminService.getDraft('innovation')).draft!;
      act(() => result.current.adopt(server));
      expect(result.current.status).toBeNull();
      expect(result.current.conflict).toBeNull();
      act(() => result.current.retry());
      await idle();
      expect(labelOf('q.cost')).not.toBe('Cost mine');
    });
  });

  describe('replay is safe against races and other administrators', () => {
    /** Wrap the fake: `hook` may delay or fail a request; it returns a promise to answer in its place, or undefined to pass through. */
    function wrap(hook: (c: { url?: string; method?: string }, real: (c: never) => Promise<unknown>) => Promise<unknown> | undefined): void {
      const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
      api.defaults.adapter = ((c: { url?: string; method?: string }) => hook(c, real) ?? real(c as never)) as never;
    }
    const isEdit = (c: { url?: string }) => /draft\/edits$/.test(c.url ?? '');
    const isDraftRead = (c: { url?: string; method?: string }) => c.method === 'get' && /draft$/.test(c.url ?? '');

    it('an edit of the same item made while Try again is reading is not overwritten by the older one', async () => {
      const { result } = await open();
      fake.failEdits = 1;
      await act(async () => { await result.current.send(label('q.size', 'OLD')); });
      wrap((c, real) => (isDraftRead(c) ? new Promise((r) => setTimeout(r, 150)).then(() => real(c as never)) : undefined));
      act(() => result.current.retry());
      await act(async () => { await result.current.send(label('q.size', 'NEW')); });
      await idle();
      await new Promise((r) => setTimeout(r, 300));
      expect(labelOf('q.size')).toBe('NEW');
    });

    it('Try again does not overwrite another administrator\'s change to the same item: it becomes a conflict', async () => {
      const { result } = await open();
      fake.failEdits = 1;
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      act(() => result.current.retry());
      await waitFor(() => expect(result.current.conflict?.entity).toBe('question:q.size'));
      expect(labelOf('q.size')).toBe('Theirs');
      expect(result.current.status?.kind).not.toBe('failed');
    });

    it('a newer edit folded into a failed one keeps the older base, so their change in between is a conflict', async () => {
      const { result } = await open();
      fake.failEdits = 1;
      await act(async () => { await result.current.send(label('q.size', 'OLD')); });
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      await act(async () => { await result.current.send(label('q.cost', 'Moves the revision on')); });
      await act(async () => { await result.current.send(label('q.size', 'NEW')); });
      expect(result.current.conflict).not.toBeNull();
      expect(labelOf('q.size')).toBe('Theirs');
    });

    it('Reapply mine uses the newest base: it is the person\'s choice', async () => {
      const { result } = await open();
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      expect(result.current.conflict).not.toBeNull();
      await act(async () => { await result.current.reapplyMine(); });
      expect(labelOf('q.size')).toBe('Mine');
    });

    it('a lost reply: the edit was saved, so Try again drops it instead of sending it twice', async () => {
      const { result } = await open();
      let lost = true;
      wrap((c, real) => {
        if (lost && isEdit(c)) {
          lost = false;
          return real(c as never).then(() => { throw new AxiosError('Network Error', 'ERR_NETWORK', c as never); });
        }
        return undefined;
      });
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      expect(result.current.status).toEqual({ kind: 'failed' });
      const sent = fake.edits().length;
      act(() => result.current.retry());
      await waitFor(() => expect(result.current.status?.kind).not.toBe('failed'));
      await idle();
      expect(fake.edits().length).toBe(sent);
      expect(labelOf('q.size')).toBe('Mine');
    });

    it('a 401 (sign-in ended) keeps the edit for Try again after signing in', async () => {
      const { result } = await open();
      let once = true;
      wrap((c) => {
        if (once && isEdit(c)) {
          once = false;
          return Promise.reject(new AxiosError('Unauthorized', '401', c as never, {}, { data: { error: { code: 'UNAUTHENTICATED', message: 'Sign in again.' } }, status: 401, statusText: '', headers: {}, config: c as never }));
        }
        return undefined;
      });
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      expect(result.current.status).toEqual({ kind: 'failed' });
      expect(result.current.problem).toBeNull();
      act(() => result.current.retry());
      await waitFor(() => expect(labelOf('q.size')).toBe('Mine'));
    });

    it('R6: a draft read that comes back older than a save made meanwhile is not put back on screen', async () => {
      const { result } = await open();
      fake.failEdits = 1;
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      wrap((c, real) => (isDraftRead(c) ? real(c as never).then(async (r) => { await new Promise((x) => setTimeout(x, 150)); return r; }) : undefined));
      act(() => result.current.retry());
      await new Promise((r) => setTimeout(r, 40));
      await act(async () => { await result.current.send(label('q.cost', 'Saved meanwhile')); });
      await new Promise((r) => setTimeout(r, 400));
      expect(result.current.definition.questions.find((q) => q.id === 'q.cost')?.label).toBe('Saved meanwhile');
      expect(result.current.revision).toBe(fake.draftOf().revision);
      await act(async () => { await result.current.send(label('q.cost', 'Next')); });
      expect(result.current.conflict?.entity).toBe('question:q.size'); // theirs, from the retry; nothing about the cost
      expect(labelOf('q.cost')).toBe('Next');
    });

    it('R7: your own newer edit of the item (another window) with different values is a conflict to choose', async () => {
      const { result } = await open();
      fake.failEdits = 1;
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      fake.otherAdminEdit(label('q.size', 'From the other window'), 'Ada Park');
      act(() => result.current.retry());
      await waitFor(() => expect(result.current.conflict?.entity).toBe('question:q.size'));
      expect(result.current.conflict?.message).toMatch(/You changed .* in another window/);
      expect(labelOf('q.size')).toBe('From the other window');
    });

    it('R8: a second quick edit keeps what its own item looked like when it was made, if the first reply shows someone else changed it', async () => {
      const { result } = await open();
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      await act(async () => {
        void result.current.send(label('q.cost', 'Cost first'));
        await result.current.send(label('q.size', 'Mine'));
      });
      expect(labelOf('q.size')).toBe('Theirs');
      expect(result.current.conflict?.entity).toBe('question:q.size');
    });

    it('R12: a removal whose reply was lost is recognised as done, not reported as not applying', async () => {
      const { result } = await open();
      let lost = true;
      wrap((c, real) => {
        if (lost && isEdit(c)) {
          lost = false;
          return real(c as never).then(() => { throw new AxiosError('Network Error', 'ERR_NETWORK', c as never); });
        }
        return undefined;
      });
      await act(async () => { await result.current.send({ op: 'remove', collection: 'question', id: 'q.size' }); });
      expect(labelOf('q.size')).toBeUndefined();
      expect(result.current.status).toEqual({ kind: 'failed' });
      act(() => result.current.retry());
      await new Promise((r) => setTimeout(r, 300));
      expect(result.current.conflict).toBeNull();
      expect(result.current.status).toBeNull();
    });

    it('R12: Reapply mine says so when the read fails, and keeps the change waiting', async () => {
      const { result } = await open();
      fake.otherAdminEdit(label('q.size', 'Theirs'));
      await act(async () => { await result.current.send(label('q.size', 'Mine')); });
      expect(result.current.conflict).not.toBeNull();
      wrap((c) => (isDraftRead(c) ? Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', c as never)) : undefined));
      await act(async () => { await result.current.reapplyMine(); });
      expect(result.current.problem).toMatch(/could not read the latest draft/);
      expect(result.current.conflict).not.toBeNull();
    });
  });
});

describe('round 3: judged against the item as the person saw it', () => {
  const viewIds = (): string[] => fake.draftOf().definition.views.find((v) => v.id === 'v2')!.questionIds;
  const reorder = (ids: string[]) => ({ op: 'viewReorderQuestions', viewId: 'v2', questionIds: ids }) as const;

  it('S1: after a failed save, removing the same item and Try again finishes both with no false conflict', async () => {
    const { result } = await open();
    fake.failEdits = 1;
    await act(async () => { await result.current.send(label('q.notes', 'Changed')); });
    await act(async () => { await result.current.send({ op: 'remove', collection: 'question', id: 'q.notes' }); });
    act(() => result.current.retry());
    await new Promise((r) => setTimeout(r, 400));
    expect(result.current.conflict).toBeNull();
    expect(result.current.status?.kind).toBe('saved');
    expect(labelOf('q.notes')).toBeUndefined();
  });

  it('S1: after a failed save, reordering the same view again and Try again finishes both', async () => {
    const { result } = await open();
    const ids = [...viewIds()];
    const a = [...ids];
    [a[a.length - 1], a[a.length - 2]] = [a[a.length - 2]!, a[a.length - 1]!];
    const b = [...a].reverse();
    fake.failEdits = 1;
    await act(async () => { await result.current.send(reorder(a)); });
    await act(async () => { await result.current.send(reorder(b)); });
    act(() => result.current.retry());
    await new Promise((r) => setTimeout(r, 400));
    expect(result.current.conflict).toBeNull();
    expect(result.current.status?.kind).toBe('saved');
    expect(viewIds()).toEqual(b);
  });

  it('S2: a quick edit made after a reply that reports someone else\'s change is still a conflict', async () => {
    const { result } = await open();
    const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string; data?: string }) => (isEditTo(c, 'q.size') ? new Promise((r) => setTimeout(r, 120)).then(() => real(c as never)) : real(c as never))) as never;
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => {
      const first = result.current.send(label('q.cost', 'Cost first'));
      const second = result.current.send(label('q.size', 'Second'));
      await first; // its reply reports their change to q.size; the screen still shows the old text (the second is on its way)
      const third = result.current.send(label('q.size', 'Third'));
      await Promise.all([second, third]);
    });
    expect(labelOf('q.size')).toBe('Theirs');
    expect(result.current.conflict?.entity).toBe('question:q.size');
  });

  it('S4: a conflict with your own earlier change says "You", not your name as if someone else', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.size', 'From another window'), 'Ada Park');
    await act(async () => { await result.current.send(label('q.size', 'Mine')); });
    expect(result.current.conflict?.message).toMatch(/^You changed/);
  });
});

describe('an edit sent after a reply arrived and before React has drawn it', () => {
  /** Runs `run` once in that gap: the first time the draft in the cache is replaced and `ready` says so. */
  const inTheGap = (client: QueryClient, ready: () => boolean, run: () => void): { ran: () => boolean; stop: () => void } => {
    let done = false;
    const stop = client.getQueryCache().subscribe(() => {
      if (done || !ready()) return;
      done = true;
      queueMicrotask(run);
    });
    return { ran: () => done, stop };
  };
  const costOnScreen = (r: { current: ReturnType<typeof useDraftEditor> }) => r.current.definition.questions.find((q) => q.id === 'q.cost')?.label;

  it('is judged against the text still on screen: a change by someone else in that reply is a conflict, never overwritten', async () => {
    const { result, client } = await open();
    fake.failEdits = 1;
    await act(async () => { await result.current.send(label('q.size', 'Mine')); });
    fake.otherAdminEdit(label('q.cost', 'BEA'), 'Bea Lin');
    let seen: string | undefined;
    let sent: Promise<boolean> | undefined;
    const gap = inTheGap(client, () => true, () => {
      seen = costOnScreen(result);
      sent = result.current.send(label('q.cost', 'MINE'));
    });
    result.current.retry(); // reads the newest draft, which holds Bea's text
    await waitFor(() => expect(sent).toBeDefined());
    gap.stop();
    await act(async () => { await sent; });
    expect(seen).toBe('What will it cost?'); // Bea's text was not drawn yet
    expect(labelOf('q.cost')).toBe('BEA');
    expect(result.current.conflict?.message).toMatch(/^Bea Lin changed/);
  });

  it('two quick edits of the same item by the same person are never a conflict with themselves', async () => {
    const { result, client } = await open();
    let second: Promise<boolean> | undefined;
    const gap = inTheGap(client, () => labelOf('q.cost') === 'First', () => {
      second = result.current.send(label('q.cost', 'Second'));
    });
    const first = result.current.send(label('q.cost', 'First'));
    await waitFor(() => expect(second).toBeDefined());
    gap.stop();
    await act(async () => { await Promise.all([first, second]); });
    expect(await second).toBe(true);
    expect(labelOf('q.cost')).toBe('Second');
    expect(result.current.conflict).toBeNull();
    expect(result.current.status?.kind).toBe('saved');
  });

  it('an edit made while another is on its way keeps its own item\'s revision, though the first reply brings a newer one', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.cost', 'BEA'), 'Bea Lin');
    await act(async () => { await Promise.all([result.current.send(label('q.size', 'Mine')), result.current.send(label('q.cost', 'MINE'))]); });
    expect([labelOf('q.size'), labelOf('q.cost')]).toEqual(['Mine', 'BEA']);
    expect(result.current.conflict?.message).toMatch(/^Bea Lin changed/);
  });
});

it('Try again ends as Saved when it sends one edit and finds that the last one was already kept (only its reply was lost)', async () => {
  const { result } = await open();
  fake.failEdits = 1;
  await act(async () => { await result.current.send(label('q.size', 'A')); });
  const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
  api.defaults.adapter = ((c: { url?: string; data?: string }) =>
    isEditTo(c, 'q.cost') ? real(c as never).then(() => { throw new AxiosError('Network Error', 'ERR_NETWORK', c as never); }) : real(c as never)) as never;
  await act(async () => { await result.current.send(label('q.cost', 'B')); });
  expect(result.current.status).toEqual({ kind: 'failed' });
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.status?.kind).toBe('saved'));
  expect([labelOf('q.size'), labelOf('q.cost')]).toEqual(['A', 'B']);
});

/** A small seeded generator, so a failing run can be repeated. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('random sequences: two administrators, edits, removals, reorders, failed and lost replies', () => {
  const SEEDS = Array.from({ length: Number(process.env['SEEDS'] ?? 40) }, (_, i) => i + 1);
  it.each(SEEDS)('seed %i: nothing foreign is overwritten unseen, no conflict names only you, and the editor ends settled', async (seed) => {
    const rand = rng(seed);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
    const { result } = await open();
    const items = ['q.size', 'q.cost', 'q.notes'];
    const violations: string[] = [];
    const screenAtSend = new Map<string, string | undefined>();
    const explicit = new Set<string>();
    let lostNext = false;
    const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string; data?: string }) => {
      if (/draft\/edits$/.test(c.url ?? '')) {
        const body = JSON.parse(String(c.data)) as { baseRevision: number; edit: { op: string; id?: string; set?: { label?: string } } };
        const value = body.edit.set?.label;
        if (body.edit.op === 'update' && value !== undefined && !explicit.has(value) && fake.failEdits === 0) {
          const d = fake.draftOf();
          const entry = d.entityRevs[`question:${body.edit.id}`];
          const now = d.definition.questions.find((q) => q.id === body.edit.id)?.label;
          if (entry && entry.by === 'Bea Lin' && entry.rev <= body.baseRevision && now !== screenAtSend.get(value)) violations.push(`${value} overwrote ${now} (screen showed ${screenAtSend.get(value)})`);
        }
        if (lostNext) {
          lostNext = false;
          return real(c as never).then(() => { throw new AxiosError('Network Error', 'ERR_NETWORK', c as never); });
        }
      }
      return real(c as never);
    }) as never;

    const live: Promise<unknown>[] = [];
    let n = 0;
    const mine = async (quick: boolean): Promise<void> => {
      const id = pick(items);
      if (!result.current.definition.questions.some((q) => q.id === id)) return;
      const value = `M${(n += 1)}`;
      screenAtSend.set(value, result.current.definition.questions.find((q) => q.id === id)?.label);
      const p = result.current.send(label(id, value));
      if (quick) live.push(p);
      else await act(async () => { await p; });
    };
    const answerConflict = async (): Promise<void> => {
      const c = result.current.conflict;
      if (!c) return;
      expect(c.message.startsWith('You changed') || c.message.startsWith('Ada Park')).toBe(false);
      const choice = pick(['dismiss', 'theirs', 'mine']);
      if (choice === 'mine') {
        const v = (c.mine as { set?: { label?: string } }).set?.label;
        if (v) explicit.add(v);
        await act(async () => { await result.current.reapplyMine(); });
      } else if (choice === 'theirs') await act(async () => { await result.current.seeTheirs(); });
      else act(() => result.current.dismissConflict());
    };

    for (let step = 0; step < 14; step += 1) {
      const op = Math.floor(rand() * 10);
      if (op <= 1) await mine(false);
      else if (op === 2) await mine(true);
      else if (op === 3) {
        const id = pick(items);
        if (fake.draftOf().definition.questions.some((q) => q.id === id)) fake.otherAdminEdit(label(id, `B${(n += 1)}`));
      } else if (op === 4) fake.failEdits = 1;
      else if (op === 5) lostNext = true;
      else if (op === 6) {
        if (result.current.definition.questions.some((q) => q.id === 'q.notes')) await act(async () => { await result.current.send({ op: 'remove', collection: 'question', id: 'q.notes' }); });
      } else if (op === 7) {
        const ids = [...(result.current.definition.views.find((v) => v.id === 'v2')?.questionIds ?? [])];
        if (ids.length > 1) {
          const i = Math.floor(rand() * (ids.length - 1));
          [ids[i], ids[i + 1]] = [ids[i + 1]!, ids[i]!];
          await act(async () => { await result.current.send({ op: 'viewReorderQuestions', viewId: 'v2', questionIds: ids }); });
        }
      } else if (op === 8) act(() => result.current.retry());
      else await answerConflict();
      await new Promise((r) => setTimeout(r, 15));
    }
    await act(async () => { await Promise.all(live); });

    // The network works now: answer every conflict and try again until nothing is left.
    fake.failEdits = 0;
    lostNext = false;
    for (let round = 0; round < 12; round += 1) {
      await new Promise((r) => setTimeout(r, 60));
      if (result.current.conflict) {
        expect(result.current.conflict.message.startsWith('You changed') || result.current.conflict.message.startsWith('Ada Park')).toBe(false);
        act(() => result.current.dismissConflict());
        continue;
      }
      if (result.current.status?.kind === 'failed') {
        act(() => result.current.retry());
        continue;
      }
      if (result.current.status?.kind === 'saving') continue;
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
    expect(violations).toEqual([]);
    expect(result.current.conflict).toBeNull();
    expect(result.current.status?.kind).not.toBe('failed');
    expect(result.current.status?.kind).not.toBe('saving');
  });
});

describe('Reapply mine while another save of ours is still on its way', () => {
  it('reads the newest draft after that save, so a second change by someone else does not make the reapply conflict again', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.size', 'Theirs 1'));
    await act(async () => { await result.current.send(label('q.size', 'Size mine')); });
    expect(result.current.conflict).not.toBeNull();
    // the reply to a save of another item is slow, and meanwhile the same administrator changes q.size again
    const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string; data?: string }) => (isEditTo(c, 'q.cost') ? new Promise((r) => setTimeout(r, 150)).then(() => real(c as never)) : real(c as never))) as never;
    let slow: Promise<boolean> = Promise.resolve(false);
    act(() => { slow = result.current.send(label('q.cost', 'Cost mine')); });
    fake.otherAdminEdit(label('q.size', 'Theirs 2'));
    await act(async () => { await result.current.reapplyMine(); await slow; });
    await waitFor(() => expect(labelOf('q.size')).toBe('Size mine'));
    expect(labelOf('q.cost')).toBe('Cost mine');
    expect(result.current.conflict).toBeNull();
  });
});

describe('A second change to the same item while its conflict waits (H2)', () => {
  const help = (id: string, help: string) => ({ op: 'update', collection: 'question', id, set: { help } }) as const;
  const helpOf = (id: string): string | undefined => fake.draftOf().definition.questions.find((q) => q.id === id)?.help;
  async function conflicted() {
    const hook = await open();
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => { await hook.result.current.send(label('q.size', 'Size mine')); });
    expect(hook.result.current.conflict).not.toBeNull();
    return hook;
  }

  it('keeps the first change waiting, adds the second to it, and shows the second on screen', async () => {
    const { result } = await conflicted();
    await act(async () => { await result.current.send(help('q.size', 'Help mine')); });
    expect(result.current.conflict?.mine).toMatchObject({ op: 'update', set: { label: 'Size mine', help: 'Help mine' } });
    expect(result.current.conflictsWaiting).toBe(1);
    const q = result.current.definition.questions.find((x) => x.id === 'q.size');
    expect(q?.help).toBe('Help mine'); // the first words stay in the bar, as before; the box shows theirs
    expect(labelOf('q.size')).toBe('Theirs'); // nothing was sent over their change
    expect(helpOf('q.size')).not.toBe('Help mine');
  });

  it('Reapply mine sends both on top of the newest version, and their other fields stay', async () => {
    const { result } = await conflicted();
    fake.otherAdminEdit(help('q.size', 'Their help')); // later, they also change a field I did not touch yet
    await act(async () => { await result.current.send({ op: 'update', collection: 'question', id: 'q.size', set: { caption: 'Cap mine' } }); });
    await act(async () => { await result.current.reapplyMine(); });
    const q = fake.draftOf().definition.questions.find((x) => x.id === 'q.size');
    expect([q?.label, q?.caption, q?.help]).toEqual(['Size mine', 'Cap mine', 'Their help']);
    expect(result.current.conflict).toBeNull();
  });

  it('Keep theirs gives up both, and the boxes show theirs', async () => {
    const { result } = await conflicted();
    await act(async () => { await result.current.send(help('q.size', 'Help mine')); });
    act(() => result.current.dismissConflict());
    await act(async () => { await result.current.seeTheirs(); });
    expect(result.current.conflict).toBeNull();
    expect(labelOf('q.size')).toBe('Theirs');
  });
});

describe('A change that cannot be folded into the waiting conflict waits behind it (H2 follow-up)', () => {
  const required = (id: string, r: boolean) => ({ op: 'setRequired', questionId: id, required: r }) as const;
  const requiredOf = (id: string) => fake.draftOf().definition.questions.find((x) => x.id === id)?.required;
  const labelEdit = label;

  it('text conflict, then Required switched: both wait, the control shows the change, Reapply mine saves both', async () => {
    const { result } = await open();
    const before = requiredOf('q.size');
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => { await result.current.send(label('q.size', 'Size mine')); });
    let ok = false;
    await act(async () => { ok = await result.current.send(required('q.size', before !== true)); });
    expect(ok).toBe(true);
    expect(result.current.problem).toBeNull();
    expect(result.current.conflict?.also).toEqual([required('q.size', before !== true)]);
    expect(result.current.definition.questions.find((x) => x.id === 'q.size')?.required).toBe(before !== true);
    expect(requiredOf('q.size')).toBe(before); // nothing sent over theirs
    await act(async () => { await result.current.reapplyMine(); });
    expect([labelOf('q.size'), requiredOf('q.size')]).toEqual(['Size mine', before !== true]);
    expect(result.current.conflict).toBeNull();
  });

  it('Required conflict, then text typed in a box of the same question: both are saved by Reapply mine', async () => {
    const { result } = await open();
    const before = requiredOf('q.size');
    fake.otherAdminEdit(required('q.size', before !== true));
    await act(async () => { await result.current.send(required('q.size', before === true ? false : true)); });
    expect(result.current.conflict).not.toBeNull();
    let ok = false;
    await act(async () => { ok = await result.current.send(labelEdit('q.size', 'Size mine')); });
    expect(ok).toBe(true);
    expect(result.current.definition.questions.find((x) => x.id === 'q.size')?.label).toBe('Size mine');
    await act(async () => { await result.current.reapplyMine(); });
    expect(labelOf('q.size')).toBe('Size mine');
    expect(requiredOf('q.size')).toBe(before === true ? false : true);
  });

  it('text conflict, then the question removed: the removal waits, Reapply mine removes it', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => { await result.current.send(label('q.size', 'Size mine')); });
    await act(async () => { await result.current.send({ op: 'remove', collection: 'question', id: 'q.size' }); });
    expect(result.current.conflict?.mine).toMatchObject({ op: 'remove' });
    expect(labelOf('q.size')).toBe('Theirs');
    await act(async () => { await result.current.reapplyMine(); });
    expect(labelOf('q.size')).toBeUndefined();
    expect(result.current.conflict).toBeNull();
  });

  it('a removal waiting, then text typed: it is refused with the reason, and nothing is lost silently', async () => {
    const { result } = await open();
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => { await result.current.send({ op: 'remove', collection: 'question', id: 'q.size' }); });
    let ok = true;
    await act(async () => { ok = await result.current.send(label('q.size', 'Size mine')); });
    expect(ok).toBe(false);
    expect(result.current.problem).toMatch(/waiting to be removed.*Reapply mine.*Keep theirs/);
    expect(result.current.conflict).not.toBeNull();
  });

  it('Keep theirs gives up every change that waits on the item', async () => {
    const { result } = await open();
    const before = requiredOf('q.size');
    fake.otherAdminEdit(label('q.size', 'Theirs'));
    await act(async () => { await result.current.send(label('q.size', 'Size mine')); });
    await act(async () => { await result.current.send(required('q.size', before !== true)); });
    act(() => result.current.dismissConflict());
    expect(result.current.conflict).toBeNull();
    expect(result.current.conflictsWaiting).toBe(0);
  });
});

