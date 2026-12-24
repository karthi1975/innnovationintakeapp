export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * The hour ends while a request form is open (QA-full-review W2): what was typed since the last save must survive, in
 * memory only, and be saved when the same site account signs in again. Another account, or a deliberate sign out,
 * must not leave anything of the last person on screen. Each test failed before the fix.
 */
import { FluentProvider } from '@fluentui/react-components';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { AppReasonDialog } from '../../../components/reviewer/AppReasonDialog.tsx';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutosaveTimingContext } from '../../../hooks/useAutosave.ts';
import { routes } from '../../../router/routes.tsx';
import { FakeSubmissionApi } from '../../../test/fakeSubmissionApi.ts';
import { KeepFocusToolsAlive } from '../../../components/common/AppDialog.tsx';
import { utahHealthTheme } from '../../../theme/utahHealthTheme.ts';
import { usePersonaStore } from '../personaStore.ts';
import * as hosted from './index.ts';
import { useHostedSession } from './sessionStore.ts';

// The api client's 401 handler is the hosted one here (the test alias is the plain mock, which would clear the person).
vi.mock('@platform', async () => {
  const mock = await vi.importActual<typeof import('../index.ts')>('../index.ts');
  const real = await vi.importActual<typeof import('./index.ts')>('./index.ts');
  return { ...mock, handleUnauthorized: real.handleUnauthorized };
});

const { PlatformAuthGate, PlatformBanner } = hosted;

type Handler = () => { status: number; body?: unknown };
let routesStub: Record<string, Handler> = {};
let fake: FakeSubmissionApi;
const json = (r: { status: number; body?: unknown }): Response =>
  new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: { 'content-type': 'application/json' } });
const signedInAs = (name: string): Handler => () => ({ status: 200, body: { signedIn: true, username: name, expiresAt: '2030-01-01T00:00:00Z' } });
const notSignedIn: Handler = () => ({ status: 401, body: { signedIn: false } });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
  useHostedSession.setState({ phase: 'checking', username: null, expiredNotice: false, lastAccount: null, leaving: false });
  routesStub = { 'GET /access/session': signedInAs('tester-one'), 'POST /access/sign-in': () => ({ status: 204 }), 'POST /access/sign-out': () => ({ status: 204 }) };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const h = routesStub[`${init?.method ?? 'GET'} ${String(input)}`];
      return json(h ? h() : { status: 404 });
    }),
  );
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => {
  vi.unstubAllGlobals();
  fake.uninstall();
});

function renderGatedForm(client = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  const router = createMemoryRouter(routes, { initialEntries: ['/submissions/d1/edit?step=1'] });
  return render(
    <QueryClientProvider client={client}>
      <FluentProvider theme={utahHealthTheme}>
        <KeepFocusToolsAlive />
        <AutosaveTimingContext.Provider value={{ debounceMs: 60_000, retryDelaysMs: [5, 5] }}>
          <PlatformAuthGate>
            <PlatformBanner />
            <RouterProvider router={router} />
          </PlatformAuthGate>
        </AutosaveTimingContext.Provider>
      </FluentProvider>
    </QueryClientProvider>,
  );
}

async function typeThenEndSession(user: ReturnType<typeof userEvent.setup>) {
  fake.addDraft({}, 'd1');
  renderGatedForm();
  await user.type(await screen.findByRole('textbox', { name: /short title for your idea/i }), 'Typed before the hour ended');
  // The server now refuses every save with a 401, as it does once the session has ended.
  fake.failSaves = Infinity;
  fake.failSavesWith = 'unauthorized';
  routesStub['GET /access/session'] = notSignedIn;
  act(() => hosted.handleUnauthorized());
  await screen.findByRole('heading', { name: /sign in to the test site/i });
}

async function signInAs(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(screen.getByLabelText('User name'), name);
  await user.type(screen.getByLabelText('Password'), 'fake-pass-1');
  // The retries during the typing above were refused with 401; the server accepts saves again once the person is in.
  fake.failSaves = 0;
  routesStub['GET /access/session'] = signedInAs(name);
  await user.keyboard('{Enter}');
}

describe('the session ends under an open form', () => {
  it('keeps the typed answer in memory, hidden and out of reach behind the sign-in page, and says so', async () => {
    const user = userEvent.setup();
    await typeThenEndSession(user);
    // Still mounted, so the words are not lost ...
    expect(screen.getByDisplayValue('Typed before the hour ended')).toBeInTheDocument();
    // ... but nobody can see, reach or read it from the sign-in page.
    expect(screen.queryByRole('textbox', { name: /short title for your idea/i })).toBeNull();
    expect(screen.getByDisplayValue('Typed before the hour ended').closest('[inert]')).not.toBeNull();
    expect(screen.getByDisplayValue('Typed before the hour ended')).not.toBeVisible();
    expect(screen.getByText(/still on this page/i)).toBeInTheDocument();
    // Nothing went to browser storage (D-38).
    expect(JSON.stringify({ ...localStorage })).not.toContain('Typed before');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Typed before');
  });

  it('signing in again as the same account shows the answer again and saves it', async () => {
    const user = userEvent.setup();
    await typeThenEndSession(user);
    await signInAs(user, 'Tester-One');
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toHaveValue('Typed before the hour ended'));
    await waitFor(() => expect(fake.submissions.get('d1')?.answers['basics.title']).toBe('Typed before the hour ended'));
  });

  it('after signing in again the tab title is the page\'s again and the cursor is back in the box it was in (F16)', async () => {
    const user = userEvent.setup();
    await typeThenEndSession(user);
    expect(document.title).toMatch(/sign in/i);
    await signInAs(user, 'tester-one');
    const box = await screen.findByRole('textbox', { name: /short title for your idea/i });
    await waitFor(() => expect(box).toHaveFocus());
    expect(document.title).not.toMatch(/sign in/i);
  });

  it('signing in as another account starts clean: nothing of the first person is kept or saved', async () => {
    const user = userEvent.setup();
    await typeThenEndSession(user);
    await signInAs(user, 'someone-else');
    await waitFor(() => expect(screen.getByRole('textbox', { name: /short title for your idea/i })).toHaveValue(''));
    expect(screen.queryByDisplayValue('Typed before the hour ended')).toBeNull();
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
  });

  it('a deliberate sign out removes the page and what was typed in it', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderGatedForm();
    await user.type(await screen.findByRole('textbox', { name: /short title for your idea/i }), 'Typed before signing out');
    await user.click(screen.getByRole('button', { name: 'Sign out of the test site' }));
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    expect(screen.queryByDisplayValue('Typed before signing out')).toBeNull();
    expect(screen.queryByText(/still on this page/i)).toBeNull();
  });

  it('the cache is emptied when another account signs in, and kept for the same account', async () => {
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    fake.addDraft({}, 'd1');
    renderGatedForm(client);
    await screen.findByRole('textbox', { name: /short title for your idea/i });
    client.setQueryData(['marker'], 'first person');
    routesStub['GET /access/session'] = notSignedIn;
    act(() => hosted.handleUnauthorized());
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    await signInAs(user, 'tester-one');
    await screen.findByRole('textbox', { name: /short title for your idea/i });
    expect(client.getQueryData(['marker'])).toBe('first person');
    routesStub['GET /access/session'] = notSignedIn;
    act(() => hosted.handleUnauthorized());
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    await user.clear(screen.getByLabelText('User name'));
    await user.clear(screen.getByLabelText('Password'));
    await signInAs(user, 'someone-else');
    await screen.findByRole('textbox', { name: /short title for your idea/i });
    expect(client.getQueryData(['marker'])).toBeUndefined();
  });

  it('a deliberate sign out with words still unsaved does not say the hour ran out, and nothing is sent afterwards (R11, R5)', async () => {
    const user = userEvent.setup();
    fake.addDraft({}, 'd1');
    renderGatedForm();
    await user.type(await screen.findByRole('textbox', { name: /short title for your idea/i }), 'Typed before signing out');
    // Saves are being refused (401) while the person signs out on purpose.
    fake.failSaves = Infinity;
    fake.failSavesWith = 'unauthorized';
    routesStub['GET /access/session'] = notSignedIn;
    await user.click(screen.getByRole('button', { name: 'Sign out of the test site' }));
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    act(() => hosted.handleUnauthorized());
    await new Promise((r) => setTimeout(r, 150));
    expect(screen.queryByText(/after one hour/i)).toBeNull();
    expect(screen.queryByText(/still on this page/i)).toBeNull();
    const sent = fake.patches().length;
    fake.failSaves = 0;
    await new Promise((r) => setTimeout(r, 150));
    expect(fake.patches()).toHaveLength(sent);
    expect(fake.submissions.get('d1')?.answers['basics.title']).toBeUndefined();
  });

  it('a fresh load with an ended session has no hidden app behind the sign-in page', async () => {
    routesStub['GET /access/session'] = notSignedIn;
    sessionStorage.setItem('intake.hosted.signedIn', '1');
    fake.addDraft({}, 'd1');
    renderGatedForm();
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    expect(screen.queryByRole('textbox', { name: /short title/i, hidden: true })).toBeNull();
    expect(screen.queryByText(/still on this page/i)).toBeNull();
  });
});

describe('a dialog is open when the session ends (portals go behind with the app)', () => {
  function Page() {
    const [open, setOpen] = useState(true);
    return open ? <AppReasonDialog title="Disqualify INN-1" reasonLabel="Why?" confirmLabel="Disqualify INN-1" onCancel={() => setOpen(false)} onConfirm={async () => undefined} /> : <p>closed</p>;
  }
  function renderDialogGate() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <FluentProvider theme={utahHealthTheme}>
          <KeepFocusToolsAlive />
          <PlatformAuthGate>
            <Page />
          </PlatformAuthGate>
        </FluentProvider>
      </QueryClientProvider>,
    );
  }

  it('keeps the dialog and its text, hidden and out of reach; the sign-in fields stay usable; the dialog returns after the same account signs in', async () => {
    const user = userEvent.setup();
    renderDialogGate();
    await user.type(await screen.findByRole('textbox', { name: /why/i }), 'A long reason I typed');
    routesStub['GET /access/session'] = notSignedIn;
    act(() => hosted.handleUnauthorized());
    await screen.findByRole('heading', { name: /sign in to the test site/i });
    // The dialog is really closed (an open modal keeps a focus trap that takes the cursor from the sign-in fields); its text is
    // kept by the page that owns it and is not in the document until the person is back.
    expect(screen.queryByRole('alertdialog', { hidden: true })).toBeNull();
    expect(screen.queryByDisplayValue('A long reason I typed')).toBeNull();
    expect(document.querySelector('[role="dialog"], [role="alertdialog"], [data-tabster*="modalizer"]')).toBeNull();
    // The sign-in fields are reachable by role, not aria-hidden or inert, and can be typed in.
    const name = screen.getByRole('textbox', { name: 'User name' });
    expect(name.closest('[inert], [aria-hidden="true"]')).toBeNull();
    await user.type(name, 'tester-one');
    expect(name).toHaveValue('tester-one');
    expect(screen.getByLabelText('Password').closest('[inert], [aria-hidden="true"]')).toBeNull();
    await user.type(screen.getByLabelText('Password'), 'fake-pass-1');
    routesStub['GET /access/session'] = signedInAs('tester-one');
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('alertdialog', { name: 'Disqualify INN-1' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: /why/i })).toHaveValue('A long reason I typed');
    // And it stays readable: the focus tools hide everything but the active dialog 250 ms after a dialog opens, so look again after that.
    await act(async () => { await new Promise((r) => setTimeout(r, 400)); });
    expect(screen.getByRole('alertdialog', { name: 'Disqualify INN-1' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: /why/i })).toHaveFocus();
  });
});
