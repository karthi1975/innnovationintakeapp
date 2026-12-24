// Shared by the three part tests: fixtures, the page's one step value, and small helpers. Not a test itself.
import type { KeptCheckView, MisrouteFlagView, RoutingDomainRow } from '@intake/shared/api/workspace';
import type { DomainDeciders } from '@intake/shared/engine/routing/index';
import { screen } from '@testing-library/react';
import type userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { vi } from 'vitest';
import { NO_STEP, type RoutingStep } from './index.ts';

export const said = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const noContrast = { rules: { 'color-contrast': { enabled: false } } };
export const NOW = new Date('2026-12-23T12:00:00Z');
export const row = (domain: string, label: string, over: Partial<RoutingDomainRow> = {}): RoutingDomainRow => ({
  domain,
  label,
  mode: 'computed',
  pass: 1,
  computed: 'routed',
  computedReason: 'x',
  routed: true,
  reason: 'The rule says so.',
  missingFacts: [],
  factLabels: [],
  ...over,
});
export const security = row('security', 'Security');
export const legal = row('legal', 'Legal', { routed: false, computed: 'notRouted', reason: 'No agreement is needed.' });
export const privacy = row('privacy', 'Privacy', { routed: false, computed: 'notRouted', reason: 'No personal data.' });
export const deciders: DomainDeciders[] = [{ domain: 'security', label: 'Security', by: 'rule', answers: [{ questionId: 'hosted', label: 'Hosted by the University', answer: 'No' }] }];
export const check: KeptCheckView = { questionId: 'q-agree', questionLabel: 'New agreement', answerLabel: 'No', phrase: 'sign', quote: 'we sign their terms', domains: [{ id: 'legal', label: 'Legal' }] };
export const flag: MisrouteFlagView = { id: 'f1', domain: 'security', domainLabel: 'Security', reason: 'Nothing is hosted.', by: { oid: 'o', name: 'Mo Tanaka' }, at: '2026-12-22T10:00:00Z', status: 'open' };

/** The page's one value for the step that is open. */
export function Host({ children, first = NO_STEP }: { children: (s: RoutingStep, set: (s: RoutingStep) => void) => React.ReactNode; first?: RoutingStep }) {
  const [step, set] = useState<RoutingStep>(first);
  return <>{children(step, set)}</>;
}
export const typeReason = async (u: ReturnType<typeof userEvent.setup>, text = 'Because.') => u.type(screen.getByRole('textbox'), text);

export const idle = { checks: [], flags: [], addable: true, reviewing: false, requesterName: 'Sam Ortiz', describeError: said, onAdd: async () => {}, onDismiss: async () => {}, onResolveFlag: async () => {} };
export const mocks = (over: Record<string, unknown> = {}) => ({ onAdd: vi.fn(async () => {}), onDismiss: vi.fn(async () => {}), onResolveFlag: vi.fn(async () => {}), onDone: vi.fn(), onReason: vi.fn(), ...over });
export const click = (u: ReturnType<typeof userEvent.setup>, name: string | RegExp) => u.click(screen.getByRole('button', { name }));
export const ASK = 'Add Legal\u2026';
export const QUOTE = '\u201Cwe sign their terms\u201D';
