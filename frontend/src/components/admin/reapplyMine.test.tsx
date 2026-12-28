/** "Reapply mine" goes over what the person was told about, and over nothing newer in the same item. */
import type { DraftView } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { adminService } from '../../services/adminService.ts';
import { api } from '../../services/api.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ConflictBar } from './ConflictBar.tsx';
import type { DraftEditor } from './draftEditor.ts';
import { useDraftEditor } from './useDraftEditor.ts';

let fake: FakeAdminApi;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
});
afterEach(() => fake.uninstall());

const update = (set: Partial<Question>, id = 'q.size') => ({ op: 'update', collection: 'question', id, set }) as DefinitionEdit;
const REMOVE = { op: 'remove', collection: 'question', id: 'q.size' } as const;
const required = (on: boolean) => ({ op: 'setRequired', questionId: 'q.size', required: on }) as const;
const saved = (id = 'q.size') => fake.draftOf().definition.questions.find((q) => q.id === id);

interface Hook {
  result: { current: DraftEditor };
}
async function open(): Promise<Hook> {
  const initial: DraftView = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper });
}
const send = ({ result }: Hook, edit: DefinitionEdit) => act(async () => void (await result.current.send(edit)));
const reapply = ({ result }: Hook) => act(async () => void (await result.current.reapplyMine()));
const seeTheirs = ({ result }: Hook) => act(async () => void (await result.current.seeTheirs()));

/** A conflict on the wording of q.size: theirs is "Theirs 1", mine is "Mine". */
async function conflicted(mine: DefinitionEdit = update({ label: 'Mine' })): Promise<Hook> {
  const hook = await open();
  fake.otherAdminEdit(update({ label: 'Theirs 1' }));
  await send(hook, mine);
  expect(hook.result.current.conflict).toMatchObject({ again: false, theirsShown: false });
  return hook;
}
/** The next save is taken by the server, and its answer is lost. */
function loseNextAnswer(): void {
  const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
  let lost = false;
  api.defaults.adapter = (async (c: { url?: string }) => {
    const res = await real(c);
    if (lost || !/draft\/edits$/.test(c.url ?? '')) return res;
    lost = true;
    throw new AxiosError('Network Error', 'ERR_NETWORK', c as never);
  }) as never;
}

describe('a newer change of the same item, that the person was not told about', () => {
  it.each([false, true])('is not overwritten: the change waits again, and goes out once it was told (See theirs pressed: %s)', async (shown) => {
    const hook = await conflicted();
    if (shown) await seeTheirs(hook);
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await reapply(hook);
    expect(saved()?.label).toBe('Theirs 2');
    expect(hook.result.current.conflict).toMatchObject({ again: true, theirsShown: false, mine: { set: { label: 'Mine' } } });
    if (shown) {
      await seeTheirs(hook);
      expect(hook.result.current.definition.questions.find((q) => q.id === 'q.size')?.label).toBe('Theirs 2');
      expect(hook.result.current.conflict?.theirsShown).toBe(true);
    }
    await reapply(hook);
    expect(saved()?.label).toBe('Mine');
    expect(hook.result.current.conflict).toBeNull();
  });

  it('is told every time there is one, and only then', async () => {
    const hook = await conflicted();
    for (const words of ['Theirs 2', 'Theirs 3']) {
      fake.otherAdminEdit(update({ label: words }));
      await reapply(hook);
      expect([saved()?.label, hook.result.current.conflict?.again]).toEqual([words, true]);
    }
    await reapply(hook);
    expect(saved()?.label).toBe('Mine');
  });

  it('is noticed when it came in with a save of my own to another item', async () => {
    const hook = await conflicted();
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await send(hook, update({ label: 'Cost mine' }, 'q.cost'));
    await reapply(hook);
    expect([saved()?.label, saved('q.cost')?.label]).toEqual(['Theirs 2', 'Cost mine']);
    expect(hook.result.current.conflict?.again).toBe(true);
  });

  it('is noticed over a publish in between, and a publish alone is not a change of the item', async () => {
    const hook = await conflicted();
    fake.otherAdminPublishes();
    await reapply(hook);
    expect(saved()?.label).toBe('Mine');
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await send(hook, update({ label: 'Mine 2' }));
    fake.otherAdminEdit(update({ label: 'Theirs 3' }));
    fake.otherAdminPublishes();
    await reapply(hook);
    expect(saved()?.label).toBe('Theirs 3');
    expect(hook.result.current.conflict?.again).toBe(true);
  });
});

it('a newer change of another item does not stop it', async () => {
  const hook = await conflicted();
  fake.otherAdminEdit(update({ label: 'Their cost' }, 'q.cost'));
  await reapply(hook);
  expect([saved()?.label, saved('q.cost')?.label]).toEqual(['Mine', 'Their cost']);
  expect(hook.result.current.conflict).toBeNull();
});

describe('two changes that wait', () => {
  it('both go out in order; when the second meets a newer change it waits, and is not lost', async () => {
    const hook = await conflicted();
    const on = saved()?.required !== true;
    await send(hook, required(on));
    expect(hook.result.current.conflict?.also).toHaveLength(1);
    // the colleague changes it again right after the first of mine was saved
    const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
    let done = false;
    api.defaults.adapter = (async (c: { url?: string }) => {
      const res = await real(c);
      if (!done && /draft\/edits$/.test(c.url ?? '')) {
        done = true;
        fake.otherAdminEdit(required(!on));
      }
      return res;
    }) as never;
    await reapply(hook);
    expect([saved()?.label, saved()?.required]).toEqual(['Mine', !on]);
    expect(hook.result.current.conflict).toMatchObject({ again: true, mine: required(on), also: [] });
    await reapply(hook);
    expect([saved()?.label, saved()?.required]).toEqual(['Mine', on]);
    expect(hook.result.current.conflict).toBeNull();
  });

  it('a newer change before the first one: both wait, in their order', async () => {
    const hook = await conflicted();
    const on = saved()?.required !== true;
    await send(hook, required(on));
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await reapply(hook);
    expect(hook.result.current.conflict).toMatchObject({ again: true, mine: { set: { label: 'Mine' } }, also: [required(on)] });
    await reapply(hook);
    expect([saved()?.label, saved()?.required, hook.result.current.conflict]).toEqual(['Mine', on, null]);
  });
});

describe('a reapply whose answer was lost', () => {
  it('and that was saved: Try again finds it, and no conflict names my own change', async () => {
    const hook = await conflicted();
    loseNextAnswer();
    await reapply(hook);
    expect([saved()?.label, hook.result.current.status?.kind]).toEqual(['Mine', 'failed']);
    act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.status).toBeNull());
    expect(hook.result.current.conflict).toBeNull();
  });

  it('and that was saved: the change behind it goes out with the next Reapply mine', async () => {
    const hook = await conflicted();
    const on = saved()?.required !== true;
    await send(hook, required(on));
    loseNextAnswer();
    await reapply(hook);
    await reapply(hook);
    expect([saved()?.label, saved()?.required]).toEqual(['Mine', on]);
    expect(hook.result.current.conflict).toBeNull();
    expect(hook.result.current.status?.kind).toBe('saved');
  });

  it('and that was not saved: Try again does not go over a newer change either', async () => {
    const hook = await conflicted();
    fake.failEdits = 1;
    await reapply(hook);
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.conflict).not.toBeNull());
    expect(saved()?.label).toBe('Theirs 2');
    expect(hook.result.current.conflict?.message).toMatch(/^Bea Lin changed/);
  });
});

describe('the item was removed, or put in another order', () => {
  it('they removed it: my change waits and it is said that the item is gone', async () => {
    const hook = await conflicted();
    fake.otherAdminEdit(REMOVE);
    for (let press = 0; press < 2; press += 1) {
      await reapply(hook);
      expect(hook.result.current.conflict).toMatchObject({ gone: true, mine: { set: { label: 'Mine' } } });
    }
  });

  it('we both removed it: nothing is left to answer', async () => {
    const hook = await conflicted(REMOVE);
    fake.otherAdminEdit(REMOVE);
    await reapply(hook);
    expect(hook.result.current.conflict).toBeNull();
    expect(hook.result.current.notice).toMatch(/was already removed\.$/);
  });

  it('my removal does not take away a newer change unseen', async () => {
    const hook = await conflicted(REMOVE);
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await reapply(hook);
    expect(saved()?.label).toBe('Theirs 2');
    expect(hook.result.current.conflict?.again).toBe(true);
    await reapply(hook);
    expect(saved()).toBeUndefined();
  });

  it('a new order of a page', async () => {
    const hook = await open();
    const view = hook.result.current.definition.views.find((v) => v.questionIds.length > 1)!;
    const order = (questionIds: readonly string[]) => ({ op: 'viewReorderQuestions', viewId: view.id, questionIds: [...questionIds] }) as DefinitionEdit;
    const now = () => fake.draftOf().definition.views.find((v) => v.id === view.id)!.questionIds;
    const [mine, first] = [[...view.questionIds].reverse(), view.questionIds];
    fake.otherAdminEdit(order(mine));
    await send(hook, order(mine));
    fake.otherAdminEdit(order(first));
    await reapply(hook);
    expect(now()).toEqual(first);
    expect(hook.result.current.conflict?.again).toBe(true);
    await reapply(hook);
    expect(now()).toEqual(mine);
    // a page that lost a question cannot take the old order: that is said, and it is "again" only when there was a newer change
    fake.otherAdminEdit(order(first));
    await send(hook, order(mine));
    fake.otherAdminEdit({ op: 'viewRemoveQuestion', viewId: view.id, questionId: first[0]! });
    for (const again of [true, false]) {
      await reapply(hook);
      expect(hook.result.current.conflict).toMatchObject({ again, gone: false });
      expect(hook.result.current.conflict?.message).toMatch(/no longer applies/);
    }
  });
});

describe('the other two answers', () => {
  it('Try again never goes over a newer change', async () => {
    const hook = await open();
    fake.failEdits = 1;
    await send(hook, update({ label: 'Mine' }));
    fake.otherAdminEdit(update({ label: 'Theirs' }));
    act(() => hook.result.current.retry());
    await waitFor(() => expect(hook.result.current.conflict).not.toBeNull());
    expect(saved()?.label).toBe('Theirs');
  });

  it('Keep theirs sends nothing, and my next change of the item does not go over one that is not on screen', async () => {
    const hook = await conflicted();
    await seeTheirs(hook);
    fake.otherAdminEdit(update({ label: 'Theirs 2' }));
    await act(async () => void (await hook.result.current.keepTheirs()));
    expect(saved()?.label).toBe('Theirs 2');
    await send(hook, update({ label: 'Mine 2' }));
    expect(saved()?.label).toBe('Theirs 2');
    expect(hook.result.current.conflict).not.toBeNull();
  });
});

it('the bar says it in words', async () => {
  const hook = await conflicted();
  fake.otherAdminEdit(update({ label: 'Theirs 2' }));
  await reapply(hook);
  const nothing = () => Promise.resolve();
  const { rerender } = renderWithProviders(
    <ConflictBar definition={{} as never} conflict={hook.result.current.conflict!} onSeeTheirs={nothing} onReapply={nothing} onDismiss={nothing} />,
  );
  expect(screen.getByText(/^The question “[^”]*” was changed again by someone else\.$/)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Your change is still waiting: Question (“Mine”).');
  await userEvent.click(screen.getByRole('button', { name: 'See theirs' }));
  rerender(<ConflictBar definition={{} as never} conflict={{ ...hook.result.current.conflict!, gone: true }} onSeeTheirs={nothing} onReapply={nothing} onDismiss={nothing} />);
  expect(screen.getByText('The question “q.size” is not in the draft any more.')).toBeInTheDocument();
});
