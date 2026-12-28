import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { FakeSubmissionApi } from '../../test/fakeSubmissionApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeSubmissionApi;
beforeEach(() => {
  fake = new FakeSubmissionApi();
  fake.install();
});
afterEach(() => fake.uninstall());

describe('IdeaStart: two ways to begin (D-51)', () => {
  it('offers both ways in plain words and says they can be switched later', async () => {
    renderApp('/new/innovation');
    expect(await screen.findByRole('heading', { level: 1, name: 'Start an Innovation request' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Describe it and let AI draft the answers' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Answer the questions myself' })).toBeInTheDocument();
    expect(screen.getByText(/You can switch at any time, and your answers stay/)).toBeInTheDocument();
    expect(screen.getByText(/nothing is filled in until you accept it/)).toBeInTheDocument();
    // the start page says each thing once
    expect(screen.getAllByText(/You can switch at any time/)).toHaveLength(1);
    expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('says "a" or "an" to suit the type label', async () => {
    fake.types = [...fake.types, { id: 'security', label: 'Security', description: '', referencePrefix: 'SEC', order: 5, publishedVersion: 1, startable: true, aiDraft: false }, { id: 'edw', label: 'EDW', description: '', referencePrefix: 'EDW', order: 6, publishedVersion: 1, startable: true, aiDraft: false }];
    const { unmount } = renderApp('/new/security');
    expect(await screen.findByRole('heading', { level: 1, name: 'Start a Security request' })).toBeInTheDocument();
    unmount();
    renderApp('/new/edw');
    expect(await screen.findByRole('heading', { level: 1, name: 'Start an EDW request' })).toBeInTheDocument();
  });

  it('does not say "request" twice for a type whose name already ends with it, in the heading and in the page title', async () => {
    fake.types = [...fake.types, { id: 'itRequest', label: 'IT request', description: '', referencePrefix: 'ITR', order: 5, publishedVersion: 1, startable: true, aiDraft: false }];
    renderApp('/new/itRequest');
    expect(await screen.findByRole('heading', { level: 1, name: 'Start an IT request' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/Start an IT request(?! request)/));
  });

  it('a type without AI drafting shows only the form way in', async () => {
    const user = userEvent.setup();
    fake.types = fake.types.map((t) => (t.id === 'innovation' ? { ...t, aiDraft: false } : t));
    renderApp('/new/innovation');
    expect(await screen.findByRole('heading', { level: 2, name: 'Answer the questions myself' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Describe it and let AI draft the answers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Describe my idea' })).not.toBeInTheDocument();
    expect(screen.queryByText(/nothing is filled in until you accept it/)).not.toBeInTheDocument();
    expect(screen.queryByText(/You can switch at any time/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start the questions' }));
    await screen.findByRole('textbox', { name: /short title/i });
  });

  it('"Start the questions" creates a draft and opens question 1 (Form mode)', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/new/innovation');
    await user.click(await screen.findByRole('button', { name: 'Start the questions' }));
    await screen.findByRole('textbox', { name: /short title/i });
    expect(screen.getByRole('button', { name: /^Step 1: .*current step/ })).toHaveAttribute('aria-current', 'step');
    expect(router.state.location.pathname).toMatch(/^\/submissions\/s\d+\/edit$/);
    expect(fake.calls.find((c) => c.method === 'POST')?.body).toEqual({ typeId: 'innovation' });
  });

  it('"Describe my idea" creates a draft and opens the describe page (AI mode)', async () => {
    const user = userEvent.setup();
    const { router } = renderApp('/new/innovation');
    await user.click(await screen.findByRole('button', { name: 'Describe my idea' }));
    await screen.findByRole('heading', { level: 1, name: 'Describe your idea' });
    expect(router.state.location.pathname).toMatch(/^\/submissions\/s\d+\/describe$/);
  });

  it('says why a type cannot be started and does not create anything', async () => {
    renderApp('/new/legal');
    expect(await screen.findByText('This request type cannot be started yet.')).toBeInTheDocument();
    expect(screen.getByText(/Its questions have not been added/)).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('a failed create says so and the person can choose again', async () => {
    const user = userEvent.setup();
    renderApp('/new/innovation');
    const button = await screen.findByRole('button', { name: 'Start the questions' });
    // The page was loaded while the type could start; the server now says it cannot.
    fake.types = fake.types.map((t) => (t.id === 'innovation' ? { ...t, startable: false } : t));
    await user.click(button);
    expect(await screen.findByText('We could not start your request.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start the questions' })).toBeInTheDocument();
  });

  it('a catalog with exactly one type, with only the form way in, opens its questions without a choice', async () => {
    fake.types = fake.types.filter((t) => t.id === 'innovation').map((t) => ({ ...t, aiDraft: false }));
    renderApp('/new/innovation');
    await screen.findByRole('textbox', { name: /short title/i });
    expect(fake.calls.filter((c) => c.method === 'POST' && c.path === '/submissions')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Start the questions' })).not.toBeInTheDocument();
  });

  it('replaces the start page with the questions, so Back goes to where the person came from and creates no second draft', async () => {
    fake.types = fake.types.filter((t) => t.id === 'innovation').map((t) => ({ ...t, aiDraft: false }));
    const { router } = renderApp('/');
    await act(async () => {
      await router.navigate('/new/innovation');
    });
    await screen.findByRole('textbox', { name: /short title/i });
    expect(router.state.historyAction).toBe('REPLACE');
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.location.pathname).not.toMatch(/^\/new\//);
    expect(fake.calls.filter((c) => c.method === 'POST' && c.path === '/submissions')).toHaveLength(1);
  });

  it('a catalog with exactly one type that offers AI drafting still lets the person choose', async () => {
    fake.types = fake.types.filter((t) => t.id === 'innovation');
    renderApp('/new/innovation');
    expect(await screen.findByRole('button', { name: 'Describe my idea' })).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('with several types the page waits for the person, as before', async () => {
    fake.types = fake.types.map((t) => (t.id === 'innovation' ? { ...t, aiDraft: false } : t));
    renderApp('/new/innovation');
    expect(await screen.findByRole('button', { name: 'Start the questions' })).toBeInTheDocument();
    expect(fake.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('passes axe', async () => {
    const { container } = renderApp('/new/innovation');
    await screen.findByRole('heading', { level: 1, name: 'Start an Innovation request' });
    await waitFor(async () => expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations());
  });
});
