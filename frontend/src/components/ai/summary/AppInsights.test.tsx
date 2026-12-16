import { configure, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { axe } from 'vitest-axe';
import { draftSummary, FakeAiStaffApi, insightsDraft } from '../../../test/fakeAiStaffApi.ts';
import { renderAi } from '../../../test/renderAi.tsx';
import { AppCommitteeSummary } from './AppCommitteeSummary.tsx';
import { AppConfirmedSummary } from './AppConfirmedSummary.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeAiStaffApi;
beforeEach(() => {
  fake = new FakeAiStaffApi();
  fake.nextSummaryDraft = insightsDraft();
  fake.install();
});
afterEach(() => fake.uninstall());

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
const signoff = { security: { label: 'Signed off', variant: 'success' as const }, legal: { label: 'Waiting', variant: 'neutral' as const } };
const open = () => renderAi(<AppCommitteeSummary governance submissionId="r1" requestName="ITR-2026-0001" signoff={signoff} labels={{ security: 'Security', legal: 'Legal' }} />);
const draftNow = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
  await screen.findByText('Draft, not confirmed');
};

describe('the combined insights draft', () => {
  it('is labelled as drafted by AI and not checked, and says nobody else sees it yet', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByText('Drafted with AI and not checked. Nobody else sees it until you confirm it.')).toBeInTheDocument();
  });

  it('shows "Where the domains differ" first, then points by domain, then "Nothing yet from"', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    const headings = screen.getAllByRole('heading').map((h) => h.textContent);
    expect(headings).toEqual(['Summary for the committee', 'Where the domains differ', 'Points by domain', 'The request', 'Security', 'Legal']);
    expect(screen.getByText('Legal needs a contract before the March start.')).toBeInTheDocument();
    expect(screen.getByText('Nothing yet from: Project management.')).toBeInTheDocument();
    const order = [screen.getByText('Where the domains differ'), screen.getByText('Points by domain'), screen.getByText(/Nothing yet from/)];
    order.reduce((a, b) => {
      expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return b;
    });
  });

  it('shows each statement with its quote and whose words they are, without opening anything', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Security wrote: “Only named staff can sign in.”');
    expect(text).toContain('Legal answered: “A vendor contract is needed.”');
    expect(text).toContain('The requester wrote: “We will start in March.”');
    expect(screen.getByText('Access is limited to named staff.')).toBeInTheDocument();
  });

  it('shows the question a quote answers when the server sent it, in the same pattern for the requester and a domain, and the plain form when it did not', async () => {
    const user = userEvent.setup();
    fake.nextSummaryDraft = insightsDraft({
      points: [
        { text: 'The request is a booking page.', section: 'request', quote: 'Equipment loan booking page for the simulation lab', quoteLabel: 'What is the name of your request?' },
        { text: 'Applications puts the cost at five thousand.', section: 'door:legal', quote: '$5,000', quoteLabel: 'What is the estimated development cost (CapEx)?' },
        { text: 'The team wants to start in March.', section: 'request', quote: 'We will start in March.' },
      ],
      differences: [],
    });
    open();
    await draftNow(user);
    const text = document.body.textContent ?? '';
    expect(text).toContain('The requester wrote, for “What is the name of your request?”: “Equipment loan booking page for the simulation lab”');
    expect(text).toContain('Legal answered, for “What is the estimated development cost (CapEx)?”: “$5,000”');
    expect(text).toContain('The requester wrote: “We will start in March.”');
    expect(text).not.toContain('“What is the name of your request?: ');
  });

  it('shows the sign-off state in words beside the domain heading', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    const security = screen.getByRole('heading', { name: 'Security' }).parentElement as HTMLElement;
    expect(within(security).getByText('Signed off')).toBeInTheDocument();
    const legal = screen.getByRole('heading', { name: 'Legal' }).parentElement as HTMLElement;
    expect(within(legal).getByText('Waiting')).toBeInTheDocument();
  });

  it('has no decision, recommendation or score', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.queryByText(/recommend|approve|score/i)).toBeNull();
  });

  it('reaches a confirmed summary in two actions: Draft, then Confirm, with no dialog', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
    await screen.findByText('Draft, not confirmed');
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
    expect(await screen.findByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
    expect(fake.writes().map((w) => w.path)).toEqual(['/submissions/r1/ai-jobs', '/submissions/r1/committee-summary/decision']);
    expect(fake.writes()[1]?.body).toMatchObject({ decision: 'accept' });
    expect(screen.queryByText('Draft, not confirmed')).toBeNull();
  });

  it('shows the same structure once confirmed', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
    await screen.findByText(/Confirmed by Bea Lin/);
    expect(screen.getByText('Where the domains differ')).toBeInTheDocument();
    expect(screen.getByText('Nothing yet from: Project management.')).toBeInTheDocument();
    expect(document.body.textContent).toContain('Security wrote: “Only named staff can sign in.”');
  });

  it('keeps Edit and Reject as secondary actions; an edited confirmation shows the lead\'s own text', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Edit the summary' }));
    const box = await screen.findByRole('textbox', { name: /Your summary/ });
    await user.clear(box);
    await user.type(box, 'My own words.');
    await user.click(screen.getByRole('button', { name: 'Confirm my edited summary' }));
    expect(await screen.findByText('My own words.')).toBeInTheDocument();
    expect(screen.queryByText('Where the domains differ')).toBeNull();
  });

  it('rejecting drops the draft', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Reject the draft summary' }));
    await screen.findByRole('button', { name: 'Draft insights with AI' });
    expect(screen.queryByText(/Confirmed by/)).toBeNull();
  });

  it('is reachable by keyboard in reading order: Confirm, Edit, Reject', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Confirm the insights' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Edit the summary' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Reject the draft summary' })).toHaveFocus();
  });

  it('has no axe violations as a draft and once confirmed', async () => {
    const user = userEvent.setup();
    const { container } = open();
    await draftNow(user);
    expect(await axe(container, noContrast)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
    await screen.findByText(/Confirmed by Bea Lin/);
    expect(await axe(container, noContrast)).toHaveNoViolations();
  });
});

describe('asking again after the summary is confirmed, and not after the decision', () => {
  it('after Confirm the button reads "Draft again with AI", sits after the confirmed summary, and is not a primary action', async () => {
    const user = userEvent.setup();
    open();
    await draftNow(user);
    await user.click(screen.getByRole('button', { name: 'Confirm the insights' }));
    await screen.findByText(/Confirmed by Bea Lin/);
    const again = await screen.findByRole('button', { name: 'Draft again with AI' });
    expect(screen.queryByRole('button', { name: 'Draft insights with AI' })).toBeNull();
    expect(again.className).not.toMatch(/primary/);
    const confirmed = screen.getByRole('group', { name: 'Confirmed summary' });
    expect(confirmed.compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('once the decision is recorded no draft is offered, confirmed or not', async () => {
    fake.summary.confirmed = { text: 'The confirmed summary.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    renderAi(<AppCommitteeSummary governance decided submissionId="r1" requestName="ITR-2026-0001" />);
    await screen.findByText('The confirmed summary.');
    expect(screen.queryByRole('button', { name: /Draft/ })).toBeNull();
  });
});

describe('the states around the draft', () => {
  it('says AI is not set up, with the reason, and offers no draft', async () => {
    fake.summary.request = { allowed: false, reasons: ['The AI summary is off.'] };
    open();
    expect(await screen.findByText('The AI summary is off.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draft insights with AI' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('says it is preparing while the job runs', async () => {
    fake.pollsBeforeDone = 50;
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
    expect(await screen.findByText(/Preparing a draft of the insights/)).toBeInTheDocument();
  });

  it('says in words when it failed and offers to try again', async () => {
    fake.outcome = { failed: 'unavailable' };
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The AI service could not be reached.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('says the AI made nothing when the job ends with nothing kept', async () => {
    fake.outcome = 'empty';
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Draft insights with AI' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The AI could not produce insights from this request.');
  });

  it('a draft with nothing kept says so and offers no Confirm, only Edit and Reject', async () => {
    fake.nextSummaryDraft = insightsDraft({ points: [], differences: [], nothingYet: [], quotes: [], text: '' });
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByText('The AI kept nothing from this request. It could not back any point with words from it.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm the insights' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit the summary' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject the draft summary' })).toBeInTheDocument();
  });

  it('a draft with only "nothing yet" lists those domains in one line', async () => {
    fake.nextSummaryDraft = insightsDraft({ points: [], differences: [], quotes: [], nothingYet: [{ domain: 'security', label: 'Security' }, { domain: 'legal', label: 'Legal' }] });
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.getByText('No points yet: no domain has written anything the AI could use.')).toBeInTheDocument();
    expect(screen.getByText('Nothing yet from: Security, Legal.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm the insights' })).toBeNull();
  });

  it('leaves out the differences heading when there are none', async () => {
    fake.nextSummaryDraft = insightsDraft({ differences: [] });
    const user = userEvent.setup();
    open();
    await draftNow(user);
    expect(screen.queryByText('Where the domains differ')).toBeNull();
  });
});

describe('version 1 payloads are unchanged', () => {
  it('on the governance page a version 1 draft is not shown, and a version 1 confirmed summary shows its text', async () => {
    fake.summary.draft = draftSummary();
    fake.summary.confirmed = { text: 'Confirmed words.', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false };
    open();
    expect(await screen.findByText('Confirmed words.')).toBeInTheDocument();
    expect(screen.queryByText(draftSummary().text)).toBeNull();
    expect(screen.queryByText('Where the domains differ')).toBeNull();
  });

  it('the read-only summary shows a version 2 confirmed summary as structure and a draft never', async () => {
    const { suggestionId: _a, jobId: _b, status: _c, ...kept } = insightsDraft() as unknown as Record<string, unknown>;
    void [_a, _b, _c];
    fake.summary.confirmed = { ...kept, text: 'x', confirmedBy: 'Bea Lin', confirmedAt: '2026-12-05T09:00:00.000Z', edited: false } as never;
    renderAi(<AppConfirmedSummary submissionId="r1" labels={{ security: 'Security' }} />);
    expect(await screen.findByText('Where the domains differ')).toBeInTheDocument();
    expect(screen.getByText(/Confirmed by Bea Lin/)).toBeInTheDocument();
  });
});
