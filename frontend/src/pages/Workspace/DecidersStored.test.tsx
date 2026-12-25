// A domain the count rule asked because a person or the AI added two others: the coordinator page reads why from the stored decisions too, so
// it never says "The record does not say why it was asked."
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { quiet, routing as ROUTING, view as RULES } from '@intake/shared/engine/routing/fixture';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeWorkspaceApi } from '../../test/fakeWorkspaceApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

let fake: FakeWorkspaceApi;
beforeEach(() => {
  fake = new FakeWorkspaceApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'bea-lin' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});

describe('why a domain was asked, on the coordinator page', () => {
  it('Project Management asked by the count of two domains a person and the AI added: the reason is not "does not say"', async () => {
    const rows = fake.sampleRows().map((r) => {
      if (r.domain === 'security') return { ...r, routed: true, override: { routed: true, reason: 'Added by hand.', by: 'Bea Lin' } };
      if (r.domain === 'data') return { ...r, routed: true, override: { routed: true, reason: 'Added by AI.', source: 'ai' as const } };
      if (r.domain === 'projectManagement') return { ...r, routed: true };
      return r.routed === null ? { ...r, routed: false } : r;
    });
    // The rules: Project Management is routed by the count of the other domains; the answers are the quiet ones, so no rule routes anything else.
    Object.assign(fake.definition, { routing: ROUTING, domains: RULES.domains });
    fake.definition.questions.push(...(RULES.questions as never[]));
    const rec = fake.add({ id: 'r1', stage: 'assessment', rows, noConfirmationNeeded: true, confirmation: { state: 'confirmed', reasons: [] } as never });
    Object.assign(rec.answers, quiet());
    renderApp('/submissions/r1/workspace', {});
    await screen.findByRole('heading', { level: 1, name: /INN-2026-/ });
    await screen.findAllByText(/Project Management/);
    await userEvent.setup().click(screen.getAllByRole('button', { name: /^Project Management/ })[0]!);
    expect(document.body.textContent).not.toContain('The record does not say why it was asked.');
    expect(document.body.textContent).toMatch(/Project Management[^]*(Security|Data)/);
  });
});
