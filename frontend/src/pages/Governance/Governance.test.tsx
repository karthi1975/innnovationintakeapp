/** The governance page: which state it is in (blocked, not yet, sent back to the coordinator's page, access) and how it is drawn. */
import { screen, waitFor, within } from '@testing-library/react';
import { act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { WORKSPACE_SUBMISSION_KEY } from '../../hooks/queries/useWorkspace.ts';
import { inGovernance, kit, noContrast, openGovernance, RECORD, signAll, setupGovernanceFake } from '../../test/governanceKit.ts';
import { renderApp } from '../../test/renderApp.tsx';

setupGovernanceFake();
afterEach(() => vi.unstubAllGlobals());
const fake = () => kit.fake;

describe('governance is blocked until every IT domain has signed', () => {
  it('names who it waits for, links to the coordinator page, and records nothing', async () => {
    fake().stage = 'governance';
    await openGovernance();
    expect((await screen.findAllByText('Governance is blocked.')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Waiting for Security and Legal.').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Go to the request page' })).toHaveAttribute('href', '/submissions/r1/workspace');
    const record = screen.getByRole('button', { name: RECORD });
    expect(record).toHaveAttribute('aria-disabled', 'true');
    expect(record).toHaveAccessibleDescription(/Waiting for Security and Legal\./);
    await userEvent.setup().click(record);
    expect(fake().writes()).toHaveLength(0);
  });

  it('names only the one that is left', async () => {
    fake().stage = 'governance';
    Object.assign(fake().of('security'), {
      status: 'signedOff',
      reviewer: 'Someone Else',
    });
    await openGovernance();
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(screen.queryByText('Waiting for Security and Legal.')).toBeNull();
  });

  it("says a sign-off that is out of date is not a sign-off, in the domain's own words", async () => {
    fake().stage = 'governance';
    Object.assign(fake().of('security'), {
      status: 'signedOff',
      reviewer: 'Someone Else',
    });
    Object.assign(fake().of('legal'), {
      status: 'stale',
      reviewer: 'Lena Fox',
    });
    await openGovernance();
    expect((await screen.findAllByText('Waiting for Legal.')).length).toBeGreaterThan(0);
    expect(within(screen.getByRole('listitem', { name: 'Legal' })).getByText('Needs another look')).toBeInTheDocument();
  });

  it('is blocked by an open misroute flag, names it and links to the coordinator page', async () => {
    inGovernance();
    fake().flags.push({
      id: 'f1',
      domain: 'legal',
      domainLabel: 'Legal',
      reason: 'Not ours.',
      by: { oid: 'x', name: 'Lena Fox' },
      at: '2026-12-03T09:00:00.000Z',
      status: 'open',
    });
    await openGovernance();
    expect(await screen.findAllByText(/Legal was flagged as misrouted/)).not.toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Go to the request page' })).toHaveAttribute('href', '/submissions/r1/workspace');
    expect(screen.getByRole('button', { name: RECORD })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('"Send to governance" is only on the coordinator\'s page', () => {
  it('sends a request still in IT domain review to the coordinator page, replacing this one in the history', async () => {
    signAll();
    const app = renderApp('/submissions/r1/governance');
    await waitFor(() => expect(app.router.state.location.pathname).toBe('/submissions/r1/workspace'));
    expect(app.router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByRole('button', { name: 'Send to governance' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Send to governance' })).toBeNull();
  });

  it('does not send the person back when the stage cached before "Send to governance" still says IT domain review', async () => {
    inGovernance();
    const app = renderApp('/submissions/r1/governance');
    await screen.findByRole('button', { name: RECORD });
    // The copy the coordinator's page cached before the send: the request in IT domain review.
    const cached = app.client.getQueryData<{ submission: { stage: string } }>(WORKSPACE_SUBMISSION_KEY('r1'))!;
    await act(() => app.router.navigate('/gallery'));
    app.client.setQueryData(WORKSPACE_SUBMISSION_KEY('r1'), {
      ...cached,
      submission: { ...cached.submission, stage: 'domainReview' },
    });
    await act(() => app.router.navigate('/submissions/r1/governance'));
    expect(await screen.findByRole('button', { name: RECORD })).toBeInTheDocument();
    expect(app.router.state.location.pathname).toBe('/submissions/r1/governance');
  });

  it('says that governance opens when every domain has signed, for a request taken back to an earlier stage, with a link to the request', async () => {
    signAll();
    fake().stage = 'assessment';
    await openGovernance();
    expect(screen.getByText(/Governance opens when every IT domain has signed off\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the request' })).toHaveAttribute('href', '/submissions/r1/workspace');
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

describe('the desk', () => {
  it('has the domains and the request on the left and the decision on the right, and a link to the decision for the one column', async () => {
    inGovernance();
    // One column (a narrow window): the link to the decision is drawn; in two panes the decision is already beside it.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
      onchange: null,
    }));
    await openGovernance();
    const left = screen.getByRole('region', {
      name: 'What the IT domains said',
    });
    expect(within(left).getByRole('listitem', { name: 'Security' })).toBeInTheDocument();
    expect(within(left).getByText('The request')).toBeInTheDocument();
    const right = screen.getByRole('region', { name: 'The decision' });
    expect(within(right).getByRole('radiogroup', { name: /What was the decision/ })).toBeInTheDocument();
    expect(left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const jump = screen.getByRole('button', { name: 'Go to the decision' });
    await userEvent.setup().click(jump);
    expect(document.activeElement).toBe(within(right).getAllByRole('radio')[0]);
  });

  it('keeps the sign-off, comment and who signed of each domain in view', async () => {
    inGovernance();
    Object.assign(fake().of('security'), {
      comment: 'Fine with the vendor audit.',
    });
    await openGovernance();
    const security = within(await screen.findByRole('listitem', { name: 'Security' }));
    expect(security.getByText('Signed off')).toBeInTheDocument();
    expect(security.getByText(/Someone Else/)).toBeInTheDocument();
    expect(security.getByText('“Fine with the vendor audit.”')).toBeInTheDocument();
  });
});

describe('access and accessibility', () => {
  it('is not available to a reviewer', async () => {
    fake().me = {
      ...fake().me,
      roles: ['domain:security'],
      domains: ['security'],
    };
    usePersonaStore.setState({ personaId: 'reviewer-security' });
    renderApp('/submissions/r1/governance');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe while blocked, with the decision form, and once decided', async () => {
    fake().stage = 'governance';
    const first = await openGovernance();
    await screen.findAllByText('Governance is blocked.');
    expect(await axe(first.container, noContrast)).toHaveNoViolations();
    first.unmount();
    inGovernance();
    const second = await openGovernance();
    await screen.findByRole('radio', { name: 'Declined' });
    expect(await axe(second.container, noContrast)).toHaveNoViolations();
    second.unmount();
    fake().stage = 'decided';
    fake().answers = {
      ...fake().answers,
      'gov.decision': 'approved',
      'gov.date': '2026-12-20',
    };
    const third = await openGovernance();
    await screen.findByText('Approved');
    expect(await axe(third.container, noContrast)).toHaveNoViolations();
  });

  it('puts the cursor back in the date field when the calendar closes, so no tab stop of the focus library is left switched on (the aria-hidden-focus failures)', async () => {
    inGovernance();
    const user = userEvent.setup();
    await openGovernance();
    const date = screen.getByRole('combobox', { name: /When was the decision made/ });
    await user.click(date);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(date).toHaveFocus());
  });

  it('has nothing focusable inside anything hidden from a screen reader at rest, and passes axe with the calendar open', async () => {
    inGovernance();
    const user = userEvent.setup();
    const { container } = await openGovernance();
    const hiddenFocusable = (): string[] =>
      [...container.ownerDocument.querySelectorAll('[aria-hidden="true"]')]
        .filter((el) => el.matches('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])'))
        .map((el) => `${el.tagName} ${el.className.slice(0, 40)}`);
    expect(hiddenFocusable()).toEqual([]);
    await user.click(screen.getByRole('combobox', { name: /When was the decision made/ }));
    expect(await axe(container.ownerDocument.body, { rules: { ...noContrast.rules, 'aria-hidden-focus': { enabled: true } } })).toHaveNoViolations();
  });
});
