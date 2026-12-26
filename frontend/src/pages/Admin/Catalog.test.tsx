import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { installFakeAdmin, noContrast } from '../../test/adminHarness.tsx';
import { renderApp } from '../../test/renderApp.tsx';
import type { PublishedVersion } from '../../test/fakeAdminApi.ts';

const { fake } = installFakeAdmin();

describe('Admin only', () => {
  it('everyone else gets the plain page and no navigation entry; an admin has "Request types"', async () => {
    fake().me.roles = ['ba'];
    renderApp('/admin');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Request types' })).toBeNull();
    expect(screen.queryByRole('list', { name: 'Request types' })).toBeNull();
  });

  it('a reviewer cannot open the editor or the history either', async () => {
    fake().me.roles = ['reviewer'];
    fake().openDraft('innovation');
    renderApp('/admin/types/innovation');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('an admin sees the nav entry', async () => {
    renderApp('/admin');
    await screen.findByRole('heading', { level: 1, name: 'Request types' });
    expect(screen.getAllByRole('link', { name: 'Request types' }).length).toBeGreaterThan(0);
  });
});

describe('Catalog', () => {
  it('lists name, code, published version and draft state as one line each, and passes axe', async () => {
    fake().openDraft('innovation', 'Bea Lin');
    fake().otherAdminEdit({ op: 'update', collection: 'question', id: 'q.name', set: { help: 'x' } }, 'Bea Lin');
    const { container } = renderApp('/admin');
    const list = await screen.findByRole('list', { name: 'Request types' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('INN')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Code locked: requests have been sent.')).toBeInTheDocument();
    expect(await within(rows[0]!).findByText('Version 1 is published. A draft has 1 change.')).toBeInTheDocument();
    expect(await within(rows[0]!).findByText('Last changed by Bea Lin')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Not ready yet.')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('The code can change until the first request is sent.')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });

  it('says so and offers Try again when the list cannot be read', async () => {
    const user = userEvent.setup();
    fake().failTypes = true;
    renderApp('/admin');
    expect(await screen.findByText('We could not load the request types.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('list', { name: 'Request types' })).toBeInTheDocument();
  });
});

describe('New request type', () => {
  const open = async () => {
    const user = userEvent.setup();
    renderApp('/admin');
    await screen.findByRole('list', { name: 'Request types' });
    await user.click(screen.getByRole('button', { name: 'New request type' }));
    return user;
  };

  it('states the code rule in words, including that it is locked after the first request', async () => {
    await open();
    expect(screen.getByText(/It cannot be changed after the first request of this type is sent\./)).toBeInTheDocument();
  });

  it('refuses a missing name, a bad code and a repeated code beside each box, and sends nothing', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Create request type' }));
    expect(await screen.findByText('Give the request type a name.')).toBeInTheDocument();
    expect(screen.getByText('The code must be 2 to 4 letters.')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Data request');
    await user.type(screen.getByRole('textbox', { name: /^Reference code/ }), 'inn');
    await user.click(screen.getByRole('button', { name: 'Create request type' }));
    expect(await screen.findByText('The code INN is already used by another request type.')).toBeInTheDocument();
    expect(fake().writes()).toHaveLength(0);
  });

  it('makes the identifier from the name, creates the type, and says it cannot be started until published', async () => {
    const user = await open();
    await user.type(screen.getByRole('textbox', { name: /^Name/ }), 'Data request');
    expect(screen.getByRole('textbox', { name: /^Identifier/ })).toHaveValue('data-request');
    await user.type(screen.getByRole('textbox', { name: /^Reference code/ }), 'dat');
    await user.click(screen.getByRole('button', { name: 'Create request type' }));
    expect(await screen.findByText('“Data request” was created. It cannot be started until a version is published.')).toBeInTheDocument();
    expect(fake().writes()[0]?.body).toMatchObject({ id: 'data-request', label: 'Data request', referencePrefix: 'DAT' });
    expect(await screen.findByText('DAT')).toBeInTheDocument();
  });
});

describe('Version history', () => {
  const many = (n: number): PublishedVersion[] =>
    Array.from({ length: n }, (_, i) => ({
      version: i + 1,
      publishedBy: 'Ada Park',
      publishedAt: '2026-01-05T09:00:00.000Z',
      notes: i === 0 ? 'First version' : '',
      definition: { ...fake().versions.get('innovation')![0]!.definition, version: i + 1 },
    }));

  it('pages ten at a time, newest first, with who, when, notes and counts; passes axe', async () => {
    const user = userEvent.setup();
    fake().versions.set('innovation', many(12));
    const { container } = renderApp('/admin/types/innovation/versions');
    const table = await screen.findByRole('table', { name: 'Published versions' });
    const rows = () => within(table).getAllByRole('row').slice(1);
    expect(rows()).toHaveLength(10);
    expect(within(rows()[0]!).getByText(/Version 12/)).toBeInTheDocument();
    expect(within(rows()[0]!).getByText('Latest')).toBeInTheDocument();
    expect(within(rows()[0]!).getByText('Ada Park')).toBeInTheDocument();
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(within(rows()[1]!).getByText('First version')).toBeInTheDocument();
  });

  it('opens any version read-only with what it changed', async () => {
    const user = userEvent.setup();
    const v1 = fake().versions.get('innovation')![0]!;
    const def2 = structuredClone(v1.definition);
    def2.version = 2;
    def2.questions.find((q) => q.id === 'q.cost')!.label = 'What will it cost in total?';
    fake().versions.set('innovation', [v1, { version: 2, publishedBy: 'Bea Lin', publishedAt: '2026-02-01T09:00:00.000Z', notes: 'Clearer cost', definition: def2 }]);
    renderApp('/admin/types/innovation/versions');
    await screen.findByRole('table', { name: 'Published versions' });
    await user.click(screen.getByRole('link', { name: 'View version 2' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Innovation version 2' })).toBeInTheDocument();
    expect(screen.getByText(/Read only\. Published by Bea Lin/)).toBeInTheDocument();
    expect(screen.getByText('Notes: Clearer cost')).toBeInTheDocument();
    expect(screen.getByText('Changed the wording of the question “What will it cost in total?”')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(fake().writes()).toHaveLength(0);
  });

  it('a version that was never published says so', async () => {
    renderApp('/admin/types/innovation/versions/9');
    expect(await screen.findByText('That version was never published.')).toBeInTheDocument();
  });
});
