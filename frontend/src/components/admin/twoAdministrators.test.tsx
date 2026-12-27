/** Two administrators at once, in random but repeatable sequences: nothing foreign is overwritten unseen. */
import type { DraftView } from '@intake/shared/api/admin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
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
  // `anew`: the draft is also discarded (by the colleague, or by me in another window), its data is loaded again, and the server refuses edits outright.
  it.each(SEEDS.flatMap((seed) => [[seed, false] as const, [seed, true] as const]))('seed %i (anew: %s): nothing foreign is overwritten unseen, no conflict names only you, and the editor ends settled', async (seed, anew) => {
    const rand = rng(seed);
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
    const { result } = await open();
    const items = ['q.size', 'q.cost', 'q.notes'];
    const violations: string[] = [];
    const screenAtSend = new Map<string, string | undefined>();
    /** Words sent again by "Reapply mine", and, for each item, the words of theirs the person was told about: by the refusal, or by "See theirs". */
    const reapplied = new Set<string>();
    const told = new Map<string, string | undefined>();
    const onServer = (id: string | undefined): string | undefined => fake.draftOf().definition.questions.find((q) => q.id === id)?.label;
    let lostNext = false;
    let refuseNext = false;
    let knownDraft = result.current.draftId.draftId;
    /** When the page shows a draft that began anew, all that waits was told of what is there now. */
    const heard = (): void => {
      if (result.current.draftId.draftId === knownDraft) return;
      knownDraft = result.current.draftId.draftId;
      for (const q of result.current.definition.questions) told.set(q.id, q.label);
      for (const value of screenAtSend.keys()) if (!reapplied.has(value)) sinceNews.add(value);
    };
    const sinceNews = new Set<string>();
    const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
    api.defaults.adapter = ((c: { url?: string; data?: string }) => {
      const answer = (): Promise<unknown> => real(c as never).catch((e: unknown) => {
        // A refusal tells of the change that is there at that moment.
        const id = /"id":"([^"]+)"/.exec(String(c.data ?? ''))?.[1];
        if ((e as AxiosError).response?.status === 409 && id !== undefined) told.set(id, onServer(id));
        throw e;
      });
      if (/draft\/edits$/.test(c.url ?? '')) {
        const body = JSON.parse(String(c.data)) as { baseRevision: number; edit: { op: string; id?: string; set?: { label?: string } } };
        const value = body.edit.set?.label;
        if (body.edit.op === 'update' && value !== undefined && fake.failEdits === 0) {
          const d = fake.draftOf();
          const entry = d.entityRevs[`question:${body.edit.id}`];
          const now = onServer(body.edit.id);
          const known = reapplied.has(value) || sinceNews.has(value) ? told.get(String(body.edit.id)) : screenAtSend.get(value);
          if (refuseNext) {
            refuseNext = false;
            const error = { code: 'VALIDATION', message: 'No.' };
            return Promise.reject(new AxiosError('Bad', '400', c as never, {}, { status: 400, data: { error }, statusText: '', headers: {}, config: c as never }));
          }
          const shownDraft = result.current.draftId.draftId;
          const lost = lostNext;
          lostNext = false;
          return answer().then((res) => {
            // It was kept: the person knew what it went over, and which draft it went to.
            if (entry && entry.by === 'Bea Lin' && now !== known) violations.push(`${value} overwrote ${now} (the person knew ${known})`);
            if (d.start?.by === 'Bea Lin' && d.start.id !== shownDraft) violations.push(`${value} went to a draft the person was not told of`);
            if (lost) throw new AxiosError('Network Error', 'ERR_NETWORK', c as never);
            return res;
          });
        }
        if (lostNext) {
          lostNext = false;
          return answer().then(() => { throw new AxiosError('Network Error', 'ERR_NETWORK', c as never); });
        }
      }
      return answer();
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
        if (v) reapplied.add(v);
        await act(async () => { await result.current.reapplyMine(); });
      } else if (choice === 'theirs') {
        await act(async () => { await result.current.seeTheirs(); });
        const id = c.entity.replace('question:', '');
        told.set(id, result.current.definition.questions.find((q) => q.id === id)?.label);
      }
      else act(() => result.current.dismissConflict());
    };

    for (let step = 0; step < (anew ? 20 : 14); step += 1) {
      heard();
      const op = Math.floor(rand() * (anew ? 15 : 11));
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
      else if (op === 9) await answerConflict();
      else if (op === 11) fake.otherAdminDiscards();
      else if (op === 12) fake.otherAdminDiscards('Ada Park');
      else if (op === 13) {
        fake.openDraft('innovation', 'Bea Lin');
        if (rand() < 0.7) fake.otherAdminEdit(label('q.size', `B${(n += 1)}`));
        if (rand() < 0.5) fake.draftOf().revision += 20;
      } else if (op === 14) refuseNext = true;
      else if (result.current.conflict?.entity.startsWith('question:')) {
        // The colleague goes on changing the item whose conflict waits.
        const id = result.current.conflict.entity.slice('question:'.length);
        if (onServer(id) !== undefined) fake.otherAdminEdit(label(id, `B${(n += 1)}`));
        await answerConflict();
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    await act(async () => { await Promise.all(live); });

    // The network works now: answer every conflict and try again until nothing is left.
    fake.failEdits = 0;
    lostNext = false;
    refuseNext = false;
    for (let round = 0; round < 12; round += 1) {
      await new Promise((r) => setTimeout(r, 60));
      heard();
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
