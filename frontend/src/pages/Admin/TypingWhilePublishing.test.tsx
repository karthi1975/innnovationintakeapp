/** The form stays usable while a publish, or a read of the draft, is on its way: what is typed or held then is still there when the answer comes, and saves against the new draft. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { editorRegion, installFakeAdmin, nav, openEditor, selectQuestion } from '../../test/adminHarness.tsx';
import { seedDoors } from '../../test/doorsAdminFixture.ts';
import { api } from '../../services/api.ts';

const { fake } = installFakeAdmin();
type User = ReturnType<typeof userEvent.setup>;
type Adapter = (c: { url?: string; method?: string }) => Promise<{ data: { draft?: { entityRevs: unknown } } }>;

/**
 * Holds one call. `answer`: the server has done it, only its answer waits. `request`: it has not reached the server. As the real server does, a publish
 * keeps the revision of each item (the fake forgets them).
 */
function hold(path: RegExp, what: 'answer' | 'request' = 'answer', method = 'post'): () => void {
  const real = api.defaults.adapter as unknown as Adapter;
  let release = (): void => undefined;
  const gate = new Promise<void>((done) => (release = done));
  let used = false;
  api.defaults.adapter = (async (c: { url?: string; method?: string }) => {
    if (used || !path.test(c.url ?? '') || (c.method ?? 'get').toLowerCase() !== method) return real(c);
    used = true;
    if (what === 'request') await gate;
    const revs = structuredClone(fake().draftOf().entityRevs);
    const res = await real(c);
    if (/publish$/.test(c.url ?? '')) {
      fake().draftOf().entityRevs = revs;
      res.data.draft!.entityRevs = structuredClone(revs);
    }
    if (what === 'answer') await gate;
    return res;
  }) as never;
  return () => release();
}
const box = (name: RegExp) => within(editorRegion()).getByRole('textbox', { name });
const question = (id: string) =>
  fake()
    .draftOf()
    .definition.questions.find((q) => q.id === id)!;
const SIZE = 'How many people will use it?';
const WHY = /^Why we ask/;

async function readyToPublish(user: User): Promise<void> {
  await openEditor(fake());
  await selectQuestion(user, 'What will it cost?');
  await user.type(box(/^Question/), ' In total?');
  await user.tab();
  await screen.findByText(/^Saved /);
  await user.click(screen.getByRole('button', { name: 'Publish…' }));
}
const press = async (user: User): Promise<void> => user.click(await screen.findByRole('button', { name: 'Publish Innovation version 2' }));
/** Types in another item and stays in the box. */
async function typeOn(user: User, words = 'Budget'): Promise<HTMLElement> {
  await selectQuestion(user, SIZE);
  await user.type(box(WHY), words);
  return box(WHY);
}
/** The words are still there and being typed; more of them, and they save on the draft as it is now. */
async function goesOn(user: User, b: HTMLElement): Promise<void> {
  expect(b).toBeInTheDocument();
  expect(b).toHaveValue('Budget');
  expect(b).toHaveFocus();
  await user.type(b, ' line');
  await user.tab();
  await waitFor(() => expect(question('q.size').help).toBe('Budget line'));
  expect(screen.queryByText(/Bea Lin changed the question/)).toBeNull();
}

describe('Typing while a publish is on its way', () => {
  it('a: the words stay in the box, the keyboard stays in it, and they save on the new draft', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    const release = hold(/draft\/publish$/);
    await press(user);
    const b = await typeOn(user);
    release();
    await screen.findByText(/^Published Innovation version 2/);
    await goesOn(user, b);
    expect(fake().versions.get('innovation')).toHaveLength(2);
    expect(await screen.findByText(/Draft from version 2 · 1 change$/)).toBeInTheDocument();
  });

  it('a: a colleague who changed the same question after the publish is a conflict, not overwritten', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    const release = hold(/draft\/publish$/);
    await press(user);
    await typeOn(user);
    release();
    await screen.findByText(/^Published Innovation version 2/);
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.size', set: { help: 'Theirs' } });
    await user.tab();
    expect(await screen.findByText(/Bea Lin changed the question/)).toBeInTheDocument();
    expect(question('q.size').help).toBe('Theirs');
    await user.click(screen.getByRole('button', { name: 'Reapply mine' }));
    await waitFor(() => expect(question('q.size').help).toBe('Budget'));
  });

  it('b: an edit whose save failed keeps its "Try again", which saves it on the new draft', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    const release = hold(/draft\/publish$/);
    await press(user);
    await typeOn(user);
    fake().failEdits = 1;
    await user.tab();
    await screen.findByText('Not saved.');
    release();
    await screen.findByText(/^Published Innovation version 2/);
    expect(screen.getByText('Not saved.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(question('q.size').help).toBe('Budget'));
  });

  it('an edit saved before the answer comes stays on screen, and the older answer does not take it back', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    const release = hold(/draft\/publish$/);
    await press(user);
    await typeOn(user);
    await user.tab();
    await waitFor(() => expect(question('q.size').help).toBe('Budget'));
    release();
    await screen.findByText(/^Published Innovation version 2/);
    expect(box(WHY)).toHaveValue('Budget');
    expect(screen.getByText(/^Saved /)).toBeInTheDocument();
  });
});

describe('Typing while the draft is read again', () => {
  it('c: after a lost answer', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    fake().publishLost = 'after';
    await press(user);
    const release = hold(/\/draft$/, 'answer', 'get');
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    const b = await typeOn(user);
    release();
    await screen.findByText(/^Published Innovation version 2/);
    await goesOn(user, b);
  });

  it('d: "Read the draft again" on Try this rule', async () => {
    const user = userEvent.setup();
    fake().openDraft();
    fake().trial = () => ({ revision: fake().draftOf().revision, tried: 0, undecided: 0, perDomain: [], changed: [] });
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    const real = api.defaults.adapter as unknown as Adapter;
    // the page was read before the colleague's change
    let first = true;
    api.defaults.adapter = (async (c: { url?: string; method?: string }) => {
      const res = await real(c);
      if (first && /\/draft$/.test(c.url ?? '')) {
        first = false;
        const d = res.data.draft as unknown as { revision: number; definition: { questions: { id: string; label: string }[] } };
        d.revision -= 1;
        d.definition.questions.find((q) => q.id === 'q.cost')!.label = 'What will it cost?';
      }
      return res;
    }) as never;
    await openEditor(fake(), '?area=routingRule&item=d1');
    const again = await screen.findByRole('button', { name: 'Read the draft again' });
    const release = hold(/\/draft$/, 'answer', 'get');
    await user.click(again);
    const b = await typeOn(user);
    release();
    await within(nav()).findByRole('button', { name: /^What is the total cost/ });
    await goesOn(user, b);
  });

  it('e: another administrator had published', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    fake().otherAdminPublishes('Theirs');
    fake().draftOf().revision += 1;
    fake().publishLost = 'before';
    await press(user);
    const release = hold(/\/draft$/, 'answer', 'get');
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    const b = await typeOn(user);
    release();
    await screen.findByText(/Version 2 was published by Bea Lin/);
    await goesOn(user, b);
  });

  it('e: the refused publish, also with an edit that was not saved', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await press(user);
    const again = await screen.findByRole('button', { name: 'Read the draft again' });
    const release = hold(/\/draft$/, 'answer', 'get');
    await user.click(again);
    await typeOn(user);
    fake().failEdits = 1;
    await user.tab();
    await screen.findByText('Not saved.');
    await user.type(box(/^Short name/), 'Size');
    release();
    await screen.findByText('The draft was read again. Look at the changes, then publish.');
    expect(box(/^Short name/)).toHaveValue('Size');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    await user.tab();
    await waitFor(() => expect(question('q.size')).toMatchObject({ help: 'Budget', shortLabel: 'Size' }));
    expect(question('q.cost').label).toBe('What is the total cost?');
  });

  it('an import from the library', async () => {
    const user = userEvent.setup();
    seedDoors(fake());
    await openEditor(fake(), '?area=library');
    const release = hold(/import-library$/);
    await user.click((await within(editorRegion()).findAllByRole('button', { name: /^Import / })).find((x) => x.getAttribute('aria-disabled') !== 'true')!);
    const b = await typeOn(user);
    const before = fake().draftOf().definition.questions.length;
    release();
    await waitFor(() => expect(within(nav()).getByRole('button', { name: new RegExp(`^Questions \\(${before}\\)`) })).toBeInTheDocument());
    await goesOn(user, b);
  });
});

describe('A publish refused because the draft moved', () => {
  it('says "You changed the draft" for the person\'s own edit, and has nothing to read again', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    const release = hold(/draft\/publish$/, 'request');
    await press(user);
    await typeOn(user);
    await user.tab();
    await waitFor(() => expect(question('q.size').help).toBe('Budget'));
    release();
    expect(await screen.findByText('You changed the draft. Look at the changes, and publish when you are sure.')).toBeInTheDocument();
    expect(screen.queryByText(/Someone else/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Read the draft again' })).toBeNull();
    await press(user);
    await screen.findByText(/^Published Innovation version 2/);
  });

  it('says "Someone else" for a colleague\'s, and names nobody when the first publish went through after all: nothing is published twice', async () => {
    const user = userEvent.setup();
    await readyToPublish(user);
    fake().publishLost = 'before';
    await press(user);
    await user.click(await screen.findByRole('button', { name: 'Reload' }));
    await screen.findByText(/^It is not published yet\./);
    // the server finishes the first one now: as the real one does, it moves the draft on
    fake().otherAdminPublishes('', 'Ada Park');
    fake().draftOf().revision += 1;
    await user.click(await screen.findByRole('button', { name: /^Publish Innovation version \d$/ }));
    expect(await screen.findByText(/^The draft is not the same any more\. Read it again/)).toBeInTheDocument();
    expect(fake().versions.get('innovation')).toHaveLength(2);
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.cost', set: { label: 'What is the total cost?' } });
    await user.click(await screen.findByRole('button', { name: /^Publish Innovation version \d$/ }));
    expect(await screen.findByText(/^Someone else changed the draft\. Read it again/)).toBeInTheDocument();
  });
});
