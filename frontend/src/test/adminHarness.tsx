/** Test support for the admin screens: installs the fake admin API, signs in as the administrator and opens the editor. */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach } from 'vitest';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { FakeAdminApi } from './fakeAdminApi.ts';
import { renderApp } from './renderApp.tsx';

export const noContrast = { rules: { 'color-contrast': { enabled: false } } };

export function installFakeAdmin(): { fake: () => FakeAdminApi } {
  let fake: FakeAdminApi;
  const media = window.matchMedia;
  beforeEach(() => {
    fake = new FakeAdminApi();
    fake.install();
    // A desk window: jsdom's own is 1024 wide, where the editor has two panes.
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    sessionStorage.clear(); // the outline remembers what was open
    usePersonaStore.setState({ personaId: 'ada-park' });
  });
  afterEach(() => {
    fake.uninstall();
    window.matchMedia = media;
    usePersonaStore.setState({ personaId: null });
  });
  return { fake: () => fake };
}

/**
 * Opens the editor page. The outline starts with only the section of the open item open; most tests work in it at once, so unless
 * `groups: 'closed'` is asked for, everything is opened first, as a person would with "Expand all".
 */
export async function openEditor(fake: FakeAdminApi, search = '', options: { groups?: 'open' | 'closed' } = {}): Promise<ReturnType<typeof renderApp>> {
  if (!fake.drafts.has('innovation')) fake.openDraft('innovation');
  const app = renderApp(`/admin/types/innovation${search}`);
  await screen.findByRole('heading', { level: 1, name: 'Innovation' });
  const outline = await screen.findByRole('navigation', { name: 'Areas of the definition' });
  if (options.groups !== 'closed') {
    const all = within(outline).queryByRole('button', { name: 'Expand all' });
    if (all) await userEvent.setup().click(all);
  }
  return app;
}

export const nav = () => screen.getByRole('navigation', { name: 'Areas of the definition' });
/** The same, after a dialog closed: the page becomes readable again up to 250 ms later (Fluent's focus tools do that on a timer). */
export const navAgain = () => screen.findByRole('navigation', { name: 'Areas of the definition' });
export const editorRegion = () => screen.getByRole('region', { name: 'Editor' });
export const railPanel = (name: 'Preview' | 'Checks' | 'Changes') => screen.getByRole('tabpanel', { name: new RegExp(`^${name}`) });

/** Open a question in the navigator by its wording. */
export async function selectQuestion(user: ReturnType<typeof userEvent.setup>, label: string): Promise<void> {
  // A page that has just been opened starts with its groups closed.
  const all = within(nav()).queryByRole('button', { name: 'Expand all' });
  if (all) await user.click(all);
  await user.click(within(nav()).getByRole('button', { name: new RegExp(`^${label.replace(/[?]/g, '\\?')}`) }));
}

export async function chooseTab(user: ReturnType<typeof userEvent.setup>, name: string): Promise<void> {
  await user.click(await screen.findByRole('tab', { name: new RegExp(`^${name}`) }));
}

/** Change a native list by its label. */
export async function pick(user: ReturnType<typeof userEvent.setup>, container: HTMLElement, label: string | RegExp, option: string): Promise<void> {
  await user.selectOptions(within(container).getByRole('combobox', { name: label }), option);
}
