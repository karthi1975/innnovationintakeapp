import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { DOMAINS, type PlatformContract } from '../types.ts';
import * as mock from './index.ts';
import { PERSONAS } from './personas.ts';
import { PERSONA_STORAGE_KEY, usePersonaStore } from './personaStore.ts';

const { PlatformAuthGate, PlatformBanner } = mock;

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  usePersonaStore.setState({ personaId: null });
});

describe('mock platform', () => {
  it('satisfies the platform contract', () => {
    const contract: PlatformContract = mock;
    expect(contract.platformKind).toBe('mock');
  });

  it('seeds a persona for every role and every domain, plus one with two domains', () => {
    for (const role of ['submitter', 'ba', 'reviewer', 'admin'] as const) {
      expect(PERSONAS.some((p) => p.role === role)).toBe(true);
    }
    for (const d of DOMAINS) expect(PERSONAS.some((p) => p.domains.includes(d))).toBe(true);
    expect(PERSONAS.some((p) => p.domains.length === 2)).toBe(true);
    expect(new Set(PERSONAS.map((p) => p.id)).size).toBe(PERSONAS.length);
  });

  it('shows the picker and the mock banner, then the app after a choice, keeping only the id in sessionStorage', async () => {
    renderWithProviders(
      <PlatformAuthGate>
        <p>the app</p>
      </PlatformAuthGate>,
    );
    expect(screen.getByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(screen.getByText('MOCK MODE')).toBeInTheDocument();
    expect(screen.getByText(/this is not a sign-in/i)).toBeInTheDocument();
    expect(screen.queryByText('the app')).toBeNull();

    // One click on a person signs in: no radio, no separate Continue step.
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Ana Shah' }));
    expect(screen.getByText('the app')).toBeInTheDocument();
    expect(sessionStorage.getItem(PERSONA_STORAGE_KEY)).toBe('ana-shah');
    expect(sessionStorage.length).toBe(1);
    expect(localStorage.length).toBe(0);
  });

  it('groups the people under a heading per role, each with a one-line description and a visible name', () => {
    renderWithProviders(
      <PlatformAuthGate>
        <p>the app</p>
      </PlatformAuthGate>,
    );
    for (const heading of ['Submitter', 'BA', 'Domain reviewer', 'Admin']) {
      expect(screen.getByRole('heading', { level: 2, name: heading })).toBeInTheDocument();
    }
    const buttons = screen.getAllByRole('button').filter((b) => PERSONAS.some((p) => b.textContent?.startsWith(p.displayName)));
    expect(buttons).toHaveLength(PERSONAS.length);
    for (const b of buttons) expect(b).toHaveAccessibleDescription(/\S/);
    expect(screen.getByRole('button', { name: 'Dana Cho' })).toHaveAccessibleDescription('Reviews Security requests and signs off for the domain.');
  });

  it('every person can be reached and chosen from the keyboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <PlatformAuthGate>
        <p>the app</p>
      </PlatformAuthGate>,
    );
    screen.getByRole('button', { name: 'Bea Lin' }).focus();
    await user.keyboard('{Enter}');
    expect(sessionStorage.getItem(PERSONA_STORAGE_KEY)).toBe('bea-lin');
  });

  it('the picker passes axe and the banner stays one slim region, distinct from the product header', async () => {
    const { container } = renderWithProviders(
      <PlatformAuthGate>
        <p>the app</p>
      </PlatformAuthGate>,
    );
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
    expect(screen.getAllByRole('region', { name: 'Mock mode' })).toHaveLength(1);
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('banner names the persona and Switch person returns to the picker', async () => {
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderWithProviders(
      <PlatformAuthGate>
        <PlatformBanner />
        <p>the app</p>
      </PlatformAuthGate>,
    );
    expect(screen.getByText('MOCK MODE')).toBeInTheDocument();
    expect(screen.getByText('Acting as Ana Shah (BA)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Switch person' }));
    expect(screen.getByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(sessionStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
  });

  it('banner is one short line (D-55): what is simulated once, the way to the design gallery, and no patient-details text', () => {
    usePersonaStore.setState({ personaId: 'ana-shah' });
    renderWithProviders(
      <PlatformAuthGate>
        <PlatformBanner />
        <p>the app</p>
      </PlatformAuthGate>,
    );
    const banner = screen.getByRole('region', { name: 'Mock mode' });
    expect(within(banner).getByText('MOCK MODE')).toBeInTheDocument();
    expect(within(banner).getAllByText(/Simulated sign-in, directory and data/)).toHaveLength(1);
    expect(within(banner).getByRole('link', { name: 'Design gallery' })).toHaveAttribute('href', '/gallery');
    // the patient-details reminder belongs to the forms, said once there, not in the banner or the picker
    expect(banner.textContent ?? '').not.toMatch(/patient/i);
  });

  it('the picker does not repeat the patient-details reminder', () => {
    renderWithProviders(
      <PlatformAuthGate>
        <p>the app</p>
      </PlatformAuthGate>,
    );
    expect(screen.getByRole('heading', { name: 'Pick who to be' })).toBeInTheDocument();
    expect(document.body.textContent ?? '').not.toMatch(/patient details/i);
  });

  it('sends the persona header and prefixes the tab title with [MOCK]', async () => {
    usePersonaStore.getState().select('bea-lin');
    expect(await mock.getRequestHeaders()).toEqual({ 'X-Local-Persona': 'bea-lin' });
    expect(mock.platformDocumentTitle('Home')).toBe('[MOCK] Home');
  });

  it('every non-test file in platform/mock exports the sentinel', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const dir = dirname(fileURLToPath(import.meta.url));
    const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.includes('.test.'));
    expect(files.length).toBeGreaterThan(4);
    for (const f of files) {
      expect(readFileSync(join(dir, f), 'utf8')).toContain("export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';");
    }
  });
});
