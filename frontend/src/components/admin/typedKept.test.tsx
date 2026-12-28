/** Typed words in a text box are kept, and judged against the version the person started from (see `typing.ts`). */
import type { Contact } from '@intake/shared/definitions/doors';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo, useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { CommitInput } from './controls.tsx';
import { ContactFields, ContactList } from './doors/ContactFields.tsx';
import { TypingContext, type ScreenVersion, type TypingApi } from './typing.ts';

/** A stand-in editor: each snapshot is a new revision, so a test can tell which one a send was judged against. */
function fakeTyping() {
  let rev = 1;
  const sent: { judgedAgainst: number | null; what: string }[] = [];
  let inside: ScreenVersion | null = null;
  const keeps: boolean[] = [];
  const api: TypingApi = {
    snapshot: () => ({ rev: (rev += 1), revs: {} }),
    withSeen: (v, run) => {
      inside = v;
      try {
        return run();
      } finally {
        inside = null;
      }
    },
    keep: (_id, on) => void keeps.push(on),
    resets: 0,
  };
  return { api, sent, record: (what: string) => sent.push({ judgedAgainst: inside?.rev ?? null, what }), keeps };
}

function Host({ api, children }: { api: TypingApi; children: ReactNode }) {
  const stable = useMemo(() => api, [api]);
  return <TypingContext.Provider value={stable}>{children}</TypingContext.Provider>;
}

function Box({ api, record, initial }: { api: TypingApi; record: (w: string) => void; initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <Host api={api}>
      <button onClick={() => setValue('Their words')}>they change it</button>
      <button onClick={() => setValue('words')}>it is saved as words</button>
      <CommitInput label="Box" value={value} onCommit={(t) => record(t)} />
    </Host>
  );
}

/** Pressing a page button without moving focus out of the box (the change comes from outside). */
const press = (name: string) =>
  act(async () => {
    screen.getByRole('button', { name }).click();
  });

describe('CommitInput: spaces at the end', () => {
  it('puts the trimmed words in the box when they are sent, and says nothing was changed under them after the own save', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Box api={t.api} record={t.record} initial="start" />);
    const box = screen.getByRole('textbox', { name: 'Box' });
    await user.clear(box);
    await user.type(box, 'words ');
    await user.tab();
    expect(box).toHaveValue('words');
    expect(t.sent.map((s) => s.what)).toEqual(['words']);
    await press('it is saved as words');
    expect(screen.queryByText(/Someone else changed this/)).toBeNull();
    expect(t.keeps.at(-1)).toBe(false);
  });

  it('a send that ends in a conflict keeps the version it started from for the next blur', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Box api={t.api} record={t.record} initial="start" />);
    const box = screen.getByRole('textbox', { name: 'Box' });
    await user.clear(box);
    await user.type(box, 'Ada words ');
    await press('they change it');
    await user.tab(); // sent; the page answers with a conflict, so the value stays "Their words"
    await user.click(box);
    await user.tab(); // sent again
    expect(t.sent).toHaveLength(2);
    expect(t.sent[0]!.judgedAgainst).not.toBeNull();
    expect(t.sent[1]!.judgedAgainst).toBe(t.sent[0]!.judgedAgainst);
  });
});

describe('CommitInput: typed back to the saved text', () => {
  it('drops the warning and the count of kept words, and a later typing session starts from a new version', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Box api={t.api} record={t.record} initial="start" />);
    const box = screen.getByRole('textbox', { name: 'Box' });
    await user.type(box, ' more');
    await press('they change it');
    expect(await screen.findByText(/Someone else changed this while you were typing/)).toBeInTheDocument();
    expect(t.keeps.at(-1)).toBe(true);
    await user.clear(box);
    await user.type(box, 'Their words');
    expect(screen.queryByText(/Someone else changed this/)).toBeNull();
    expect(t.keeps.at(-1)).toBe(false);
    await user.tab();
    expect(t.sent).toHaveLength(0);
    // later, a new session: it takes a new version
    await user.type(box, ' again');
    await user.tab();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]!.judgedAgainst).toBeGreaterThan(2);
  });

  it('typing back to the saved text and then on, without leaving, is a new session with a new version', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Box api={t.api} record={t.record} initial="start" />);
    const box = screen.getByRole('textbox', { name: 'Box' });
    await user.type(box, ' x'); // session 1 takes version 2
    await user.clear(box);
    await user.type(box, 'start'); // equals the saved text again
    await user.type(box, ' y'); // new session: version 3
    await user.tab();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]!.judgedAgainst).toBeGreaterThan(2);
  });

  it('says what is true: leaving the box sends the words and then they choose', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Box api={t.api} record={t.record} initial="start" />);
    await user.type(screen.getByRole('textbox', { name: 'Box' }), ' more');
    await press('they change it');
    expect(await screen.findByText(/Leaving the box sends them, and then you choose between theirs and yours\./)).toBeInTheDocument();
  });
});

describe('ContactFields', () => {
  function Contacts({ api, record }: { api: TypingApi; record: (c: Contact) => void }) {
    const [value, setValue] = useState<Contact | null>({ name: 'Old Name', email: 'old@example.org' });
    return (
      <Host api={api}>
        <button onClick={() => setValue({ name: 'Bo Name', email: 'bo@example.org' })}>they change it</button>
        <ContactFields label="Owner" value={value} onCommit={record} />
      </Host>
    );
  }
  it('keeps typed words when the saved contact changes, warns, and sends them judged against where typing began', async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    renderWithProviders(<Contacts api={t.api} record={() => t.record('contact')} />);
    const name = screen.getByRole('textbox', { name: 'Owner: name' });
    await user.clear(name);
    await user.type(name, 'Ada Name');
    await act(async () => {
      screen.getByRole('button', { name: 'they change it' }).click();
    });
    expect(name).toHaveValue('Ada Name');
    expect(screen.getByRole('textbox', { name: 'Owner: email' })).toHaveValue('bo@example.org'); // not typed in: follows
    expect(await screen.findByText(/Someone else changed this while you were typing/)).toBeInTheDocument();
    expect(t.keeps.at(-1)).toBe(true);
    await user.tab();
    expect(t.sent).toHaveLength(1);
    expect(t.sent[0]!.judgedAgainst).not.toBeNull();
  });
});
describe('ContactList', () => {
  it("keeps typed words in a contact when another administrator changes that contact's email", async () => {
    const user = userEvent.setup();
    const t = fakeTyping();
    function List() {
      const [contacts, setContacts] = useState<Contact[]>([{ name: 'Old Name', email: 'old@example.org' }]);
      return (
        <Host api={t.api}>
          <button onClick={() => setContacts([{ name: 'Bo Name', email: 'bo@example.org' }])}>they change it</button>
          <ContactList label="Owner" contacts={contacts} onChange={() => undefined} />
        </Host>
      );
    }
    renderWithProviders(<List />);
    const name = screen.getByRole('textbox', { name: 'Owner 1: name' });
    await user.clear(name);
    await user.type(name, 'Ada Name');
    await press('they change it');
    expect(screen.getByRole('textbox', { name: 'Owner 1: name' })).toHaveValue('Ada Name');
    expect(screen.getByRole('textbox', { name: 'Owner 1: email' })).toHaveValue('bo@example.org');
  });
});
void vi;
