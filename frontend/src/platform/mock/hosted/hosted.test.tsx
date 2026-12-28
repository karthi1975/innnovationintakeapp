export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import type { PlatformContract } from '../../types.ts';
import { PERSONA_STORAGE_KEY, usePersonaStore } from '../personaStore.ts';
import * as hosted from './index.ts';
import { SESSION_END_KEY, SIGNED_IN_MARK_KEY, useHostedSession } from './sessionStore.ts';

const { PlatformAuthGate, PlatformBanner } = hosted;
const BANNER_MESSAGE = 'Made-up data only. Do not enter real patient or personal information.';
const EXPIRED = 'You were signed out after one hour. Sign in again to continue.';
/** Signed out, and the hour is not known to be why. */
const ENDED = 'You are signed out. Sign in again to continue.';
const WRONG = 'The user name or password is not right.';

type Reply = { status: number; body?: unknown };
type Handler = (init: RequestInit | undefined) => Reply;
let calls: { url: string; init: RequestInit | undefined }[] = [];
let routes: Record<string, Handler> = {};

const json = (r: Reply): Response =>
  new Response(r.status === 204 ? null : JSON.stringify(r.body ?? {}), { status: r.status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  usePersonaStore.setState({ personaId: null });
  useHostedSession.setState({ phase: 'checking', username: null, expiredNotice: false, hourOver: false });
  calls = [];
  routes = {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      const h = routes[`${init?.method ?? 'GET'} ${url}`];
      if (!h) return json({ status: 404 });
      return json(h(init));
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

const signedIn: Handler = () => ({ status: 200, body: { signedIn: true, username: 'tester-one', expiresAt: '2030-01-01T00:00:00Z' } });
/** A session whose hour is over by the time it is refused. */
const signedInToTheEnd: Handler = () => ({ status: 200, body: { signedIn: true, username: 'tester-one', expiresAt: '2020-01-01T00:00:00Z' } });
const notSignedIn: Handler = () => ({ status: 401, body: { signedIn: false } });

function renderGate() {
  return renderWithProviders(
    <PlatformAuthGate>
      <PlatformBanner />
      <p>the app</p>
    </PlatformAuthGate>,
  );
}

describe('hosted platform: contract and hidden controls', () => {
  it('satisfies the platform contract and has no test controls page', () => {
    const contract: PlatformContract = hosted;
    expect(contract.platformKind).toBe('mock');
    expect(hosted.PlatformTestControls).toBeNull();
    expect(hosted.platformDocumentTitle('Home')).toBe('[TEST] Home');
  });
});

describe('hosted sign-in page', () => {
  beforeEach(() => {
    routes['GET /access/session'] = notSignedIn;
  });

  it('shows the TEST SITE banner with the exact message above a labelled form, and no person picker', async () => {
    renderGate();
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    expect(within(banner).getByText('TEST SITE')).toBeInTheDocument();
    expect(within(banner).getByText(BANNER_MESSAGE)).toBeInTheDocument();
    expect(screen.queryByText('MOCK MODE')).toBeNull();
    expect(screen.queryByRole('link', { name: /design gallery|test controls/i })).toBeNull();
    expect(screen.queryByText('Pick who to be')).toBeNull();
    expect(screen.queryByText('the app')).toBeNull();
    expect(document.title).toBe('[TEST] Sign in');
  });

  it('has real labels, no placeholders, the right autocomplete values, and passes axe', async () => {
    const { container } = renderGate();
    await screen.findByRole('heading', { name: /sign in/i });
    const user = screen.getByLabelText('User name');
    const pass = screen.getByLabelText('Password');
    expect(user).toHaveAttribute('autocomplete', 'username');
    expect(pass).toHaveAttribute('autocomplete', 'current-password');
    expect(pass).toHaveAttribute('type', 'password');
    expect(user).not.toHaveAttribute('placeholder');
    expect(pass).not.toHaveAttribute('placeholder');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('submits on Enter with the typed user name and password, then shows the person picker', async () => {
    routes['POST /access/sign-in'] = () => ({ status: 204 });
    const u = userEvent.setup();
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'tester-one');
    await u.type(screen.getByLabelText('Password'), 'fake-pass-1{Enter}');
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    const post = calls.find((c) => c.url === '/access/sign-in');
    expect(post?.init?.method).toBe('POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ username: 'tester-one', password: 'fake-pass-1' });
    expect(new Headers(post?.init?.headers).get('content-type')).toMatch(/application\/json/);
  });

  it('wrong credentials: one message that never says which, announced, with focus moved to it', async () => {
    routes['POST /access/sign-in'] = () => ({ status: 401, body: { error: 'invalid' } });
    const u = userEvent.setup();
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'tester-one');
    await u.type(screen.getByLabelText('Password'), 'nope{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(WRONG);
    expect(alert).not.toHaveTextContent(/user name is|password is wrong|no such/i);
    await waitFor(() => expect(alert).toHaveFocus());
    expect(screen.queryByText('Pick who to be')).toBeNull();
    // the typed user name is kept so the person can fix the password
    expect(screen.getByLabelText('User name')).toHaveValue('tester-one');
  });

  it('too many tries: a plain message with the wait in minutes', async () => {
    routes['POST /access/sign-in'] = () => ({ status: 429, body: { error: 'tooMany', retryAfterSeconds: 840 } });
    const u = userEvent.setup();
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'a');
    await u.type(screen.getByLabelText('Password'), 'b{Enter}');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many tries. Wait 14 minutes, then try again.');
    await waitFor(() => expect(alert).toHaveFocus());
  });

  it('too many tries: a short wait reads as 1 minute', async () => {
    routes['POST /access/sign-in'] = () => ({ status: 429, body: { error: 'tooMany', retryAfterSeconds: 20 } });
    const u = userEvent.setup();
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'a');
    await u.type(screen.getByLabelText('Password'), 'b{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait 1 minute, then try again.');
  });

  it('a server that cannot be reached gives a plain message, not a crash', async () => {
    const u = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/access/session') return json({ status: 401 });
      throw new TypeError('network down');
    }));
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'a');
    await u.type(screen.getByLabelText('Password'), 'b{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not reach the test site/i);
  });

  it('does not ask again for a blank field and keeps the page unchanged', async () => {
    const u = userEvent.setup();
    renderGate();
    await u.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(calls.some((c) => c.url === '/access/sign-in')).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent(/enter your user name and password/i);
  });
});

describe('hosted banner after sign-in', () => {
  it('on a signed-in load: shows the person picker with the TEST SITE banner, the user name and Sign out of the test site', async () => {
    routes['GET /access/session'] = signedIn;
    renderGate();
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    expect(within(banner).getByText('TEST SITE')).toBeInTheDocument();
    expect(within(banner).getByText(BANNER_MESSAGE)).toBeInTheDocument();
    expect(within(banner).getByText(/tester-one/)).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'Sign out of the test site' })).toBeInTheDocument();
    expect(screen.getAllByRole('region', { name: 'Test site notice' })).toHaveLength(1);
    expect(document.title).toBe('[TEST] Pick who to be');
  });

  it('on an app page: same banner text, acting-as and Switch person stay, no gallery or test-controls link', async () => {
    routes['GET /access/session'] = signedIn;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    expect(await screen.findByText('the app')).toBeInTheDocument();
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    expect(within(banner).getByText(BANNER_MESSAGE)).toBeInTheDocument();
    expect(within(banner).getByText('Acting as Ana Shah (BA)')).toBeInTheDocument();
    expect(within(banner).getByRole('button', { name: 'Switch person' })).toBeInTheDocument();
    expect(within(banner).queryByRole('link')).toBeNull();
    expect(screen.queryByText(/test controls/i)).toBeNull();
    expect(await axe(banner, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });

  it('Sign out posts to the server, clears the person and returns to the sign-in page without the expiry line', async () => {
    routes['GET /access/session'] = signedIn;
    routes['POST /access/sign-out'] = () => ({ status: 204 });
    usePersonaStore.setState({ personaId: 'ana-shah' });
    const u = userEvent.setup();
    renderGate();
    await u.click(await screen.findByRole('button', { name: 'Sign out of the test site' }));
    expect(await screen.findByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/access/sign-out' && c.init?.method === 'POST')).toBe(true);
    expect(screen.queryByText(EXPIRED)).toBeNull();
    expect(sessionStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
    expect(screen.queryByText('the app')).toBeNull();
  });
});

describe('hosted signed-out redirect (expired session)', () => {
  it('a 401 from the gate sends the person to the sign-in page with the expiry line and does NOT clear the chosen person', async () => {
    routes['GET /access/session'] = signedInToTheEnd;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    expect(await screen.findByText('the app')).toBeInTheDocument();
    // the session ends; the api client's 401 handler runs
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    // The app stays mounted (so typed answers survive) but hidden and inert: never seen, never focusable (W2).
    expect(screen.getByText('the app')).not.toBeVisible();
    expect(screen.getByText('the app').closest('[inert]')).not.toBeNull();
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
    expect(screen.getByRole('region', { name: 'Test site notice' })).toHaveTextContent(BANNER_MESSAGE);
    // nothing alarming: the line is calm, not an alert
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('after signing in again the same person is still chosen and the app returns', async () => {
    routes['GET /access/session'] = signedInToTheEnd;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    await screen.findByText(EXPIRED);
    routes['POST /access/sign-in'] = () => ({ status: 204 });
    const u = userEvent.setup();
    await u.type(screen.getByLabelText('User name'), 'tester-one');
    await u.type(screen.getByLabelText('Password'), 'fake-pass-1{Enter}');
    expect(await screen.findByText('the app')).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED)).toBeNull();
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
  });

  it('a session that says not signed in on first load shows the sign-in page without the expiry line', async () => {
    routes['GET /access/session'] = notSignedIn;
    renderGate();
    await screen.findByRole('heading', { name: /sign in/i });
    expect(screen.queryByText(EXPIRED)).toBeNull();
  });

  it('a 401 while the site session is still good means the person is unknown: the person is cleared (today\'s behaviour)', async () => {
    routes['GET /access/session'] = signedIn;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    hosted.handleUnauthorized();
    await waitFor(() => expect(usePersonaStore.getState().personaId).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
  });

  it('when the session cannot be checked (network down) the person is left alone', async () => {
    routes['GET /access/session'] = signedIn;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    hosted.handleUnauthorized();
    await new Promise((r) => setTimeout(r, 20));
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
    expect(screen.getByText('the app')).toBeInTheDocument();
  });
});

describe('hosted banner content per state', () => {
  it('signed in with a person: all six items sit in one right-hand group, the message keeps its full text as a title', async () => {
    routes['GET /access/session'] = signedIn;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    const message = within(banner).getByText(BANNER_MESSAGE);
    expect(message).toHaveAttribute('title', BANNER_MESSAGE);
    const group = within(banner).getByText('Acting as Ana Shah (BA)').parentElement!.parentElement!;
    expect(within(group).getByRole('button', { name: 'Switch person' })).toBeInTheDocument();
    expect(within(group).getByText('Signed in as tester-one')).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Sign out of the test site' })).toBeInTheDocument();
  });

  it('sign-in page after the hour ended: only TEST SITE and the message; no person, no Switch person; person remembered', async () => {
    routes['GET /access/session'] = signedInToTheEnd;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    await screen.findByText(EXPIRED);
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    expect(within(banner).getByText('TEST SITE')).toBeInTheDocument();
    expect(within(banner).getByText(BANNER_MESSAGE)).toBeInTheDocument();
    expect(banner).not.toHaveTextContent(/Acting as/);
    expect(within(banner).queryByRole('button')).toBeNull();
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
  });

  it('a first visit shows the plain sign-in page, no person and no buttons in the banner', async () => {
    routes['GET /access/session'] = notSignedIn;
    renderGate();
    await screen.findByRole('heading', { name: /sign in/i });
    const banner = screen.getByRole('region', { name: 'Test site notice' });
    expect(within(banner).queryByRole('button')).toBeNull();
    expect(screen.queryByText(EXPIRED)).toBeNull();
  });
});

describe('signed-out line on a fresh load', () => {
  it('shows the line when a person is remembered but the cookie is no longer valid', async () => {
    routes['GET /access/session'] = notSignedIn;
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Test site notice' })).not.toHaveTextContent(/Acting as/);
  });

  it('shows the line when only the remembered signed-in marker exists', async () => {
    routes['GET /access/session'] = notSignedIn;
    sessionStorage.setItem(SIGNED_IN_MARK_KEY, '1');
    renderGate();
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
  });

  it('signing in writes the marker; a later fresh load with an invalid cookie then shows the line', async () => {
    routes['GET /access/session'] = notSignedIn;
    routes['POST /access/sign-in'] = () => ({ status: 204 });
    const u = userEvent.setup();
    const first = renderGate();
    await screen.findByRole('heading', { name: /sign in/i });
    expect(screen.queryByText(EXPIRED)).toBeNull();
    await u.type(screen.getByLabelText('User name'), 'tester-one');
    await u.type(screen.getByLabelText('Password'), 'fake-pass-1{Enter}');
    await waitFor(() => expect(sessionStorage.getItem(SIGNED_IN_MARK_KEY)).toBe('1'));
    first.unmount();
    useHostedSession.setState({ phase: 'checking', username: null, expiredNotice: false, hourOver: false });
    renderGate();
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
  });

  it('a deliberate sign out clears the marker, so the next sign-in page is plain', async () => {
    routes['GET /access/session'] = signedIn;
    routes['POST /access/sign-out'] = () => ({ status: 204 });
    const u = userEvent.setup();
    renderGate();
    await u.click(await screen.findByRole('button', { name: 'Sign out of the test site' }));
    await screen.findByRole('heading', { name: /sign in/i });
    expect(sessionStorage.getItem(SIGNED_IN_MARK_KEY)).toBeNull();
    expect(screen.queryByText(EXPIRED)).toBeNull();
  });
});

describe('the hour is said only when it is why (QA-known-problems 12)', () => {
  it('signed out in another tab: neutral words, the app and what was typed kept behind the page', async () => {
    routes['GET /access/session'] = signedIn; // the hour is far from over
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED)).toBeNull();
    expect(screen.getByText(/What you typed is still on this page/)).toBeInTheDocument();
    expect(screen.getByText('the app').closest('[inert]')).not.toBeNull();
    expect(usePersonaStore.getState().personaId).toBe('ana-shah');
  });

  it('after signing in on the page the end of the new session is learned, so the hour is said when it is over', async () => {
    routes['GET /access/session'] = notSignedIn;
    routes['POST /access/sign-in'] = () => {
      routes['GET /access/session'] = signedInToTheEnd;
      return { status: 204 };
    };
    const u = userEvent.setup();
    renderGate();
    await u.type(await screen.findByLabelText('User name'), 'tester-one');
    await u.type(screen.getByLabelText('Password'), 'fake-pass-1{Enter}');
    await waitFor(() => expect(localStorage.getItem(SESSION_END_KEY)).toBe(String(Date.parse('2020-01-01T00:00:00Z'))));
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
  });

  it('a fresh load knows it too, and a deliberate sign out forgets it', async () => {
    routes['GET /access/session'] = notSignedIn;
    sessionStorage.setItem(SIGNED_IN_MARK_KEY, '1');
    localStorage.setItem(SESSION_END_KEY, String(Date.now() - 1000));
    const first = renderGate();
    expect(await screen.findByText(EXPIRED)).toBeInTheDocument();
    first.unmount();
    useHostedSession.setState({ phase: 'checking', username: null, expiredNotice: false, hourOver: false });
    routes['GET /access/session'] = signedIn;
    routes['POST /access/sign-out'] = () => ({ status: 204 });
    renderGate();
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Sign out of the test site' }));
    await screen.findByRole('heading', { name: /sign in/i });
    expect(localStorage.getItem(SESSION_END_KEY)).toBeNull();
  });

  it("a clock on this computer that is wrong does not matter: the time left is counted from the server's own time", async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ signedIn: true, username: 'tester-one', expiresAt: '2020-01-01T01:00:00Z' }), { status: 200, headers: { 'content-type': 'application/json', date: 'Wed, 01 Jan 2020 00:00:00 GMT' } })));
    renderGate();
    await screen.findByRole('button', { name: 'Sign out of the test site' });
    const left = Number(localStorage.getItem(SESSION_END_KEY)) - Date.now();
    expect(left).toBeGreaterThan(59 * 60_000);
    expect(left).toBeLessThanOrEqual(60 * 60_000);
  });

  it.each([
    ['signed out there again', () => localStorage.removeItem(SESSION_END_KEY)],
    ['signed in there, the end not known here', () => localStorage.setItem(SESSION_END_KEY, String(Date.now() + 40 * 60_000))],
  ])('a new session began in another tab after this one saw its hour end: %s, neutral words', async (_, elsewhere) => {
    routes['GET /access/session'] = signedInToTheEnd; // this tab saw the first session, whose hour is over
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderGate();
    await screen.findByText('the app');
    elsewhere();
    routes['GET /access/session'] = notSignedIn;
    hosted.handleUnauthorized();
    expect(await screen.findByText(ENDED)).toBeInTheDocument();
    expect(screen.queryByText(EXPIRED)).toBeNull();
  });
});
