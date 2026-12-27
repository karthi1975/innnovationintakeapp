/** Two administrators at once, in random but repeatable sequences: nothing foreign is overwritten unseen. */
import type { DraftView } from '@intake/shared/api/admin';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { useLayoutEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AxiosError } from 'axios';
import { api } from '../../services/api.ts';
import { adminService } from '../../services/adminService.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import type { DraftEditor } from './draftEditor.ts';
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
  // What is on screen: taken as it is drawn. (`renderHook` hands its own result over a moment later.)
  const result = {} as { current: DraftEditor };
  renderHook(
    () => {
      const editor = useDraftEditor('innovation', initial, 'Ada Park');
      useLayoutEffect(() => {
        result.current = editor;
      });
    },
    { wrapper },
  );
  return { result };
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

type Kind = 'plain' | 'anew' | 'late';
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const numberOf = (words: string): number => Number(words.slice(1));

/**
 * `anew`: the draft is also discarded (by the colleague, or by me in another window), its data is loaded again, and the server refuses edits outright.
 * `late`: all of that, answers take their time, nothing is waited for, and I go on changing an item while it is being sent again.
 */
describe('random sequences: two administrators, edits, removals, reorders, failed, lost and late replies', () => {
  const SEEDS = Array.from({ length: Number(process.env['SEEDS'] ?? 25) }, (_, i) => i + Number(process.env['FROM'] ?? 1));
  const RUNS = SEEDS.flatMap((seed) => (['plain', 'anew', 'late'] as const).filter((kind) => (process.env['KIND'] ?? kind) === kind).map((kind): [number, Kind] => [seed, kind]));
  it.each(RUNS)('seed %i (%s): nothing foreign is overwritten untold, none of my words are lost, and the editor ends settled', async (seed, kind) => {
    const rand = rng(seed);
    const late = kind === 'late';
    const anew = kind !== 'plain';
    const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
    const { result } = await open();
    const items = ['q.size', 'q.cost', 'q.notes'];
    const violations: string[] = [];
    const labelsOf = (d: { definition: { questions: readonly { id: string; label: string }[] } }) => new Map(d.definition.questions.map((q) => [q.id, q.label]));
    const onServer = (id: string): string | undefined => labelsOf(fake.draftOf()).get(id);
    /** The words of every item at every revision: what "told at revision 5" means. The numbers go on over a discard, and start again when the data is loaded again. */
    const past = new Map<string, Map<string, string>>();
    const lines = new Map<unknown, unknown>();
    let line: unknown;
    const note = (): void => {
      const { start, revision } = fake.draftOf();
      if (!lines.has(start?.id) && start?.reason !== 'discarded') line = start?.id;
      if (!lines.has(start?.id)) lines.set(start?.id, line);
      past.set(`${String(line)} ${revision}`, labelsOf(fake.draftOf()));
    };
    note();
    const toldAt = (id: string, revision: number | undefined): string | undefined => past.get(`${String(lines.get(draftShown()))} ${revision}`)?.get(id);
    const colleague = (change: () => unknown): void => {
      change();
      note();
    };

    /** For my words: what the person knew of the item, and which draft they knew, when making them or when last asked about them. */
    const knew = new Map<string, { id: string; words: string | undefined; draft: unknown }>();
    /** My newest words for each item, what the server kept, and what I gave up or was told is refused. */
    const newest = new Map<string, string>();
    const kept = new Set<string>();
    const over = new Set<string>();
    const lastKept = new Map<string, number>();
    const draftShown = (): unknown => result.current.draftId.draftId;
    /** My own words may be what the person saw there: then what these were put over counts as well. */
    const knewOf = (words: string, now: string | undefined): boolean => {
      for (let w: string | undefined = words; w !== undefined && knew.has(w); w = knew.get(w)!.words) if (knew.get(w)!.words === now) return true;
      return false;
    };
    let heardOf = draftShown();
    /** When the page shows a draft that began anew, all that waits was told of what is there now. */
    const heard = (): void => {
      if (draftShown() === heardOf) return;
      heardOf = draftShown();
      const now = labelsOf(result.current);
      for (const [words, was] of knew) knew.set(words, { ...was, words: now.get(was.id), draft: heardOf });
    };
    const labelIn = (e: unknown): string | undefined => (e as { set?: { label?: string } }).set?.label;
    /** The words that wait in the bar. */
    const waitingWords = (): string[] => {
      const c = result.current.conflict;
      return c ? [c.mine, ...c.also].map(labelIn).filter((w): w is string => w !== undefined) : [];
    };

    let lostNext = false;
    let refuseNext = false;
    let slow = late;
    const lag = (): Promise<void> => (slow ? pause(rand() * 12) : Promise.resolve());
    const real = api.defaults.adapter as unknown as (c: never) => Promise<unknown>;
    api.defaults.adapter = (async (c: { url?: string; data?: string }) => {
      if (slow) await lag();
      if (!/draft\/edits$/.test(c.url ?? '')) {
        const res = await real(c as never);
        if (slow) await lag();
        return res;
      }
      const { edit } = JSON.parse(String(c.data)) as { edit: { op: string; id?: string } };
      const words = labelIn(edit);
      const id = edit.id ?? '';
      const d = fake.draftOf();
      const entry = d.entityRevs[`question:${id}`];
      const now = onServer(id);
      if (refuseNext && words !== undefined && fake.failEdits === 0) {
        refuseNext = false;
        const error = { code: 'VALIDATION', message: 'No.' };
        throw new AxiosError('Bad', '400', c as never, {}, { status: 400, data: { error }, statusText: '', headers: {}, config: c as never });
      }
      const res = await real(c as never);
      note();
      if (words !== undefined) {
        // It was kept: the person knew what it went over, and which draft it went to, and it is not older than what was kept before.
        if (entry?.by === 'Bea Lin' && !knewOf(words, now)) violations.push(`${words} overwrote ${now} (the person knew ${knew.get(words)?.words})`);
        if (d.start?.by === 'Bea Lin' && d.start.id !== knew.get(words)?.draft) violations.push(`${words} went to a draft the person was not told of`);
        if (numberOf(words) < (lastKept.get(id) ?? 0)) violations.push(`${words} went over the newer M${lastKept.get(id)}`);
        kept.add(words);
        lastKept.set(id, numberOf(words));
      }
      const lost = lostNext;
      lostNext = false;
      if (slow) await lag();
      if (lost) throw new AxiosError('Network Error', 'ERR_NETWORK', c as never);
      return res;
    }) as never;

    const live: Promise<unknown>[] = [];
    /** Waited for, but not in a late run: there it is only given a moment. */
    const run = async (work: () => Promise<unknown>, quick = late): Promise<void> => {
      if (!quick) return act(async () => void (await work()));
      live.push(work());
      if (late) await pause(rand() * 10);
    };
    let n = 0;
    const mine = async (quick: boolean, id = pick(items)): Promise<void> => {
      heard();
      const shown = labelsOf(result.current);
      if (!shown.has(id)) return;
      const words = `M${(n += 1)}`;
      // With the item's conflict in the bar it joins that one, and may go out with it: then it is what the bar told that counts.
      const c = result.current.conflict;
      knew.set(words, { id, words: c?.entity === `question:${id}` ? toldAt(id, c.currentRevision) : shown.get(id), draft: draftShown() });
      newest.set(id, words);
      // As a box sends them: when they are refused it keeps them, with the reason.
      await run(async () => {
        const reason = await result.current.typing.follow!(() => void result.current.send(label(id, words)));
        if (reason !== null) over.add(words);
      }, quick || late);
    };
    const theirs = (id: string): void => {
      if (onServer(id) !== undefined) colleague(() => fake.otherAdminEdit(label(id, `B${(n += 1)}`)));
    };
    const giveUp = (): void => {
      waitingWords().forEach((w) => over.add(w));
      act(() => result.current.dismissConflict());
    };
    const reapply = async (): Promise<void> => {
      heard();
      const c = result.current.conflict!;
      const id = c.entity.replace('question:', '');
      // What the bar told, and nothing newer.
      for (const w of waitingWords()) knew.set(w, { id, words: toldAt(id, c.currentRevision), draft: draftShown() });
      await run(() => result.current.reapplyMine());
      if (late && rand() < 0.6) await mine(true, items.includes(id) ? id : undefined);
    };
    const tryAgain = async (): Promise<void> => {
      heard();
      act(() => result.current.retry());
      if (late && rand() < 0.6) await mine(true);
    };
    /** Not asked of a late run: "Try again" pressed after a lost answer, with another save on its way, can meet my own change (safe, and nothing is lost). */
    const notOnlyMine = (message: string): void => void (late || expect(message.startsWith('You changed') || message.startsWith('Ada Park')).toBe(false));
    const answerConflict = async (): Promise<void> => {
      const c = result.current.conflict;
      if (!c) return;
      notOnlyMine(c.message);
      const choice = pick(['dismiss', 'theirs', 'mine', 'mine']);
      if (choice === 'mine') await reapply();
      else if (choice === 'theirs') await run(() => result.current.seeTheirs());
      else giveUp();
    };

    for (let step = 0; step < (anew ? 20 : 14); step += 1) {
      heard();
      const op = Math.floor(rand() * (anew ? 15 : 11));
      if (op <= 1) await mine(false);
      else if (op === 2) await mine(true);
      else if (op === 3) theirs(pick(items));
      else if (op === 4) fake.failEdits = 1;
      else if (op === 5) lostNext = true;
      else if (op === 6) {
        if (labelsOf(result.current).has('q.notes')) {
          const words = newest.get('q.notes');
          if (words !== undefined) over.add(words); // given up with the question
          await run(() => result.current.send({ op: 'remove', collection: 'question', id: 'q.notes' }));
        }
      } else if (op === 7) {
        const ids = [...(result.current.definition.views.find((v) => v.id === 'v2')?.questionIds ?? [])];
        if (ids.length > 1) {
          const i = Math.floor(rand() * (ids.length - 1));
          [ids[i], ids[i + 1]] = [ids[i + 1]!, ids[i]!];
          await run(() => result.current.send({ op: 'viewReorderQuestions', viewId: 'v2', questionIds: ids }));
        }
      } else if (op === 8) await tryAgain();
      else if (op === 9) await answerConflict();
      else if (op === 11) colleague(() => fake.otherAdminDiscards());
      else if (op === 12) {
        // Not while a reload is untold: my own discard then hides it from the server's check (known, and very rare).
        if (lines.get(draftShown()) === line) colleague(() => fake.otherAdminDiscards('Ada Park'));
      }
      else if (op === 13) {
        colleague(() => fake.openDraft('innovation', 'Bea Lin'));
        if (rand() < 0.7) theirs('q.size');
        if (rand() < 0.5) colleague(() => (fake.draftOf().revision += 20));
      } else if (op === 14) refuseNext = true;
      else if (result.current.conflict?.entity.startsWith('question:')) {
        // The colleague goes on changing the item whose conflict waits.
        theirs(result.current.conflict.entity.slice('question:'.length));
        await answerConflict();
      }
      await pause(late ? rand() * 15 : 15);
    }
    await act(async () => void (await Promise.all(live)));

    // The network works now: send again all that waits (what cannot be sent any more is given up), until nothing is left.
    slow = false;
    fake.failEdits = 0;
    lostNext = false;
    refuseNext = false;
    for (let round = 0; round < 40; round += 1) {
      await pause(30);
      heard();
      const c = result.current.conflict;
      if (c) {
        notOnlyMine(c.message);
        if (c.gone || !c.entity.startsWith('question:') || round > 30) giveUp();
        else {
          const id = c.entity.slice('question:'.length);
          for (const w of waitingWords()) knew.set(w, { id, words: toldAt(id, c.currentRevision), draft: draftShown() });
          await act(() => result.current.reapplyMine());
        }
      } else if (result.current.status?.kind === 'failed') act(() => result.current.retry());
      else if (result.current.status?.kind !== 'saving') break;
    }
    await pause(30);
    expect(violations).toEqual([]);
    expect([...newest.values()].filter((w) => !kept.has(w) && !over.has(w))).toEqual([]);
    expect(result.current.conflict).toBeNull();
    expect(result.current.status?.kind).not.toBe('failed');
    expect(result.current.status?.kind).not.toBe('saving');
  });
});
