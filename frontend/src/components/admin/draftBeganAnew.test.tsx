/** The draft began anew while the page was open: its data was loaded again, or somebody discarded it. The person is told once, keeps what waits, and the next press sends it. */
import type { DraftView } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, screen } from '@testing-library/react';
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

const DISCARDED = 'Bea Lin discarded the draft. You see the draft as it is now.';
const LOADED = 'The form was loaded again. You see the draft as it is now.';
const update = (set: Partial<Question>, id = 'q.size') => ({ op: 'update', collection: 'question', id, set }) as DefinitionEdit;
const saved = (id = 'q.size') => fake.draftOf().definition.questions.find((q) => q.id === id)?.label;

const published = (id: string) => fake.versions.get('innovation')?.[0]?.definition.questions.find((q) => q.id === id)?.label;

interface Hook {
  result: { current: DraftEditor };
}
async function open(): Promise<Hook> {
  const initial: DraftView = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper });
}
const send = ({ result }: Hook, ...edits: DefinitionEdit[]) => act(async () => void (await Promise.all(edits.map((e) => result.current.send(e)))));
const reapply = ({ result }: Hook) => act(async () => void (await result.current.reapplyMine()));
const shown = ({ result }: Hook, id = 'q.size') => result.current.definition.questions.find((q) => q.id === id)?.label;

describe('the data was loaded again', () => {
  it.each([
    ['fewer', 1],
    ['the same number of', 4],
    ['more', 7],
  ])('with %s changes than before: my edit is not put over a colleague’s, and goes out once I know', async (_, revision) => {
    const hook = await open();
    for (const words of ['one', 'two', 'three']) await send(hook, update({ label: words }));
    fake.openDraft('innovation', 'Bea Lin');
    fake.otherAdminEdit(update({ label: 'Theirs' }));
    fake.draftOf().revision = Math.max(2, revision);
    await send(hook, update({ label: 'Mine' }));
    expect([saved(), shown(hook)]).toEqual(['Theirs', 'Theirs']);
    expect(hook.result.current.conflict).toMatchObject({ news: 'draft', message: LOADED, mine: { set: { label: 'Mine' } } });
    expect(hook.result.current.notice).toBeNull(); // told once
    await reapply(hook);
    expect(saved()).toBe('Mine');
    expect(hook.result.current.conflict).toBeNull();
    await send(hook, update({ label: 'Mine 2' }));
    expect(saved()).toBe('Mine 2');
  });

  it('"Keep theirs" shows the new draft and gives mine up', async () => {
    const hook = await open();
    fake.openDraft('innovation', 'Bea Lin');
    fake.otherAdminEdit(update({ label: 'Theirs' }));
    await send(hook, update({ label: 'Mine' }));
    await act(() => hook.result.current.keepTheirs());
    expect([hook.result.current.conflict, shown(hook), saved()]).toEqual([null, 'Theirs', 'Theirs']);
  });

  it('when the new draft cannot be read just then, the bar offers to read it again', async () => {
    const hook = await open();
    await send(hook, update({ label: 'one' }));
    fake.openDraft('innovation', 'Bea Lin');
    const real = api.defaults.adapter as unknown as (c: { url?: string; method?: string }) => Promise<unknown>;
    let down = true;
    api.defaults.adapter = (async (c: { url?: string; method?: string }) => {
      if (down && /draft$/.test(c.url ?? '')) throw new AxiosError('Network Error', 'ERR_NETWORK', c as never);
      return real(c);
    }) as never;
    await send(hook, update({ label: 'Mine' }));
    expect(hook.result.current.conflict).toMatchObject({ news: 'unread', theirsShown: false });
    const { result } = hook;
    renderWithProviders(
      <ConflictBar
        definition={{} as never}
        conflict={result.current.conflict!}
        onSeeTheirs={result.current.seeTheirs}
        onReapply={result.current.reapplyMine}
        onDismiss={result.current.keepTheirs}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The form was loaded again after you opened it.');
    expect(screen.getByRole('button', { name: 'Read the draft again' })).toBeInTheDocument();
    await reapply(hook);
    expect(result.current.problem).toMatch(/could not read the latest draft/);
    down = false;
    await act(async () => void (await result.current.seeTheirs()));
    expect(result.current).toMatchObject({ revision: 1, problem: null, conflict: { news: 'draft', theirsShown: true } });
    await reapply(hook);
    expect(saved()).toBe('Mine');
  });
});

describe('a colleague discarded the draft', () => {
  it('an ordinary next edit is told of it once, and is not sent before that; later ones are', async () => {
    const hook = await open();
    await send(hook, update({ label: 'one' }));
    fake.otherAdminDiscards();
    await send(hook, update({ label: 'Mine' }), update({ label: 'Cost mine' }, 'q.cost'));
    expect([saved(), saved('q.cost')]).toEqual([published('q.size'), published('q.cost')]);
    expect(hook.result.current).toMatchObject({ conflictsWaiting: 2, conflict: { message: DISCARDED, news: 'draft' } });
    await reapply(hook);
    await reapply(hook);
    expect([saved(), saved('q.cost'), hook.result.current.conflict]).toEqual(['Mine', 'Cost mine', null]);
  });

  it('"Reapply mine" tells it first, and sends at the next press', async () => {
    const hook = await open();
    fake.otherAdminEdit(update({ label: 'Theirs' }));
    await send(hook, update({ label: 'Mine' }));
    fake.otherAdminDiscards();
    const sent = fake.edits().length;
    await reapply(hook);
    expect(fake.edits()).toHaveLength(sent);
    expect(hook.result.current.conflict).toMatchObject({ message: DISCARDED, mine: { set: { label: 'Mine' } } });
    const { result } = hook;
    renderWithProviders(
      <ConflictBar
        definition={{} as never}
        conflict={result.current.conflict!}
        onSeeTheirs={result.current.seeTheirs}
        onReapply={result.current.reapplyMine}
        onDismiss={result.current.keepTheirs}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Your change to the question “q.size” is waiting.');
    expect(screen.getByRole('alert')).toHaveTextContent('Your change is still waiting: Question (“Mine”).');
    expect(screen.getByRole('alert')).not.toHaveTextContent('their version');
    await reapply(hook);
    expect(saved()).toBe('Mine');
  });

  it('"Try again" for an edit that could not be sent: told in a line of its own, sent at the next press', async () => {
    const hook = await open();
    fake.failEdits = 1;
    await send(hook, update({ label: 'Mine' }));
    fake.otherAdminDiscards();
    const sent = fake.edits().length;
    await act(async () => {
      hook.result.current.retry();
      await hook.result.current.settled();
    });
    expect(fake.edits()).toHaveLength(sent);
    expect(hook.result.current).toMatchObject({ notice: DISCARDED, status: { kind: 'failed' } });
    await act(async () => {
      hook.result.current.retry();
      await hook.result.current.settled();
    });
    expect(saved()).toBe('Mine');
  });

  it('what a colleague changed after the discard is still a conflict of its own', async () => {
    const hook = await open();
    fake.otherAdminDiscards();
    await send(hook, update({ label: 'Mine' }));
    fake.otherAdminEdit(update({ label: 'Theirs' }));
    await reapply(hook);
    expect(saved()).toBe('Theirs');
    expect(hook.result.current.conflict).toMatchObject({ again: true, news: null });
  });
});

it('my own discard is no news: in this window, or in another one', async () => {
  const hook = await open();
  const { draft } = await adminService.discard('innovation');
  act(() => hook.result.current.adopt(draft!));
  await send(hook, update({ label: 'Mine' }));
  expect(saved()).toBe('Mine');
  fake.otherAdminDiscards('Ada Park');
  await send(hook, update({ label: 'Mine 2' }));
  expect([saved(), hook.result.current.notice, hook.result.current.conflict]).toEqual(['Mine 2', null, null]);
});

it('a stored draft that does not say how it began works as before', async () => {
  fake.draftOf().start = null;
  const hook = await open();
  await send(hook, update({ label: 'Mine' }));
  expect(fake.edits()[0]).toMatchObject({ draftId: null });
  expect(saved()).toBe('Mine');
});

it('words begun on the draft before, and left after the person was told, are judged from what they were told', async () => {
  const hook = await open();
  for (const words of ['one', 'two']) await send(hook, update({ label: words }));
  const begun = hook.result.current.typing.snapshot();
  fake.openDraft('innovation', 'Bea Lin');
  await send(hook, update({ label: 'Cost mine' }, 'q.cost'));
  await act(async () => void (await hook.result.current.typing.withSeen(begun, () => hook.result.current.send(update({ label: 'Mine' })))));
  expect(saved()).toBe('Mine');
});

it('"Reapply mine" pressed when the news is known but not drawn yet: it is told first', async () => {
  const hook = await open();
  fake.otherAdminEdit(update({ label: 'Theirs' }));
  await send(hook, update({ label: 'Mine' }));
  fake.otherAdminDiscards();
  await act(async () => {
    const before = hook.result.current; // what is on screen until this `act` ends
    await before.reapplyMine();
    await before.reapplyMine();
  });
  expect(saved()).toBe(published('q.size'));
  expect(hook.result.current.conflict).toMatchObject({ message: DISCARDED });
  await reapply(hook);
  expect(saved()).toBe('Mine');
});
