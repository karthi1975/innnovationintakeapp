/**
 * Review round 3, M1: a refusal ("changed since you opened it") must be followed by a retry that WORKS. The page reads the review again after the
 * refusal and, once that read is drawn, what it shows is what the reviewer sees now: one refusal, then the retry goes through. A second colleague
 * change in between is refused again. The first version is taken only from a read made since the page opened (never from a cached copy).
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordBarAssign, resetSteps } from '../../hooks/stepRecord.ts';
import { usePersonaStore } from '../../platform/mock/personaStore.ts';
import { FakeReviewApi } from '../../test/fakeReviewApi.ts';
import { renderApp } from '../../test/renderApp.tsx';
import { reread } from '../../test/rereads.ts';

let fake: FakeReviewApi;
beforeEach(() => {
  resetSteps();
  fake = new FakeReviewApi();
  fake.install();
  usePersonaStore.setState({ personaId: 'reviewer-security' });
});
afterEach(() => {
  fake.uninstall();
  usePersonaStore.setState({ personaId: null });
});
const signOff = () => screen.findByRole('button', { name: 'Sign off for Security' });
const colleagueChange = () => void (fake.of('security').version += 1);
const signedOff = () => expect(fake.of('security').status).toBe('signedOff');
const notSignedOff = () => expect(fake.of('security').status).not.toBe('signedOff');

describe('M1a: opened at one version, a colleague moved it, Sign off', () => {
  it('is refused once, the page reads again, and the retry goes through', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    await signOff();
    colleagueChange();
    await user.click(await signOff());
    expect(await screen.findAllByText(/changed since you opened it/i)).not.toHaveLength(0);
    notSignedOff();
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('a second colleague change between the refusal and the retry is refused again, and the next retry goes through', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    await signOff();
    colleagueChange();
    await user.click(await signOff());
    await screen.findAllByText(/changed since you opened it/i);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign off for Security' })).toBeEnabled());
    colleagueChange(); // a second change the page has not read
    await user.click(await signOff());
    await waitFor(() => expect(fake.writes().filter((w) => w.path.endsWith('/sign-off')).length).toBe(2));
    notSignedOff();
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('the person typed comment stays through the refusal and goes out with the retry', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    const box = await screen.findByRole('textbox', { name: /comment/i });
    await user.type(box, 'Looks fine to me');
    colleagueChange();
    await user.click(await signOff());
    await screen.findAllByText(/changed since you opened it/i);
    expect(screen.getByRole('textbox', { name: /comment/i })).toHaveValue('Looks fine to me');
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    expect(fake.of('security').comment).toBe('Looks fine to me');
  });

  it('take over: refused once, then works', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    const take = await screen.findByRole('button', { name: /^Assign to me/ });
    colleagueChange();
    await user.click(take);
    await screen.findAllByText(/changed since you opened it/i);
    await user.click(await screen.findByRole('button', { name: /^Assign to me/ }));
    await waitFor(() => expect(fake.of('security').assignee?.oid).toBe(fake.me.oid));
  });
});

describe('L3: a blocked sign-off reads again but does not move the version seen', () => {
  it('unblocked by a colleague who also moved the review: at worst one "changed", then the retry goes through', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    await signOff();
    fake.of('security').signOffBlocked = ['A required answer is missing.'];
    await user.click(await signOff());
    await screen.findAllByText(/A required answer is missing/);
    fake.of('security').signOffBlocked = [];
    colleagueChange(); // their door work took the review: one further
    await reread(client); // their door work refreshes the page
    await user.click(await signOff());
    await screen.findAllByText(/changed since you opened it/i);
    notSignedOff();
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });
  it('unblocked by the door work alone (the review did not move): goes through', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    await signOff();
    fake.of('security').signOffBlocked = ['A required answer is missing.'];
    await user.click(await signOff());
    await screen.findAllByText(/A required answer is missing/);
    fake.of('security').signOffBlocked = [];
    await reread(client); // the door work refreshes the page
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });
});

describe('M1a: the read after the refusal fails', () => {
  it('the old version is kept, the page says it could not refresh and offers Try again; once reads work a retry is refused once more and then goes through', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    await signOff();
    colleagueChange();
    fake.failReviewReads = true;
    await user.click(await signOff());
    expect(await screen.findByText('We could not refresh this page.')).toBeInTheDocument();
    fake.failReviewReads = false;
    await user.click((await screen.findAllByRole('button', { name: 'Try again' }))[0]!);
    await waitFor(() => expect(screen.queryByText('We could not refresh this page.')).toBeNull());
    await user.click(await signOff());
    await screen.findAllByText(/changed since you opened it/i);
    notSignedOff();
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });
});

describe('M1b/M1c: the page is opened again with an older copy cached', () => {
  const openAndLeave = async () => {
    const app = renderApp('/submissions/r1/domains/security');
    await signOff();
    await act(() => app.router.navigate('/domains'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Sign off for Security' })).toBeNull());
    return app;
  };
  it('M1b: a colleague changed it while away: the first Sign off goes through (the version comes from the read made now), no "changed"', async () => {
    const user = userEvent.setup();
    const app = await openAndLeave();
    colleagueChange();
    await act(() => app.router.navigate('/submissions/r1/domains/security'));
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    expect(screen.queryByText(/changed since you opened it/i)).toBeNull();
    signedOff();
  });
  it('M1c: the change was the person own assign from the bar on another page: the same', async () => {
    const user = userEvent.setup();
    const app = await openAndLeave();
    colleagueChange();
    recordBarAssign('r1', fake.of('security').version, 'review:security');
    await act(() => app.router.navigate('/submissions/r1/domains/security'));
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    expect(screen.queryByText(/changed since you opened it/i)).toBeNull();
    signedOff();
  });
  it('if the read made now fails, the cached copy is not used for a write: the page says it could not be read and offers a retry', async () => {
    const app = await openAndLeave();
    colleagueChange();
    fake.failReviewReads = true;
    await act(() => app.router.navigate('/submissions/r1/domains/security'));
    expect(await screen.findByRole('button', { name: /try again|retry|reload/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign off for Security' })).toBeNull();
  });
});
