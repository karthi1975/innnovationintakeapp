// QA round 4: G2 (an offered button is one the server accepts, in every stage), G5 (words belong to the choice), G6 (who can read a take back).
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { StepWords, StepWordsContext } from '../reviewer/index.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { AppAddDomains, AppDomainRoutes } from './index.ts';
import { click, deciders, Host, legal, NOW, privacy, row, said, security } from './routes.fixture.tsx';

afterEach(cleanup);

const byHand = { routed: true, reason: 'Needed.', by: 'Bea Lin', at: '2026-12-18T10:00:00Z' };
const added = row('data', 'Data', { override: byHand, reason: 'Needed.' });
const removed = row('applications', 'Applications', { routed: false, computed: 'routed', reason: 'Changed by hand.', override: { ...byHand, routed: false, reason: 'No.' } });

/** What the server says about routing in each stage (policy `routingOverride` and `routingAdd`; `canChange`, `canAdd` in the preview). */
const STAGES = [
  { stage: 'triage', canChange: true, canAdd: true },
  { stage: 'domainReview', canChange: false, canAdd: true },
  { stage: 'governance', canChange: false, canAdd: false },
] as const;

function Page({ canChange, canAdd }: { canChange: boolean; canAdd: boolean }) {
  const rows = [security, added, removed, legal, privacy];
  return (
    <Host>
      {(step, set) => (
        <>
          <AppDomainRoutes
            rows={rows}
            deciders={deciders}
            canChange={canChange}
            reviewing={!canChange}
            sent={false}
            flagged={new Set()}
            requesterName="Sam Ortiz"
            now={NOW}
            step={step}
            onStep={set}
            describeError={said}
            onDecide={async () => {}}
            onClear={async () => {}}
          />
          <AppAddDomains
            rows={rows}
            canAdd={canAdd}
            canChange={canChange}
            reviewing={!canChange}
            requesterName="Sam Ortiz"
            step={step}
            onStep={set}
            describeError={said}
            onAdd={async () => {}}
            onClear={async () => {}}
          />
        </>
      )}
    </Host>
  );
}

describe('every button offered is one the server accepts, in every stage (G2)', () => {
  it.each(STAGES)('$stage', ({ canChange, canAdd }) => {
    renderWithProviders(<Page canChange={canChange} canAdd={canAdd} />);
    const names = screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent ?? '');
    const has = (re: RegExp) => names.some((n) => re.test(n));
    // changing or taking back needs `canChange`
    expect(has(/^Remove /) || has(/^Back to the rule/) || has(/^Take back/)).toBe(canChange);
    // adding needs `canAdd`
    const group = screen.queryByRole('group', { name: 'Add an IT domain' });
    expect(group !== null).toBe(canAdd);
    if (group && !canChange) {
      // where a removal cannot be taken back, the removed domain is offered as a plain add
      expect(within(group).getByRole('button', { name: 'Applications' })).toBeInTheDocument();
    }
    if (group && canChange) expect(within(group).queryByRole('button', { name: 'Applications' })).toBeNull();
  });
});

describe('words belong to the choice (G5)', () => {
  it('adding a domain to the choice keeps the words; taking out the domain they were written for does not carry them to the other', async () => {
    const u = userEvent.setup();
    const store = new StepWords();
    render(
      <StepWordsContext.Provider value={store}>
        <Host>
          {(step, set) => (
            <AppAddDomains rows={[security, legal, privacy]} canAdd canChange reviewing={false} requesterName="Sam Ortiz" step={step} onStep={set} describeError={said} onAdd={async () => {}} />
          )}
        </Host>
      </StepWordsContext.Provider>,
    );
    await click(u, 'Legal');
    await u.type(screen.getByRole('textbox'), 'For Legal');
    await click(u, 'Privacy');
    expect(screen.getByRole('textbox')).toHaveValue('For Legal');
    await click(u, 'Legal');
    expect(screen.getByRole('textbox', { name: /Why should Privacy review it/ })).toHaveValue('');
    // the words stay with the choice they were written for: Legal alone again, and they are there
    await click(u, 'Privacy');
    await click(u, 'Legal');
    expect(screen.getByRole('textbox')).toHaveValue('For Legal');
  });
});

describe('who can read a take back (G6)', () => {
  it('Take back and Back to the rule say only the intake team can read the reason, not the requester', async () => {
    const u = userEvent.setup();
    renderWithProviders(<Page canChange canAdd />);
    await click(u, /^Take back/);
    expect(screen.getByText(/Applications goes back to what the rule says\./)).toBeInTheDocument();
    expect(screen.getByText(/Only the intake team can read your reason/)).toBeInTheDocument();
    expect(screen.queryByText(/Sam Ortiz can read/)).toBeNull();
    await click(u, 'Cancel');
    await click(u, 'Back to the rule for Data\u2026');
    expect(screen.getByText(/Only the intake team can read your reason/)).toBeInTheDocument();
  });
});
