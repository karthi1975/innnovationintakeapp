import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LOCAL_CONTROL_OFF, type LocalControlsDto, type LocalControlSwitches, type LocalPathsDto, type LocalStatusDto } from '@intake/shared/api/localControls';
import type { InternalAxiosRequestConfig } from 'axios';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { api } from '../../../services/api.ts';
import { renderWithProviders } from '../../../test/renderWithProviders.tsx';
import { mockDirectory } from '../directory.ts';
import { MockBanner } from '../MockBanner.tsx';
import { usePersonaStore } from '../personaStore.ts';
import { TestControls } from './TestControls.tsx';

let switches: LocalControlSwitches;
let calls: { method: string; url: string; body: unknown }[];
let fail: boolean;
let status: LocalStatusDto;
let paths: LocalPathsDto;
let original: typeof api.defaults.adapter;

const dto = (): LocalControlsDto => ({
  switches: { ...switches },
  onCount: (Object.keys(switches) as (keyof LocalControlSwitches)[]).filter((k) => switches[k] !== LOCAL_CONTROL_OFF[k]).length,
});

beforeEach(() => {
  original = api.defaults.adapter;
  switches = { ...LOCAL_CONTROL_OFF };
  calls = [];
  fail = false;
  status = { aiKeyFound: false, sampleSetup: true, sampleSetupVersion: 2 };
  paths = {
    items: [
      { id: 'P13', title: 'Sign off a domain review, or assign it to yourself', persona: { id: 'reviewer-security', name: 'Dana Cho' }, link: '/submissions/abc/domains/security', requestTitle: 'Visitor badge printing for the east lobby' },
      { id: 'P36', title: 'Turn test switches on', persona: { id: 'sam-ortiz', name: 'Sam Ortiz' }, link: '/local/controls', note: 'Needs the AI key.' },
    ],
  };
  mockDirectory.setDown(false);
  usePersonaStore.setState({ personaId: 'ana-shah' });
  api.defaults.adapter = (async (config: InternalAxiosRequestConfig) => {
    const method = String(config.method);
    const body: unknown = typeof config.data === 'string' ? JSON.parse(config.data) : undefined;
    calls.push({ method, url: String(config.url), body });
    if (config.url === '/local/status') return { data: status, status: 200, statusText: '', headers: {}, config };
    if (config.url === '/local/paths') return { data: paths, status: 200, statusText: '', headers: {}, config };
    if (fail && method !== 'get') return Promise.reject(Object.assign(new Error('boom'), { isAxiosError: true }));
    if (method === 'put') {
      const b = body as { switch: keyof LocalControlSwitches; value: never };
      (switches as Record<string, string>)[b.switch] = b.value;
    }
    if (method === 'delete') switches = { ...LOCAL_CONTROL_OFF };
    return { data: dto(), status: 200, statusText: '', headers: {}, config };
  }) as never;
});
afterEach(() => {
  if (original !== undefined) api.defaults.adapter = original;
  usePersonaStore.setState({ personaId: null });
  mockDirectory.setDown(false);
});

describe('Test controls page', () => {
  it('shows every switch with its current value in words, and says these only simulate failures', async () => {
    switches.ai = 'timesOut';
    renderWithProviders(<TestControls />);
    expect(screen.getByRole('heading', { name: 'Local test controls' })).toBeInTheDocument();
    expect(screen.getByText(/only simulate failures on this local run/i)).toBeInTheDocument();
    expect(screen.getByText(/sample data is not real/i)).toBeInTheDocument();
    const ai = await screen.findByRole('radiogroup', { name: 'AI' });
    expect(within(ai).getByRole('radio', { name: /Times out/ })).toBeChecked();
    expect(screen.getByText('AI is now: Times out')).toBeInTheDocument();
    for (const name of ['Virus check', 'Uploads', 'Scoring', 'Directory']) {
      expect(screen.getByRole('radiogroup', { name })).toBeInTheDocument();
    }
    expect(screen.getByText('Virus check is now: Normal')).toBeInTheDocument();
    expect(screen.getByText('Uploads is now: Available')).toBeInTheDocument();
    expect(screen.getByText('Directory is now: Up')).toBeInTheDocument();
  });

  it('has a Sponsor picker switch on the approved list by default, with the approved wording, and Turn all off returns it', async () => {
    renderWithProviders(<TestControls />);
    const group = await screen.findByRole('radiogroup', { name: 'Sponsor picker' });
    expect(within(group).getByRole('radio', { name: 'Approved list' })).toBeChecked();
    expect(screen.getByText('Changes how the sponsor question is answered on this local run. The approved list is how the app works for real. Directory search is the old picker, kept for testing only.')).toBeInTheDocument();
    await userEvent.click(within(group).getByRole('radio', { name: 'Directory search (mock testing only)' }));
    expect(calls.find((c) => c.method === 'put')).toMatchObject({ body: { switch: 'sponsorPicker', value: 'directory' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Sponsor picker is now Directory search (mock testing only).'));
    await userEvent.click(screen.getByRole('button', { name: 'Turn all off' }));
    await waitFor(() => expect(screen.getByText('Sponsor picker is now: Approved list')).toBeInTheDocument());
  });

  it('one choice changes one switch on the server and the page confirms it in a status region', async () => {
    renderWithProviders(<TestControls />);
    const group = await screen.findByRole('radiogroup', { name: 'Virus check' });
    await userEvent.click(within(group).getByRole('radio', { name: /Not answering/ }));
    expect(calls.find((c) => c.method === 'put')).toMatchObject({ url: '/local/controls', body: { switch: 'virusCheck', value: 'notAnswering' } });
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Virus check is now Not answering.'));
    expect(screen.getByText('Virus check is now: Not answering')).toBeInTheDocument();
  });

  it('"Turn all off" turns every switch off and confirms', async () => {
    switches.ai = 'unavailable';
    switches.scoring = 'off';
    renderWithProviders(<TestControls />);
    await screen.findByText('AI is now: Unavailable');
    await userEvent.click(screen.getByRole('button', { name: 'Turn all off' }));
    expect(calls.some((c) => c.method === 'delete')).toBe(true);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('All switches are off.'));
    expect(screen.getByText('AI is now: Normal')).toBeInTheDocument();
    expect(screen.getByText('Scoring is now: Allowed')).toBeInTheDocument();
  });

  it('the directory switch drives the sample directory in this browser, and turning all off restores it', async () => {
    renderWithProviders(<TestControls />);
    const group = await screen.findByRole('radiogroup', { name: 'Directory' });
    await userEvent.click(within(group).getByRole('radio', { name: /Down/ }));
    expect(mockDirectory.down()).toBe(true);
    expect(screen.getByText('Directory is now: Down')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'put')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Turn all off' }));
    await waitFor(() => expect(mockDirectory.down()).toBe(false));
  });

  it('tells the tester when a change did not go through, and keeps the old value', async () => {
    renderWithProviders(<TestControls />);
    const group = await screen.findByRole('radiogroup', { name: 'Scoring' });
    fail = true;
    await userEvent.click(within(group).getByRole('radio', { name: /Off/ }));
    expect(await screen.findByText(/could not change Scoring/i)).toBeInTheDocument();
    expect(screen.getByText('Scoring is now: Allowed')).toBeInTheDocument();
  });

  it('has no axe violations', async () => {
    const { container } = renderWithProviders(<TestControls />);
    await screen.findByRole('radiogroup', { name: 'AI' });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('Status lines and the jump-to-a-path list', () => {
  it('says in words whether the AI key was found (yes or no only) and whether the sample set-up is on', async () => {
    renderWithProviders(<TestControls />);
    expect(await screen.findByText('AI key found: no')).toBeInTheDocument();
    expect(screen.getByText('Sample set-up of IT-domain requirements: on (version 2)')).toBeInTheDocument();
  });

  it('shows yes for the key and off for the sample set-up when that is so', async () => {
    status = { aiKeyFound: true, sampleSetup: false };
    renderWithProviders(<TestControls />);
    expect(await screen.findByText('AI key found: yes')).toBeInTheDocument();
    expect(screen.getByText('Sample set-up of IT-domain requirements: off')).toBeInTheDocument();
  });

  it('lists each path with its title, the person to switch to and a link that opens it', async () => {
    renderWithProviders(<TestControls />);
    const list = await screen.findByRole('list', { name: 'Sample paths' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText(/P13/)).toBeInTheDocument();
    expect(within(items[0]!).getByText(/Sign off a domain review/)).toBeInTheDocument();
    expect(within(items[0]!).getByText(/Visitor badge printing/)).toBeInTheDocument();
    const link = within(items[0]!).getByRole('link', { name: /Open as Dana Cho/ });
    expect(link).toHaveAttribute('href', '/submissions/abc/domains/security');
    expect(within(items[1]!).getByText('Needs the AI key.')).toBeInTheDocument();
  });

  it('opening a path switches to its person first', async () => {
    renderWithProviders(<TestControls />);
    const list = await screen.findByRole('list', { name: 'Sample paths' });
    await userEvent.click(within(list).getByRole('link', { name: /Open as Dana Cho/ }));
    expect(usePersonaStore.getState().personaId).toBe('reviewer-security');
  });

  it('says so when the paths could not be read, and does not break the switches', async () => {
    paths = undefined as never;
    renderWithProviders(<TestControls />);
    expect(await screen.findByRole('radiogroup', { name: 'AI' })).toBeInTheDocument();
    expect(await screen.findByText(/could not read the sample paths/i)).toBeInTheDocument();
  });
});

describe('Banner link', () => {
  it('reads "Test controls" when nothing is on', async () => {
    renderWithProviders(<MockBanner />);
    expect(await screen.findByRole('link', { name: 'Test controls' })).toHaveAttribute('href', '/local/controls');
  });

  it('reads "Test controls (n on)" counting the server switches and this browser\'s directory switch', async () => {
    switches.ai = 'slow';
    switches.uploads = 'off';
    renderWithProviders(<MockBanner />);
    expect(await screen.findByRole('link', { name: 'Test controls (2 on)' })).toBeInTheDocument();
    act(() => mockDirectory.setDown(true));
    expect(await screen.findByRole('link', { name: 'Test controls (3 on)' })).toBeInTheDocument();
  });

  it('counts the sponsor picker when it is on directory search', async () => {
    switches.sponsorPicker = 'directory';
    renderWithProviders(<MockBanner />);
    expect(await screen.findByRole('link', { name: 'Test controls (1 on)' })).toBeInTheDocument();
  });

  it('asks nothing of the server before anyone is picked', () => {
    usePersonaStore.setState({ personaId: null });
    renderWithProviders(<MockBanner />);
    expect(screen.getByRole('link', { name: 'Test controls' })).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

describe('Route', () => {
  it('/local/controls shows the page on the mock platform', async () => {
    const { renderApp } = await import('../../../test/renderApp.tsx');
    renderApp('/local/controls');
    expect(await screen.findByRole('heading', { name: 'Local test controls' })).toBeInTheDocument();
  });
});
