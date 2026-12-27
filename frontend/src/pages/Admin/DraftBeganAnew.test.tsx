/** On the page: a draft that began anew, and two administrators who publish at the same moment. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { editorRegion, installFakeAdmin, openEditor } from '../../test/adminHarness.tsx';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
const COST = '?area=question&item=q.cost';
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
async function reword(user: User, words: string): Promise<void> {
  await user.clear(box(/^Question/));
  await user.type(box(/^Question/), words);
  await user.tab();
}
const label = () =>
  fake()
    .draftOf()
    .definition.questions.find((q) => q.id === 'q.cost')?.label;
async function openStep(user: User, version = 2): Promise<HTMLElement> {
  await user.click(await screen.findByRole('button', { name: 'Publish…' }));
  const s = await screen.findByRole('region', { name: `Publish Innovation version ${version}` });
  await waitFor(() => expect(within(s).getByText(/^It publishes/)).toBeInTheDocument());
  return s;
}
const press = (user: User, s: HTMLElement) => user.click(within(s).getByRole('button', { name: /^Publish Innovation version/ }));

describe('discarded by a colleague', () => {
  it('my change waits with their name, the words I had begun elsewhere stay, and "Reapply mine" sends it', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await user.type(box(/^Short name/), 'A short name that is far too long');
    fake().otherAdminDiscards();
    await reword(user, 'What is the price?');
    const bar = await screen.findByText(/^Bea Lin discarded the draft\. You see the draft as it is now\./);
    expect(bar).toHaveTextContent('Your change is still waiting: Question (“What is the price?”).');
    expect(box(/^Short name/)).toHaveValue('A short name that is far too long');
    expect(label()).toBe('What will it cost?');
    await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect(label()).toBe('What is the price?'));
    expect(screen.queryByText(/discarded the draft/)).toBeNull();
  });
});

describe('publishing', () => {
  it('a new draft with the same number is not published: it can be read again, and what I look at is it', async () => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await reword(user, 'What is the price?');
    const s = await openStep(user);
    fake().openDraft('innovation', 'Bea Lin');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'Theirs?' } });
    await press(user, s);
    expect(await within(s).findByText(/^It was not published: the draft changed/)).toBeInTheDocument();
    await user.click(within(s).getByRole('button', { name: 'Read the draft again' }));
    expect(await screen.findByText('The form was loaded again. You see the draft as it is now.')).toBeInTheDocument();
    await waitFor(() => expect(box(/^Question/)).toHaveValue('Theirs?'));
    expect(fake().versions.get('innovation')).toHaveLength(1);
  });

  it.each([
    ['the number the draft has now', 1],
    ['the number that was sent (a server of before)', 0],
  ])('at the same moment as a colleague, told %s: the same message and "Read the draft again"', async (_, more) => {
    const user = userEvent.setup();
    await openEditor(fake(), COST);
    await reword(user, 'What is the price?');
    const s = await openStep(user);
    const real = api.defaults.adapter as unknown as (c: { url?: string }) => Promise<unknown>;
    let first = true;
    api.defaults.adapter = (async (c: { url?: string }) => {
      if (!first || !/draft\/publish$/.test(c.url ?? '')) return real(c);
      first = false;
      const sent = fake().draftOf().revision;
      fake().otherAdminPublishes('Theirs');
      const error = { code: 'CONFLICT', message: 'Someone published or edited this at the same moment.', entity: 'definition', currentVersion: sent + more };
      throw new AxiosError('Conflict', '409', c as never, {}, { status: 409, data: { error }, statusText: '', headers: {}, config: c as never });
    }) as never;
    await press(user, s);
    expect(await within(s).findByText(/^It was not published: the draft changed/)).toBeInTheDocument();
    await user.click(within(s).getByRole('button', { name: 'Read the draft again' }));
    expect(await screen.findByText(/^The draft was read again/)).toBeInTheDocument();
    expect(fake().versions.get('innovation')).toHaveLength(2);
    expect(fake().versions.get('innovation')?.[1]?.publishedBy).toBe('Bea Lin');
  });
});
