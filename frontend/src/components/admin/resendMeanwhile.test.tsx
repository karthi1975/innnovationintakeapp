/** Changes made to an item while an earlier change of it is being sent again: never over what the person was not told, never in the wrong order. */
import type { DraftView } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adminService } from '../../services/adminService.ts';
import { api } from '../../services/api.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import type { DraftEditor } from './draftEditor.ts';
import { useDraftEditor } from './useDraftEditor.ts';

type Call = { url?: string; data?: string };
let fake: FakeAdminApi;
/** The edits that are held back before the server reads them, in the order they came. */
let gates: { words: string; go: () => void }[] = [];
let holding = false;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
  gates = [];
  holding = false;
  const real = api.defaults.adapter as unknown as (c: Call) => Promise<unknown>;
  api.defaults.adapter = (async (c: Call) => {
    if (holding && /draft\/edits$/.test(c.url ?? '')) await new Promise<void>((go) => gates.push({ words: String(c.data), go }));
    return real(c);
  }) as never;
});
afterEach(() => fake.uninstall());

const update = (set: Partial<Question>, id = 'q.size') => ({ op: 'update', collection: 'question', id, set }) as DefinitionEdit;
const saved = (id = 'q.size') => fake.draftOf().definition.questions.find((q) => q.id === id)?.label;

type Result = { current: DraftEditor };
async function open(): Promise<Result> {
  const initial: DraftView = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper }).result;
}
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));
const send = (result: Result, edit: DefinitionEdit) => act(async () => void (await result.current.send(edit)));
/** Sends without waiting for the answer. */
const start = async (result: Result, edit: DefinitionEdit) => {
  act(() => void result.current.send(edit));
  await tick();
};
/** Lets every held edit go on, also the ones that come after it. */
async function release(result: Result): Promise<void> {
  holding = false;
  gates.splice(0).forEach((g) => g.go());
  await act(() => result.current.settled());
}

describe.each(['Reapply mine', 'Try again'])('while "%s" is on its way', (button) => {
  /** "Mine A" is being sent again, over "Theirs 1" at the most; "Theirs 2" is there and was not told. */
  async function resending(): Promise<Result> {
    const result = await open();
    if (button === 'Reapply mine') {
      fake.otherAdminEdit(update({ label: 'Theirs 1' }));
      await send(result, update({ label: 'Mine A' }));
    } else {
      fake.failEdits = 1;
      await send(result, update({ label: 'Mine A' }));
    }
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    holding = true;
    act(() => void (button === 'Reapply mine' ? result.current.reapplyMine() : result.current.retry()));
    await tick();
    expect(gates).toHaveLength(1);
    return result;
  }

  it('a further change of the item is not put over what was not told: it joins what waits, in order', async () => {
    const result = await resending();
    await start(result, update({ label: 'Mine B' }));
    await release(result);
    expect(saved()).toBe('Theirs 2');
    expect(result.current.conflict).toMatchObject({ mine: { set: { label: 'Mine B' } }, also: [] });
    await act(() => result.current.reapplyMine());
    expect([saved(), result.current.conflict]).toEqual(['Mine B', null]);
  });

  it('a change of another field of it joins too', async () => {
    const result = await resending();
    await start(result, update({ help: 'Mine help' }));
    await release(result);
    expect(saved()).toBe('Theirs 2');
    expect(result.current.conflict).toMatchObject({ mine: { set: { label: 'Mine A', help: 'Mine help' } } });
  });

  it('with another item saved in between, a third change does not end up under the second', async () => {
    const result = await resending();
    act(() => {
      void result.current.send(update({ label: 'Cost' }, 'q.cost'));
      void result.current.send(update({ label: 'Mine B' }));
    });
    gates.shift()!.go(); // "Mine A" is refused; "Cost" is on its way, "Mine B" stands behind it
    await tick();
    expect(result.current.conflict).not.toBeNull();
    await start(result, update({ label: 'Mine C' }));
    await release(result);
    expect(saved()).toBe('Theirs 2');
    await act(() => result.current.reapplyMine());
    expect([saved(), saved('q.cost')]).toEqual(['Mine C', 'Cost']);
  });
});

it('"Try again" while a newer change of the item still stands in line: the older one does not go over it', async () => {
  const result = await open();
  fake.failEdits = 1;
  await send(result, update({ label: 'Mine A' }));
  holding = true;
  await start(result, update({ label: 'Cost 1' }, 'q.cost'));
  // It reads the draft after "Cost 1", and then waits for "Cost 2".
  await act(async () => result.current.retry());
  act(() => void result.current.send(update({ label: 'Cost 2' }, 'q.cost')));
  gates.shift()!.go();
  await tick();
  act(() => {
    void result.current.send(update({ label: 'Cost 3' }, 'q.cost'));
    void result.current.send(update({ label: 'Mine B' }));
  });
  gates.shift()!.go();
  await tick();
  await release(result);
  expect([saved(), saved('q.cost')]).toEqual(['Mine B', 'Cost 3']);
});

it('an edit made before a colleague’s discard waits, also when that was on screen before its turn came', async () => {
  const result = await open();
  fake.failEdits = 1;
  await send(result, update({ label: 'Notes 1' }, 'q.notes'));
  holding = true;
  await start(result, update({ label: 'Cost' }, 'q.cost'));
  act(() => {
    void result.current.send(update({ label: 'Notes 2' }, 'q.notes')); // reads the draft before it is sent, because of "Notes 1"
    void result.current.send(update({ label: 'Mine' }));
  });
  fake.otherAdminDiscards();
  const real = api.defaults.adapter as unknown as (c: Call) => Promise<unknown>;
  api.defaults.adapter = (async (c: Call) => real(c).finally(() => new Promise((r) => setTimeout(r, 10)))) as never;
  holding = false;
  gates.splice(0).forEach((g) => g.go());
  await new Promise((r) => setTimeout(r, 100)); // not in `act`, which would draw only at its end
  await tick();
  expect(saved()).not.toBe('Mine');
  expect(result.current.conflictsWaiting).toBe(3);
});

it('two changes that wait on one item go over what the bar told, not over a newer refusal it did not show', async () => {
  const result = await open();
  fake.otherAdminEdit(update({ label: 'Theirs 1' }));
  holding = true;
  act(() => {
    void result.current.send(update({ label: 'Mine' }));
    void result.current.send({ op: 'setRequired', questionId: 'q.size', required: true });
  });
  await tick();
  gates.shift()!.go();
  await tick();
  const shown = result.current.conflict?.currentRevision;
  fake.otherAdminEdit(update({ label: 'Theirs 2' }));
  await release(result);
  expect(result.current.conflict).toMatchObject({ currentRevision: shown, also: [{ op: 'setRequired' }] });
  await act(() => result.current.reapplyMine());
  expect(saved()).toBe('Theirs 2');
  expect(result.current.conflict).toMatchObject({ again: true, also: [{ op: 'setRequired' }] });
  await act(() => result.current.reapplyMine());
  expect([saved(), result.current.conflict]).toEqual(['Mine', null]);
  expect(fake.draftOf().definition.questions.find((q) => q.id === 'q.size')?.required).toBe(true);
});
