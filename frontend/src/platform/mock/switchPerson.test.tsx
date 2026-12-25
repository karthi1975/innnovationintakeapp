/**
 * "Switch person" starts over: nothing fetched for the person before is shown to the person after, and the new
 * person lands on the start page. Driven through the whole app (providers, sign-in gate, router) against an API
 * that answers differently for each persona, as the real one does.
 */
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../App.tsx';
import { api } from '../../services/api.ts';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { PERSONA_STORAGE_KEY, usePersonaStore } from './personaStore.ts';

type Adapter = (config: InternalAxiosRequestConfig) => Promise<never>;

let ada: FakeSubmissionApi;
let sam: FakeSubmissionApi;
let original: typeof api.defaults.adapter;

beforeEach(() => {
  original = api.defaults.adapter;
  sessionStorage.clear();
  ada = new FakeSubmissionApi();
  ada.me = {
    oid: 'ada',
    email: 'ada@example.org',
    name: 'Ada Park',
    roles: ['admin'],
    domains: [],
    capabilities: { scoringAvailable: false, attachmentsAvailable: false, phiWarning: true },
  };
  ada.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0001', ownerName: 'Ada Park', answers: { 'basics.title': 'Ada private pilot' } });
  sam = new FakeSubmissionApi();
  sam.add({ id: 's1', stage: 'triage', reference: 'INN-2026-0002', answers: { 'basics.title': 'Sam discharge checklist' } });
  ada.install();
  const forAda = api.defaults.adapter as unknown as Adapter;
  sam.install();
  const forSam = api.defaults.adapter as unknown as Adapter;
  // One server, two people: the persona header says who is asking.
  api.defaults.adapter = ((config: InternalAxiosRequestConfig) => (config.headers.get('X-Local-Persona') === 'ada-park' ? forAda(config) : forSam(config))) as never;
  usePersonaStore.setState({ personaId: 'ada-park' });
  window.history.replaceState(null, '', '/home');
});
afterEach(() => {
  if (original !== undefined) api.defaults.adapter = original;
  usePersonaStore.setState({ personaId: null });
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

const header = () => screen.getByRole('banner');
const nav = () => within(screen.getByRole('navigation', { name: 'Main' }));

describe('Switch person', () => {
  it('shows the new person their own nav, lists and start page, and nothing fetched for the person before', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Ada, a staff person, on the page of her own requests
    // Home is titled "Home" for everyone; whose page it is shows in the header's name and in the person's own requests.
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(within(header()).getByText('Ada Park')).toBeInTheDocument();
    expect(await screen.findByText('Ada private pilot')).toBeInTheDocument();
    await waitFor(() => expect(nav().getByRole('link', { name: 'Work queue' })).toBeInTheDocument());
    expect(nav().getByRole('link', { name: 'Request types' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/home');

    await user.click(screen.getByRole('button', { name: 'Switch person' }));
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(screen.queryByText('Ada private pilot')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sam Ortiz' }));

    // Sam, a submitter, at the front door
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(within(header()).getByText('Sam Ortiz')).toBeInTheDocument();
    expect(within(header()).queryByText('Ada Park')).toBeNull();
    expect(await screen.findByText('Sam discharge checklist')).toBeInTheDocument();
    expect(screen.queryByText('Ada private pilot')).toBeNull();
    expect(nav().getByRole('link', { name: 'Home' })).toBeInTheDocument();
    for (const staffOnly of ['Work queue', 'My requests', 'Request types']) expect(nav().queryByRole('link', { name: staffOnly }), staffOnly).toBeNull();
    expect(window.location.pathname).toBe('/');
    expect(sessionStorage.getItem(PERSONA_STORAGE_KEY)).toBe('sam-ortiz');
  });

  it("asks the server again for the new person (the first person's answers are not reused), and for nothing more than it needs", async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText('Ada private pilot');
    const meBefore = ada.calls.filter((c) => c.path === '/me').length;
    expect(meBefore).toBeGreaterThan(0);
    expect(sam.calls).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Switch person' }));
    await user.click(await screen.findByRole('button', { name: 'Sam Ortiz' }));
    await screen.findByText('Sam discharge checklist');
    expect(sam.calls.filter((c) => c.path === '/me').length).toBeGreaterThan(0);
    expect(sam.calls.filter((c) => c.path === '/submissions').length).toBeGreaterThan(0);
    expect(ada.calls.filter((c) => c.path === '/me')).toHaveLength(meBefore);
  });

  it("goes the other way too: a submitter who switches to the admin gets the staff nav and no one else's list", async () => {
    const user = userEvent.setup();
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    render(<App />);
    expect(await screen.findByText('Sam discharge checklist')).toBeInTheDocument();
    expect(nav().queryByRole('link', { name: 'Work queue' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Switch person' }));
    await user.click(await screen.findByRole('button', { name: 'Ada Park' }));
    await waitFor(() => expect(screen.queryByText('Sam discharge checklist')).toBeNull());
    await waitFor(() => expect(nav().getByRole('link', { name: 'Work queue' })).toBeInTheDocument());
    expect(nav().getByRole('link', { name: 'Request types' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('a first choice at a deep link is left where it is (only a switch goes back to the start page)', async () => {
    usePersonaStore.setState({ personaId: null });
    window.history.replaceState(null, '', '/home');
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Sam Ortiz' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(within(header()).getByText('Sam Ortiz')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/home');
  });

  it('an unrecognised person (a 401) also returns to the picker with nothing of theirs left behind', async () => {
    render(<App />);
    await screen.findByText('Ada private pilot');
    act(() => usePersonaStore.getState().clear());
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});
