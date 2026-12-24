/** The picker offers the people the local server lists under its seed profile, and the built-in list when it cannot be read. */
import { renderHook, screen, waitFor } from '@testing-library/react';
import { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../../services/api.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import * as mock from './index.ts';
import { MockBanner } from './MockBanner.tsx';
import { PERSONAS, personasFromServer } from './personas.ts';
import { roleLabelOf } from '../types.ts';
import { usePersonaStore } from './personaStore.ts';

const { PlatformAuthGate } = mock;

const SERVER_LIST = [
  { id: 'sam-ortiz', name: 'Sam Ortiz', email: 's@example.test', roles: ['submitter'], hint: 'Requester A: has a draft' },
  { id: 'bea-lin', name: 'Bea Lin', email: 'b@example.test', roles: ['ba'], hint: 'Intake coordinator: handles exceptions, sends requests to governance, records the decision' },
  { id: 'reviewer-data', name: 'Dev Patel', email: 'd@example.test', roles: ['domain:data'], hint: 'Data team: answers and signs off' },
  { id: 'ada-park', name: 'Ada Park', email: 'a@example.test', roles: ['admin'], hint: 'Admin: manages request types and questions' },
];

let original: typeof api.defaults.adapter;
const serve = (answer: (config: InternalAxiosRequestConfig) => unknown) => {
  api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
    const data = answer(config);
    if (data === undefined) throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {});
    return { data, status: 200, statusText: 'OK', headers: {}, config, request: {} };
  }) as never;
};
const gate = () => renderWithProviders(<PlatformAuthGate><p>the app</p></PlatformAuthGate>);

beforeEach(() => {
  original = api.defaults.adapter;
  sessionStorage.clear();
  usePersonaStore.setState({ personaId: null, personas: PERSONAS });
});
afterEach(() => {
  if (original !== undefined) api.defaults.adapter = original;
  usePersonaStore.setState({ personaId: null, personas: PERSONAS });
});

describe('persona picker reads the server list', () => {
  it('shows exactly the people the server lists, with the server hints', async () => {
    serve((c) => (c.url === '/local/personas' ? { items: SERVER_LIST } : undefined));
    gate();
    const bea = await screen.findByRole('button', { name: 'Bea Lin' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ana Shah' })).toBeNull());
    expect(bea).toHaveAccessibleDescription('Intake coordinator: handles exceptions, sends requests to governance, records the decision');
    expect(screen.getByRole('button', { name: 'Dev Patel' })).toHaveAccessibleDescription('Data team: answers and signs off');
    const names = ['Sam Ortiz', 'Bea Lin', 'Dev Patel', 'Ada Park'];
    for (const n of names) expect(screen.getByRole('button', { name: n })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Noor Haddad' })).toBeNull();
  });

  it('says in one line what each kind of person does today (Part 5)', async () => {
    serve((c) => (c.url === '/local/personas' ? { items: SERVER_LIST } : undefined));
    gate();
    await screen.findByRole('button', { name: 'Bea Lin' });
    await waitFor(() => expect(screen.getByText('Looks at the exceptions, sends requests to governance and records the decision.')).toBeInTheDocument());
    expect(screen.queryByText(/records a decision/)).toBeNull();
    expect(screen.queryByText(/exceptions only/)).toBeNull();
    expect(screen.queryByText(/records governance decisions/)).toBeNull();
  });

  it('says a reviewer signs off for their domain, and does not say they record a decision, on the built-in list', async () => {
    serve(() => undefined);
    gate();
    expect(await screen.findByText('Reviews requests that touch their domain and signs off for it.')).toBeInTheDocument();
    expect(screen.getByText('Reads new requests, asks the submitter questions, moves requests along, sends them to governance and records the decision.')).toBeInTheDocument();
  });

  it('QA C-3: names the group "Intake coordinator", not "BA", when the server lists a coordinator (the front-door profile)', async () => {
    serve((c) => (c.url === '/local/personas' ? { items: SERVER_LIST } : undefined));
    gate();
    await screen.findByRole('button', { name: 'Bea Lin' });
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Intake coordinator' })).toBeInTheDocument());
    expect(screen.queryByRole('heading', { level: 2, name: 'BA' })).toBeNull();
  });

  it('shows "Intake coordinator", not "BA", in the banner and as the header role for a server-listed coordinator', () => {
    usePersonaStore.setState({ personas: personasFromServer(SERVER_LIST)!, personaId: 'bea-lin' });
    renderWithProviders(<MockBanner />);
    expect(screen.getByText('Acting as Bea Lin (Intake coordinator)')).toBeInTheDocument();
    const { result } = renderHook(() => mock.useCurrentUser());
    expect(roleLabelOf(result.current!)).toBe('Intake coordinator');
  });

  it('keeps "BA" in the banner and header role for the built-in list', () => {
    usePersonaStore.setState({ personaId: 'bea-lin' });
    renderWithProviders(<MockBanner />);
    expect(screen.getByText('Acting as Bea Lin (BA)')).toBeInTheDocument();
    const { result } = renderHook(() => mock.useCurrentUser());
    expect(roleLabelOf(result.current!)).toBe('BA');
  });

  it('keeps the heading "BA" for the built-in list (the classic profile)', async () => {
    serve(() => undefined);
    gate();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('heading', { level: 2, name: 'BA' })).toBeInTheDocument();
  });

  it('keeps the built-in list when the endpoint cannot be read', async () => {
    serve(() => undefined);
    gate();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'Ana Shah' })).toHaveAccessibleDescription('Second analyst, for trying out assigning requests.');
    expect(usePersonaStore.getState().personas).toBe(PERSONAS);
  });

  it('keeps the built-in list when the server sends an empty or malformed list', async () => {
    serve(() => ({ items: [] }));
    gate();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'Ana Shah' })).toBeInTheDocument();
    expect(usePersonaStore.getState().personas).toBe(PERSONAS);
  });

  it('sends someone chosen earlier back to the picker when this server does not offer them', async () => {
    usePersonaStore.setState({ personaId: 'ana-shah' });
    serve((c) => (c.url === '/local/personas' ? { items: SERVER_LIST } : undefined));
    gate();
    expect(await screen.findByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(usePersonaStore.getState().personaId).toBeNull();
  });
});
