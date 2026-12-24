/**
 * The hour ends while a reviewer is typing on the review page (ARCH-evidence-desk ADR-E5, T18). The note box and the answer box are in memory only; they are
 * hidden and unreachable behind the sign-in page, and are the SAME elements, with their text, when the same account signs in again. The text in
 * the flag dialog is kept by its owner and the dialog returns with it. (Its own file because it replaces the platform gate for the whole file.)
 */
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import * as hosted from '../../platform/mock/hosted/index.ts';
import { useHostedSession } from '../../platform/mock/hosted/sessionStore.ts';
import { routes } from '../../router/routes.tsx';
import { FakeDoorsApi, requirementView, withDoorView } from '../../test/fakeDoorsApi.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { KeepFocusToolsAlive } from '../../components/common/AppDialog.tsx';
import { utahHealthTheme } from '../../theme/utahHealthTheme.ts';

// The api client's 401 handler is the hosted one here (the test alias is the plain mock, which would clear the person).
vi.mock('@platform', async () => {
  const mock = await vi.importActual<typeof import('../../platform/mock/index.ts')>('../../platform/mock/index.ts');
  const real = await vi.importActual<typeof import('../../platform/mock/hosted/index.ts')>('../../platform/mock/hosted/index.ts');
  return { ...mock, handleUnauthorized: real.handleUnauthorized };
});

const { PlatformAuthGate } = hosted;
type Handler = () => { status: number; body?: unknown };
let stub: Record<string, Handler> = {};
let fake: FakeReviewApi;
let doors: FakeDoorsApi;
const json = (r: { status: number; body?: unknown }): Response =>
  new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: { 'content-type': 'application/json' } });
const signedInAs = (name: string): Handler => () => ({ status: 200, body: { signedIn: true, username: name, expiresAt: '2030-01-01T00:00:00Z' } });
const notSignedIn: Handler = () => ({ status: 401, body: { signedIn: false } });
const allowed = { allowed: true, reasons: [] };

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
  useHostedSession.setState({ phase: 'checking', username: null, expiredNotice: false, lastAccount: null, leaving: false });
  stub = { 'GET /access/session': signedInAs('tester-one'), 'POST /access/sign-in': () => ({ status: 204 }), 'POST /access/sign-out': () => ({ status: 204 }) };
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => json(stub[`${init?.method ?? 'GET'} ${String(input)}`]?.() ?? { status: 404 })));
  fake = new FakeReviewApi();
  fake.install();
  withDoorView(fake.definition, 'sectioned');
  const r = requirementView({ requirementId: 'sec.q', domain: 'security', kind: 'questions', label: 'Security questions', viewId: 'doorv', answersFinalOnSave: true, actions: { saveAnswers: allowed } });
  fake.of('security').requirements = [r];
  doors = new FakeDoorsApi([r]);
  doors.install();
});
afterEach(() => {
  vi.unstubAllGlobals();
  doors.uninstall();
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

function renderGated() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: ['/submissions/r1/domains/security'] });
  return render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <PlatformAuthGate>
          <RouterProvider router={router} />
        </PlatformAuthGate>
      </FluentProvider>
    </QueryClientProvider>,
  );
}

async function endSession() {
  stub['GET /access/session'] = notSignedIn;
  act(() => hosted.handleUnauthorized());
  await screen.findByRole('heading', { name: /sign in to the test site/i });
}

async function signInAgain(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByLabelText('User name'), name);
  await user.type(screen.getByLabelText('Password'), 'fake-pass-1');
  stub['GET /access/session'] = signedInAs(name);
  await user.keyboard('{Enter}');
}

describe('the session ends under the review page', () => {
  it('keeps the note and the answer (the same elements) and the flag text (the dialog comes back with it) for the same account', async () => {
    const user = userEvent.setup();
    renderGated();
    await screen.findByRole('heading', { level: 1, name: /INN-2026-0007/ });
    const answer = (await screen.findByRole('textbox', { name: /Which tables are needed/ })) as HTMLTextAreaElement;
    const note = (await screen.findByRole('textbox', { name: /Comment \(optional\)/ })) as HTMLTextAreaElement;
    await user.type(answer, 'Only the users table.');
    await user.type(note, 'Looks fine to me.');
    await user.click(screen.getByRole('button', { name: 'Not for Security? Flag as misrouted…' }));
    const reason = within(await screen.findByRole('alertdialog')).getByRole('textbox') as HTMLTextAreaElement;
    await user.type(reason, 'Not ours, it holds no data.');

    expect([answer.isConnected, note.isConnected, reason.isConnected], 'before the session ends: answer, note, reason').toEqual([true, true, true]);
    await endSession();
    // still mounted, but nobody can see or reach it from the sign-in page
    for (const [el, text] of [[answer, 'Only the users table.'], [note, 'Looks fine to me.']] as const) {
      expect(el.isConnected, text).toBe(true);
      expect(el.value).toBe(text);
      expect(el.closest('[inert]')).not.toBeNull();
    }
    expect(screen.queryByRole('textbox', { name: /Comment/ })).toBeNull();
    // The dialog itself is closed while the sign-in page is up (an open modal would take the cursor from the sign-in fields); the words
    // it holds are kept by the flag control that owns it, and the dialog comes back with them.
    expect(screen.queryByRole('alertdialog', { hidden: true })).toBeNull();

    await signInAgain(user, 'Tester-One');
    // The page is back (no longer inert), behind the dialog that opened again: so its boxes are looked up with `hidden`.
    await waitFor(() => expect(note.closest('[inert]')).toBeNull());
    expect(screen.getByRole('textbox', { name: /Comment \(optional\)/, hidden: true })).toBe(note);
    expect(screen.getByRole('textbox', { name: /Which tables are needed/, hidden: true })).toBe(answer);
    expect(answer.value).toBe('Only the users table.');
    expect(note.value).toBe('Looks fine to me.');
    const back = within(await screen.findByRole('alertdialog')).getByRole('textbox') as HTMLTextAreaElement;
    expect(back.value).toBe('Not ours, it holds no data.');
    // Close the dialog: the person can reach both boxes again.
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('textbox', { name: /Comment \(optional\)/ })).toBe(note);
    expect(screen.getByRole('textbox', { name: /Which tables are needed/ })).toBe(answer);
    // Nothing of it went to browser storage (D-38).
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/Looks fine|users table|Not ours/);
  });
});
