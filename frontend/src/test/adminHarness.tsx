/** Test support for the admin screens: installs the fake admin API, signs in as the administrator and opens the editor. */
import { configure, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach } from 'vitest';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { FakeAdminApi } from './fakeAdminApi.ts';
import { renderApp } from './renderApp.tsx';

// Dialogs and the editor render slowly when the whole suite runs at once: wait longer, never poll for less.
configure({ asyncUtilTimeout: 4000 });

export const noContrast = { rules: { 'color-contrast': { enabled: false } } };

export function installFakeAdmin(): { fake: () => FakeAdminApi } {
  let fake: FakeAdminApi;
  beforeEach(() => {
    fake = new FakeAdminApi();
    fake.install();
    usePersonaStore.setState({ personaId: 'ada-park' });
  });
  afterEach(() => {
    fake.uninstall();
    usePersonaStore.setState({ personaId: null });
  });
  return { fake: () => fake };
}

export async function openEditor(fake: FakeAdminApi, search = ''): Promise<ReturnType<typeof renderApp>> {
  if (!fake.drafts.has('innovation')) fake.openDraft('innovation');
  const app = renderApp(`/admin/types/innovation${search}`);
  await screen.findByRole('heading', { level: 1, name: 'Innovation' });
  await screen.findByRole('navigation', { name: 'Areas of the definition' });
  return app;
}

export const nav = () => screen.getByRole('navigation', { name: 'Areas of the definition' });
export const editorRegion = () => screen.getByRole('region', { name: 'Editor' });
export const railPanel = (name: 'Preview' | 'Checks' | 'Changes') => screen.getByRole('tabpanel', { name: new RegExp(`^${name}`) });

/** Open a question in the navigator by its wording. */
export async function selectQuestion(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  await user.click(within(nav()).getByRole('button', { name: new RegExp(`^${label.replace(/[?]/g, '\\?')}`) }));
}

export async function chooseTab(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
}

/** Change a native list by its label. */
export async function pick(user: ReturnType<typeof userEvent.setup>, container: HTMLElement, label: string | RegExp, option: string): Promise<void> {
  await user.selectOptions(within(container).getByRole('combobox', { name: label }), option);
}
