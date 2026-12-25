// Home (S22, D-96): the title and its line, the one Start button, the choices when there is more than one type, and the lists in order.
// Rewritten on purpose for the approved mock-up: no "Welcome", no cards, no "Other request types" beside a single type.
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { COMPLETE_ROUND1, FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'sam-ortiz' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

const type = (id: string, label: string, order: number, startable = true) => ({
  id,
  label,
  description: `About ${label}.`,
  referencePrefix: id.slice(0, 3).toUpperCase(),
  order,
  publishedVersion: startable ? 1 : null,
  startable,
  aiDraft: false,
});

describe('Home: the title, the line, and Start', () => {
  it('is titled "Home" once, with the one line on how they hear', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    expect(screen.getByText('We do not send email. Look here for questions and decisions.')).toBeInTheDocument();
    expect(screen.queryByText(/Welcome/)).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(fake.calls.some((c) => c.path === '/types')).toBe(true);
  });

  it('with exactly one type that can be started: one button, "Start an Innovation request", and no list of types that are not available', async () => {
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
    expect(screen.queryByText('Not available yet.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Start a request' })).toBeNull();
  });

  it('Start leads to the page where the way to begin is chosen', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Start an Innovation request' }));
    expect(router.state.location.pathname).toBe('/new/innovation');
    expect(await screen.findByRole('button', { name: 'Describe my idea' })).toBeInTheDocument();
  });

  it('with more than one type: "Start a request" opens the choices in place, with their descriptions and the ones not available yet', async () => {
    const user = userEvent.setup();
    fake.types = [type('itRequest', 'IT request', 1), type('innovation', 'Innovation', 2), type('hrCase', 'Staff request ', 3), type('legal', 'Legal', 4, false)];
    const { router } = renderApp('/');
    const open = await screen.findByRole('button', { name: 'Start a request' });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('About IT request.')).toBeNull();
    await user.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('About IT request.')).toBeInTheDocument();
    for (const name of ['Start an IT request', 'Start an Innovation request', 'Start a Staff request']) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /request request/ })).toBeNull();
    expect(screen.getByText('Not available yet.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start an IT request' }));
    expect(router.state.location.pathname).toBe('/new/itRequest');
  });

  it('with no type that can be started: says so, and offers no button', async () => {
    fake.types = [type('legal', 'Legal', 1, false)];
    renderApp('/');
    expect(await screen.findByText('No request type can be started yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start/ })).toBeNull();
  });

  it('says in words that the types could not load and offers Try again', async () => {
    const user = userEvent.setup();
    const original = fake.types;
    fake.types = undefined as never;
    renderApp('/');
    expect(await screen.findByText('We could not load the request types.')).toBeInTheDocument();
    fake.types = original;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Start an Innovation request' })).toBeInTheDocument();
  });

  it('puts what needs the person first, then what is on its way', async () => {
    fake.addDraft({ 'basics.title': 'Half done' }, 'd1');
    fake.add({ id: 'a1', stage: 'triage', reference: 'INN-2026-0003', answers: COMPLETE_ROUND1 });
    renderApp('/');
    const needs = await screen.findByRole('region', { name: 'Needs you' });
    const way = await screen.findByRole('region', { name: 'On its way' });
    expect(Boolean(needs.compareDocumentPosition(way) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(within(needs).getByRole('button', { name: /Continue/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Your requests' })).toBeNull();
  });

  it('does not link the design gallery from the main navigation', async () => {
    renderApp('/');
    await screen.findByRole('button', { name: 'Start an Innovation request' });
    const nav = screen.getByRole('navigation', { name: /main/i });
    expect(within(nav).queryByRole('link', { name: 'Design gallery' })).toBeNull();
  });
});

describe('the Home tab', () => {
  it('at "/" and at "/home" the tab is the current page and has the red line under it', async () => {
    for (const path of ['/', '/home']) {
      const { unmount } = renderApp(path);
      const tab = await screen.findByRole('link', { name: 'Home' });
      await screen.findByRole('heading', { level: 1, name: 'Home' });
      expect(tab, path).toHaveAttribute('aria-current', 'page');
      expect(getComputedStyle(tab).borderBottomColor, path).toBe('rgb(190, 0, 0)');
      unmount();
    }
  });
});
