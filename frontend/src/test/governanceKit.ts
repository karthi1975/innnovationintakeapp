/** Shared set-up of the governance page's tests: the fake review API with a business analyst signed in, and the few helpers they all use. */
import { act, screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { afterEach, beforeEach } from 'vitest';
import { usePersonaStore } from '../platform/mock/personaStore.ts';
import { FakeReviewApi } from './fakeReviewApi.ts';
import { renderApp } from './renderApp.tsx';

export const kit: { fake: FakeReviewApi } = { fake: new FakeReviewApi() };

/** Installs a fresh fake for each test, with Bea Lin (a business analyst) signed in. */
export function setupGovernanceFake(): void {
  beforeEach(() => {
    kit.fake = new FakeReviewApi();
    kit.fake.install();
    kit.fake.me = {
      ...kit.fake.me,
      oid: 'bea-oid',
      name: 'Bea Lin',
      roles: ['ba'],
      domains: [],
    };
    usePersonaStore.setState({ personaId: 'bea-lin' });
  });
  afterEach(() => {
    kit.fake.uninstall();
    usePersonaStore.setState({ personaId: null });
  });
}

/** Both domains have signed, as someone else. */
export function signAll(): void {
  for (const d of ['security', 'legal'])
    Object.assign(kit.fake.of(d), {
      status: 'signedOff',
      reviewer: 'Someone Else',
      signedOffAt: '2026-12-02T09:00:00.000Z',
    });
}

/** A request with governance as its stage and every domain signed, the body already chosen on the coordinator's page. */
export function inGovernance(body = 'eac'): void {
  kit.fake.stage = 'governance';
  kit.fake.answers['gov.body'] = body;
  signAll();
}

export const RECORD = 'Record decision';
export const noContrast = { rules: { 'color-contrast': { enabled: false } } };

export const openGovernance = async () => {
  const app = renderApp('/submissions/r1/governance');
  await screen.findByRole('heading', { level: 1, name: /^INN-2026-0007 / });
  return app;
};

/** Types the date with the keyboard, as a person would: a click would open the calendar first. */
export const typeDate = async (user: ReturnType<typeof userEvent.setup>, iso: string) => {
  const box = screen.getByRole('combobox', {
    name: /When was the decision made/,
  });
  act(() => box.focus());
  await user.clear(box);
  await user.keyboard(`${iso}{Enter}`);
};
