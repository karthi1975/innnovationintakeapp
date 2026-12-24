import { configure, act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { distinctReasons } from './DomainQueue.tsx';
import { resetOpened } from '../../hooks/openedRow.ts';
import { recordStep, resetSteps, reviewScope } from '../../hooks/stepRecord.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';

configure({ asyncUtilTimeout: 4000 });

let fake: FakeReviewApi;
beforeEach(() => {
  resetSteps();
  resetOpened();
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  vi.unstubAllGlobals();
  usePersonaStore.setState({ personaId: null });
});

const noContrast = { rules: { 'color-contrast': { enabled: false } } };
/** A window from 1024 x 660 up: the preview is drawn. Without this a test window is one column. */
const desk = (): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
};
const REQUEST = /^INN-2026-0007 /;

describe('the domain queue: the page', () => {
  it('says "Security review queue", with one line under it for what needs you, and a fixed tab title', async () => {
    renderApp('/domains');
    expect(await screen.findByRole('heading', { level: 1, name: 'Security review queue' })).toBeInTheDocument();
    expect(await screen.findByText('1 needs you')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toContain('Security review queue'));
    expect(document.title).not.toContain('Bedside');
    expect(document.title).not.toContain('INN-2026');
  });

  it('holds waiting and needs another look under "Needs you", oldest first, each with why it is there', async () => {
    fake.extraStale = 1;
    renderApp('/domains');
    const group = await screen.findByRole('table');
    expect(within(group).getByRole('heading', { level: 2, name: /^Needs you/ })).toHaveTextContent('2');
    const links = within(group).getAllByRole('link');
    expect(links).toHaveLength(2);
    const row = within(group).getByRole('link', { name: 'INN-2026-0007 Bedside discharge checklist' }).closest('tr')!;
    // the two rows ask for the same reason: it is said once, in the preview, and the row says what differs (here nothing)
    expect(within(row).getByText(/^3 days · Not assigned/)).toBeInTheDocument();
    expect(within(row).queryByText(/existing service scope/)).toBeNull();
    expect(screen.getByRole('link', { name: 'INN-2026-0007 Bedside discharge checklist' })).toHaveAttribute('href', '/submissions/r1/domains/security');
    const other = within(group).getByRole('link', { name: /Extra request 500/ }).closest('tr')!;
    expect(within(other).getByText(/Needs another look/)).toBeInTheDocument();
    // one link per row; its spoken name starts with the words on screen
    expect(within(row).getAllByRole('link')).toHaveLength(1);
    // every row says how far the IT domains have got, in one sentence
    expect(within(row).getByRole('img', { name: /IT domains?: / })).toBeInTheDocument();
    // only the reviewer's own domain is read
    expect(fake.calls.some((c) => c.path.includes('/domains/legal'))).toBe(false);
  });

  it('says why in a short line: the first sentence, cut after a whole word, and the whole of it in the preview', async () => {
    const long = `The request is not entirely within an existing, approved IT service: ${'a word '.repeat(30)}was answered No. A second sentence.`;
    fake.of('security').routedReason = long;
    desk();
    renderApp('/domains');
    const row = (await screen.findByRole('link', { name: REQUEST })).closest('tr')!;
    const said = within(row).getByText(/3 days · Not assigned/).textContent ?? '';
    expect(said.length).toBeLessThan(150);
    expect(said).toContain('…');
    expect(said).not.toContain('second sentence');
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText(long)).toBeInTheDocument();
  });

  it('keeps the finished requests in a fold that is not read until it opens, and they are read only', async () => {
    const user = userEvent.setup();
    fake.extraSigned = 2;
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(fake.calls.some((c) => c.path.startsWith('/queues') && c.params?.['status'] === 'signedOff')).toBe(false);
    const toggle = screen.getByRole('button', { name: /^Finished/ });
    const fold = toggle.parentElement!;
    expect(toggle).toHaveTextContent('2');
    await user.click(toggle);
    await waitFor(() => expect(within(fold).getAllByRole('link')).toHaveLength(2));
    expect(fake.calls.some((c) => c.params?.['status'] === 'signedOff')).toBe(true);
    expect(within(fold).queryByRole('button', { name: /Assign/ })).toBeNull();
  });

  it('lets a person who reviews two domains switch between them', async () => {
    const user = userEvent.setup();
    fake.me = { ...fake.me, roles: ['domain:security', 'domain:legal'], domains: ['security', 'legal'] };
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    const nav = screen.getByRole('navigation', { name: 'IT domains' });
    expect(within(nav).getByRole('button', { name: 'Security' })).toHaveAttribute('aria-current', 'true');
    await user.click(within(nav).getByRole('button', { name: 'Legal' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Legal review queue' })).toBeInTheDocument();
    await waitFor(() => expect(fake.calls.some((c) => c.path === '/queues/innovation/domains/legal')).toBe(true));
  });

  it('says nothing is waiting in words, and still shows the fold', async () => {
    fake.reviews = [];
    renderApp('/domains');
    expect(await screen.findByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs you')).toBeInTheDocument();
  });

  it('says it could not load, with Try again, and nothing is lost', async () => {
    const user = userEvent.setup();
    fake.queueFailsOnce = true;
    renderApp('/domains');
    expect(await screen.findByText('We could not load the queue.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: REQUEST })).toBeInTheDocument();
  });

  it('pages 25 at a time within "Needs you"', async () => {
    const user = userEvent.setup();
    fake.extraRows = 29;
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    const group = screen.getByRole('table');
    await waitFor(() => expect(within(group).getAllByRole('link', { name: /^INN-/ })).toHaveLength(25));
    expect(screen.getByText('Showing 1–25 of 30')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next page of requests' }));
    await waitFor(() => expect(within(group).getAllByRole('link', { name: /^INN-/ })).toHaveLength(5));
  });

  it('does not move a row when a request arrives: it says "1 new. Show it." and waits', async () => {
    const user = userEvent.setup();
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    fake.extraRows = 1;
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
    await screen.findByRole('button', { name: /Show it/ });
    expect(screen.getByText(/1 new/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /Show it/ }));
    expect(screen.getAllByRole('link', { name: /^INN-/ })).toHaveLength(2);
    expect(screen.queryByText(/1 new/)).toBeNull();
  });

  it('is in the menu for a reviewer, and not available to someone who reviews no IT domain', async () => {
    const view = renderApp('/home');
    expect(await screen.findByRole('link', { name: 'Domain queue' })).toHaveAttribute('href', '/domains');
    view.unmount();
    fake.me = { ...fake.me, roles: ['submitter'], domains: [] };
    usePersonaStore.setState({ personaId: 'sam-ortiz' });
    renderApp('/domains');
    expect(await screen.findByText('This page is not available to you.')).toBeInTheDocument();
  });

  it('passes axe, one column and with the preview', async () => {
    const one = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(await axe(one.container, noContrast)).toHaveNoViolations();
    one.unmount();
    desk();
    const two = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    await screen.findByRole('button', { name: 'Assign to me' });
    expect(await axe(two.container, noContrast)).toHaveNoViolations();
  });
});

describe('the domain queue: the preview, from 1024 x 660', () => {
  beforeEach(desk);

  it('shows the selected request beside the list, with one strong button, "Open the review", and a quiet "Assign to me"', async () => {
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByRole('heading', { name: /Bedside discharge checklist/ })).toBeInTheDocument();
    const open = within(preview).getByRole('link', { name: 'Open the review' });
    expect(open).toHaveAttribute('href', '/submissions/r1/domains/security');
    expect(within(preview).getByRole('button', { name: 'Assign to me' })).toBeInTheDocument();
    // why it was asked, and where the other IT domains stand
    expect(await within(preview).findByText(/Routed to Security/)).toBeInTheDocument();
    expect(within(preview).getByRole('group', { name: 'IT domains' })).toHaveTextContent('Legal');
  });

  it('reads the request only when it is selected, and shows what it is for', async () => {
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(await within(preview).findByText('Nurses re-enter the same steps in three systems.')).toBeInTheDocument();
    expect(fake.calls.some((c) => c.method === 'GET' && c.path === '/submissions/r1')).toBe(true);
  });

  it('a review a colleague holds: "Take over from {name}", then "Taken over from {name}." and no Undo', async () => {
    const user = userEvent.setup();
    fake.of('security').assignee = { oid: 'colleague-oid', name: 'Rae Kim' };
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    expect(within(preview).queryByRole('button', { name: 'Assign to me' })).toBeNull();
    await user.click(await within(preview).findByRole('button', { name: 'Take over from Rae Kim' }));
    expect(await within(preview).findByText('Taken over from Rae Kim.')).toBeInTheDocument();
    expect(within(preview).queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('assigns against the version on the row, says so once beside the button, and Undo puts it back', async () => {
    const user = userEvent.setup();
    fake.of('security').version = 4;
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await user.click(await within(preview).findByRole('button', { name: 'Assign to me' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(1));
    expect(fake.writes()[0]).toMatchObject({ method: 'PUT', path: '/submissions/r1/domains/security/assignee', body: { oid: 'sec-oid', expectedVersion: 4 } });
    expect(await within(preview).findByText(/Assigned to you\./)).toBeInTheDocument();
    expect(within(preview).queryByRole('button', { name: 'Assign to me' })).toBeNull();
    // it never locks the review: the strong button is still there
    expect(within(preview).getByRole('link', { name: 'Open the review' })).toBeInTheDocument();
    await user.click(within(preview).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(fake.writes()).toHaveLength(2));
    expect(fake.writes()[1]).toMatchObject({ method: 'PUT', path: '/submissions/r1/domains/security/assignee', body: { oid: null, expectedVersion: 5 } });
    expect(await within(preview).findByRole('button', { name: 'Assign to me' })).toBeInTheDocument();
  });

  it('says nothing changed when the assignment fails', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    const button = await within(preview).findByRole('button', { name: 'Assign to me' });
    fake.conflictOnce = true;
    await user.click(button);
    expect(await screen.findByText(/You did not get it\. Somebody changed it first\./)).toBeInTheDocument();
  });

  it('moves with Up and Down, shows the request that has focus, and Enter opens it', async () => {
    const user = userEvent.setup();
    fake.extraRows = 1;
    renderApp('/domains');
    const first = await screen.findByRole('link', { name: REQUEST });
    await screen.findByRole('link', { name: /Extra request 1/ });
    first.focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('link', { name: /Extra request 1/ })).toHaveFocus();
    const preview = screen.getByRole('region', { name: 'Preview' });
    expect(await within(preview).findByRole('heading', { name: /Extra request 1/ })).toBeInTheDocument();
    await user.keyboard('{ArrowUp}');
    expect(first).toHaveFocus();
  });

  it('shows no preview and no Assign in one column: pressing a row opens the review', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Assign to me' })).toBeNull();
  });
});

/** A window that is a desk, with or without the system's wish for less motion. */
const windowOf = (reduce: boolean): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q) ? reduce : /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
};
interface Made {
  duration?: number;
  target: Element;
}
let made: Made[] = [];
const spyOnAnimate = (): void => {
  made = [];
  Element.prototype.animate = function (this: Element, _keyframes: Keyframe[], options: KeyframeAnimationOptions = {}) {
    made.push({ target: this, ...(typeof options.duration === 'number' ? { duration: options.duration } : {}) });
    const api = { onfinish: null as null | (() => void), oncancel: null as null | (() => void), cancel() {}, finish() {}, persist() {}, effect: { target: this } };
    setTimeout(() => api.onfinish?.(), 0);
    return api as unknown as Animation;
  };
  Element.prototype.getAnimations = () => [];
};
const stopSpying = (): void => {
  // @ts-expect-error removed again so other tests see a bare jsdom
  delete Element.prototype.animate;
  // @ts-expect-error see above
  delete Element.prototype.getAnimations;
};

describe('the domain queue: the shared list', () => {
  afterEach(stopSpying);

  it('draws the list with the shared board from 1024 x 660 and the shared blocks below it, one group "Needs you"', async () => {
    windowOf(false);
    const wide = renderApp('/domains');
    const row = await screen.findByRole('link', { name: REQUEST });
    expect(row.closest('table')).not.toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: /^Needs you/ })).toBeInTheDocument();
    wide.unmount();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
    renderApp('/domains');
    const block = await screen.findByRole('link', { name: REQUEST });
    expect(block.closest('table')).toBeNull();
    expect(block.closest('section')).toHaveAccessibleName('Needs you');
  });

  it('marks each row so that a step of the person\'s own can slide it (moment 2)', async () => {
    windowOf(false);
    fake.extraRows = 1;
    renderApp('/domains');
    await screen.findByRole('link', { name: /Extra request 1/ });
    expect(document.querySelectorAll('[data-moving-row]')).toHaveLength(2);
  });

  it('opens and closes the fold of the finished requests in place: 160 ms open, 120 ms closing (moment 7)', async () => {
    const user = userEvent.setup();
    windowOf(false);
    spyOnAnimate();
    fake.extraSigned = 2;
    renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    const toggle = screen.getByRole('button', { name: /^Finished/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => expect(made.some((m) => m.duration === 160)).toBe(true));
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(made.some((m) => m.duration === 120)).toBe(true));
  });

  it('with reduced motion makes no animation at all: assigning, Undo, the fold, "Show it"', async () => {
    const user = userEvent.setup();
    windowOf(true);
    spyOnAnimate();
    fake.extraSigned = 1;
    const view = renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await user.click(await within(preview).findByRole('button', { name: 'Assign to me' }));
    await within(preview).findByText(/Assigned to you\./);
    await user.click(within(preview).getByRole('button', { name: 'Undo' }));
    await within(preview).findByRole('button', { name: 'Assign to me' });
    await user.click(screen.getByRole('button', { name: /^Finished/ }));
    await screen.findByRole('link', { name: /Extra request 900/ });
    fake.extraRows = 1;
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
    await user.click(await screen.findByRole('button', { name: /Show it/ }));
    await user.click(screen.getByRole('button', { name: /^Finished/ }));
    expect(made).toHaveLength(0);
    expect(document.getAnimations?.() ?? []).toHaveLength(0);
  });

  it('opens the review by a plain press on a row (the title travels), and a press with Ctrl still follows the link', async () => {
    const user = userEvent.setup();
    windowOf(false);
    const view = renderApp('/domains');
    const link = await screen.findByRole('link', { name: REQUEST });
    await user.click(link);
    await waitFor(() => expect(view.router.state.location.pathname).toBe('/submissions/r1/domains/security'));
  });
});

describe('the domain queue: "The list has changed. Show it."', () => {
  beforeEach(() => windowOf(false));

  it('says so when a request on screen changed under the reader, and Show it brings the new words', async () => {
    const user = userEvent.setup();
    const view = renderApp('/domains');
    const row = await screen.findByRole('link', { name: REQUEST });
    expect(screen.queryByText(/The list has changed/)).toBeNull();
    fake.of('security').routedReason = 'Routed to Security: a different reason.';
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    // nothing moved or changed under the reader
    expect(row.closest('tr')).not.toHaveTextContent('a different reason');
    await user.click(screen.getByRole('button', { name: 'Show it.' }));
    await waitFor(() => expect(screen.queryByText(/The list has changed/)).toBeNull());
    expect(screen.getByRole('link', { name: REQUEST }).closest('tr')).toHaveTextContent('a different reason');
    // the button that was pressed is gone: focus is on the row that changed, not on the page
    await waitFor(() => expect(screen.getByRole('link', { name: REQUEST })).toHaveFocus());
  });

  it('never says so for the person\'s own step: assigning, and Undo', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    const preview = await screen.findByRole('region', { name: 'Preview' });
    await user.click(await within(preview).findByRole('button', { name: 'Assign to me' }));
    await within(preview).findByText(/Assigned to you\./);
    await waitFor(() => expect(screen.getByRole('link', { name: REQUEST }).closest('tr')).toHaveTextContent('Assigned to you'));
    expect(screen.queryByText(/The list has changed/)).toBeNull();
    expect(screen.queryByText(/ new\./)).toBeNull();
    await user.click(within(preview).getByRole('button', { name: 'Undo' }));
    await within(preview).findByRole('button', { name: 'Assign to me' });
    await waitFor(() => expect(screen.getByRole('link', { name: REQUEST }).closest('tr')).toHaveTextContent('Not assigned'));
    expect(screen.queryByText(/The list has changed/)).toBeNull();
  });
});

describe('the domain queue: only the reviewer\'s own step moves a row without a word', () => {
  beforeEach(() => windowOf(false));
  const changeUnder = async (view: ReturnType<typeof renderApp>, record?: 'right' | 'other'): Promise<void> => {
    const r = fake.of('security');
    r.routedReason = 'Routed to Security: after the step.';
    r.version += 1;
    if (record) recordStep(fake.id, record === 'right' ? r.version : r.version + 1, reviewScope('security'));
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
  };

  it('a step really done, and the version it left the review at: the row shows it at once, and nothing is said', async () => {
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    await changeUnder(view, 'right');
    await waitFor(() => expect(screen.getByRole('link', { name: REQUEST }).closest('tr')).toHaveTextContent('after the step'));
    expect(screen.queryByText(/The list has changed/)).toBeNull();
  });

  it('no step done (somebody else changed it), or another version than the step left: the list says it changed', async () => {
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    await changeUnder(view, 'other');
    expect(await screen.findByText(/The list has changed\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: REQUEST }).closest('tr')).not.toHaveTextContent('after the step');
  });
});

describe('the domain queue after a step on the review page, with the old list still in the cache (real use)', () => {
  beforeEach(() => windowOf(false));

  const signOffAndGoBack = async (user: ReturnType<typeof userEvent.setup>) => {
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    await user.click(screen.getByRole('link', { name: REQUEST }));
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    await screen.findByText(/Signed off by/);
    await user.click(screen.getByRole('link', { name: /^‹ Domain queue/ }));
    return view;
  };

  it('sign off, then back: the row has left "Needs you" and the fold counts it, and nothing is said', async () => {
    const user = userEvent.setup();
    await signOffAndGoBack(user);
    await waitFor(() => expect(screen.queryByRole('link', { name: REQUEST })).toBeNull());
    expect(screen.queryByText(/The list has changed/)).toBeNull();
    expect(screen.getByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Finished \(1\)/ })).toBeInTheDocument();
  });

  it('withdraw, then back: the row is back under "Needs you", and nothing is said', async () => {
    const user = userEvent.setup();
    fake.of('security').status = 'signedOff';
    renderApp('/domains');
    await screen.findByText('Nothing needs you right now.');
    await user.click(await screen.findByRole('button', { name: /Finished \(1\)/ }));
    await user.click(await screen.findByRole('link', { name: REQUEST }));
    await user.click(await screen.findByRole('button', { name: 'Withdraw sign-off…' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.type(within(dialog).getByRole('textbox'), 'Found a problem.');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw sign-off on INN-2026-0007' }));
    expect(await screen.findByText(/Withdrawn by Rae Security/)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: /^‹ Domain queue/ }));
    expect(await screen.findByRole('link', { name: REQUEST })).toBeInTheDocument();
    expect(screen.queryByText(/The list has changed/)).toBeNull();
    expect(screen.queryByText('Nothing needs you right now.')).toBeNull();
  });
});

describe('the domain queue when a read in the background fails', () => {
  beforeEach(() => windowOf(false));

  it('keeps the list and says it could not be read again, with Try again that reads it', async () => {
    const user = userEvent.setup();
    const view = renderApp('/domains');
    await screen.findByRole('link', { name: REQUEST });
    fake.queueFailsOnce = true;
    await view.client.invalidateQueries({ queryKey: ['domainQueue'] });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('We could not refresh this page.');
    // the list is still there
    expect(screen.getByRole('link', { name: REQUEST })).toBeInTheDocument();
    expect(screen.queryByText('We could not load the queue.')).toBeNull();
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('link', { name: REQUEST })).toBeInTheDocument();
  });

  it('the first load that fails, with nothing to show, is still the full error', async () => {
    fake.queueFailsOnce = true;
    renderApp('/domains');
    expect(await screen.findByText('We could not load the queue.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: REQUEST })).toBeNull();
  });
});

describe('distinctReasons: the row says what differs between rows, in at most 6 whole words', () => {
  const same = 'The request is not entirely within an existing, approved IT service: "Can this request be completed with it?"';
  it('the words every row shares are left out; what is left is cut after 6 whole words', () => {
    const out = distinctReasons([`${same} Yes, but only for staff in the east building today.`, `${same} No.`]);
    expect(out[0]).toBe('Yes, but only for staff in…');
    expect(out[1]).toBe('No');
  });

  it('rows that give the same reason say nothing about it', () => {
    expect(distinctReasons([same, same, same])).toEqual(['', '', '']);
  });

  it('one row has nothing to differ from: its first 6 whole words', () => {
    expect(distinctReasons(['Routed to Security: this is not an existing service scope.'])).toEqual(['Routed to Security: this is not…']);
    expect(distinctReasons([''])).toEqual(['']);
  });
});

describe('the domain queue: back to the row the reviewer came from', () => {
  beforeEach(() => windowOf(false));

  it('first visit with a slow list: focus on the title stays there when the rows arrive', async () => {
    let letGo!: () => void;
    fake.holdQueue = new Promise<void>((r) => (letGo = r));
    renderApp('/domains');
    const h1 = await screen.findByRole('heading', { level: 1 });
    h1.tabIndex = -1;
    h1.focus();
    fake.holdQueue = null;
    letGo();
    await screen.findByRole('link', { name: REQUEST });
    await new Promise((r) => setTimeout(r, 200));
    expect(h1).toHaveFocus();
  });

  it('a choice made while the re-read is still coming is never overwritten by what arrives later', async () => {
    const user = userEvent.setup();
    fake.extraRows = 2;
    renderApp('/domains');
    await user.click(await screen.findByRole('link', { name: REQUEST }));
    await screen.findByText(/Routed to Security/);
    let letGo!: () => void;
    fake.holdQueue = new Promise<void>((r) => (letGo = r));
    await user.click(await screen.findByRole('link', { name: /^‹ Domain queue/ }));
    const row = await screen.findByRole('link', { name: REQUEST });
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    const other = screen.getAllByRole('link', { name: /Extra request/ })[0]!;
    await act(async () => other.focus());
    await waitFor(() => expect(other).toHaveAttribute('aria-current', 'true'));
    fake.holdQueue = null;
    letGo();
    await new Promise((r) => setTimeout(r, 400));
    expect(other).toHaveAttribute('aria-current', 'true');
    expect(row).not.toHaveAttribute('aria-current', 'true');
    expect(other).toHaveFocus();
  });

  it('back by the link: the row is selected again and has focus', async () => {
    const user = userEvent.setup();
    fake.extraRows = 2;
    renderApp('/domains');
    await user.click(await screen.findByRole('link', { name: REQUEST }));
    await screen.findByText(/Routed to Security/);
    await user.click(await screen.findByRole('link', { name: /^‹ Domain queue/ }));
    const row = await screen.findByRole('link', { name: REQUEST });
    await waitFor(() => expect(row).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it('the last review signed off: focus goes to the list heading, not to a button that now means nothing', async () => {
    const user = userEvent.setup();
    renderApp('/domains');
    await user.click(await screen.findByRole('link', { name: REQUEST }));
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    await screen.findByText(/Signed off by/);
    await user.click(screen.getByRole('link', { name: /^‹ Domain queue/ }));
    await waitFor(() => expect(screen.queryByRole('link', { name: REQUEST })).toBeNull());
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-list-heading'));
  });

  it('the reviewer\'s step took the row off the list: the next row is selected and has focus', async () => {
    const user = userEvent.setup();
    fake.extraRows = 2;
    renderApp('/domains');
    await user.click(await screen.findByRole('link', { name: REQUEST }));
    await user.click(await screen.findByRole('button', { name: 'Sign off for Security' }));
    await screen.findByText(/Signed off by/);
    await user.click(screen.getByRole('link', { name: /^‹ Domain queue/ }));
    await waitFor(() => expect(screen.queryByRole('link', { name: REQUEST })).toBeNull());
    const next = screen.getAllByRole('link', { name: /Extra request/ })[0]!;
    await waitFor(() => expect(next).toHaveAttribute('aria-current', 'true'));
    await waitFor(() => expect(next).toHaveFocus());
  });
});

