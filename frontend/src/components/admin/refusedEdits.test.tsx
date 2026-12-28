/** An edit the server refuses outright leaves the lists as they are saved; one that waited before goes on waiting, with the reason. */
import type { DraftView } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { Question } from '@intake/shared/definitions/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, screen } from '@testing-library/react';
import { AxiosError } from 'axios';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { adminService } from '../../services/adminService.ts';
import { api } from '../../services/api.ts';
import { FakeAdminApi } from '../../test/fakeAdminApi.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { ConflictBar } from './ConflictBar.tsx';
import { useDraftEditor } from './useDraftEditor.ts';

let fake: FakeAdminApi;
let refusing = false;
beforeEach(() => {
  fake = new FakeAdminApi();
  fake.install();
  fake.openDraft('innovation');
  refusing = false;
  const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
  api.defaults.adapter = (async (c: { url?: string }) => {
    if (!refusing || !/draft\/edits$/.test(c.url ?? '')) return real(c);
    const error = { code: 'VALIDATION', message: 'The server does not take this.' };
    throw new AxiosError('Bad', '400', c as never, {}, { status: 400, data: { error }, statusText: '', headers: {}, config: c as never });
  }) as never;
});
afterEach(() => fake.uninstall());

const update = (set: Partial<Question>) => ({ op: 'update', collection: 'question', id: 'q.size', set }) as DefinitionEdit;
async function open() {
  const initial: DraftView = (await adminService.getDraft('innovation')).draft!;
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return renderHook(() => useDraftEditor('innovation', initial, 'Ada Park'), { wrapper }).result;
}

it.each<[string, (ids: string[]) => DefinitionEdit]>([
  ['removal', () => ({ op: 'remove', collection: 'question', id: 'q.size' })],
  ['reorder', (ids) => ({ op: 'viewReorderQuestions', viewId: 'v2', questionIds: [...ids].reverse() })],
  ['add', () => ({ op: 'add', collection: 'section', item: { id: 's9', title: 'New', order: 9 } })],
])('a refused %s leaves the list as it is saved, and the page says why', async (_, make) => {
  const result = await open();
  const ids = [...(result.current.definition.views.find((v) => v.id === 'v2')?.questionIds ?? [])];
  refusing = true;
  await act(async () => void (await result.current.send(make(ids))));
  expect(result.current.definition).toEqual(fake.draftOf().definition);
  expect(result.current).toMatchObject({ problem: 'Not saved. The server does not take this.', conflict: null, status: null });
});

it('"Reapply mine" that is refused: my change waits on, with the reason, and can be sent or given up', async () => {
  const result = await open();
  fake.otherAdminEdit(update({ label: 'Theirs' }));
  await act(async () => void (await result.current.send(update({ label: 'Mine' }))));
  refusing = true;
  await act(() => result.current.reapplyMine());
  expect(result.current.conflict).toMatchObject({ news: 'refused', message: 'The server does not take this.', mine: { set: { label: 'Mine' } } });
  renderWithProviders(
    <ConflictBar
      definition={{} as never}
      conflict={result.current.conflict!}
      onSeeTheirs={result.current.seeTheirs}
      onReapply={result.current.reapplyMine}
      onDismiss={result.current.keepTheirs}
    />,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Your change to the question “q.size” was not saved.');
  expect(screen.getByRole('button', { name: 'Keep what is saved' })).toBeInTheDocument();
  refusing = false;
  await act(() => result.current.reapplyMine());
  expect(fake.draftOf().definition.questions.find((q) => q.id === 'q.size')?.label).toBe('Mine');
});

it('"Try again" that is refused keeps the change too', async () => {
  const result = await open();
  fake.failEdits = 1;
  await act(async () => void (await result.current.send(update({ label: 'Mine' }))));
  refusing = true;
  await act(async () => {
    result.current.retry();
    await result.current.settled();
  });
  expect(result.current).toMatchObject({ conflict: { news: 'refused', mine: { set: { label: 'Mine' } } } });
});
