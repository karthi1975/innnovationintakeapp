/**
 * The review page sends the version of the review this reviewer SAW. A colleague who signs off and withdraws bumps it; a re-read (focus, reconnect, the
 * list) brings the newer one under the reviewer, who must be told "changed" rather than silently going over it. The bar's own assign is followed.
 */
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { noteDoorWrite, snapshotReviews } from '../../hooks/queries/ownReads.ts';
import { recordBarAssign, recordOwnMove, resetSteps } from '../../hooks/stepRecord.ts';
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

describe('the review page after a colleague signed off and withdrew while it was open', () => {
  it('a re-read brings the newer version; Sign off is refused with the changed notice, nothing is signed', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    fake.of('security').version += 2; // signed off and withdrawn by a colleague
    await reread(client);
    await user.click(button);
    expect(await screen.findAllByText(/changed/i)).not.toHaveLength(0);
    expect(fake.of('security').status).not.toBe('signedOff');
  });

  it('the bar assign one version further is followed; a colleague change as well is not', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    fake.of('security').version += 1; // the reviewer own assign from the bar
    recordBarAssign('r1', fake.of('security').version, 'review:security');
    await reread(client);
    await user.click(button);
    await screen.findByRole('button', { name: /Withdraw/ });
    expect(fake.of('security').status).toBe('signedOff');
  });
});

/** What a door save does to the review, as the server does: the first save by staff takes an unassigned review (+1); otherwise the review does not move. */
async function ownDoorSave(client: import('@tanstack/react-query').QueryClient, takesReview: boolean) {
  const before = snapshotReviews(client, 'r1');
  if (takesReview)
    Object.assign(fake.of('security'), { assignee: { oid: fake.me.oid, name: fake.me.name, at: '2026-12-02T09:00:00.000Z' }, version: fake.of('security').version + 1 });
  await client.invalidateQueries({ queryKey: ['review', 'r1'] });
  noteDoorWrite(client, 'r1', before);
}
const colleagueTook = () =>
  Object.assign(fake.of('security'), { assignee: { oid: 'other-oid', name: 'Kim Roe', at: '2026-12-02T09:00:00.000Z' }, version: fake.of('security').version + 1 });
const signedOff = () => expect(fake.of('security').status).toBe('signedOff');

describe('H1: what the person own write moved is accepted, nothing else', () => {
  it('an own door save alone (it took the review), then sign off: goes through, no "changed"', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    await ownDoorSave(client, true);
    await user.click(button);
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('two own door saves in a row add up (the second moves nothing), then sign off: goes through', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    await ownDoorSave(client, true);
    await ownDoorSave(client, false);
    await user.click(button);
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('a colleague took the review, then my door save: the re-read holds their change too, so it is NOT accepted; sign off says "changed" and signs nothing', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    colleagueTook(); // v +1, not by me
    await ownDoorSave(client, false); // my save moved nothing
    await user.click(button);
    expect(await screen.findAllByText(/changed/i)).not.toHaveLength(0);
    expect(fake.of('security').status).not.toBe('signedOff');
  });

  it('a colleague change seen on screen first (a re-read), then my own door save: still not accepted', async () => {
    const user = userEvent.setup();
    const { client } = renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    colleagueTook();
    await client.invalidateQueries({ queryKey: ['review', 'r1'] }); // an unprompted read shows it
    await ownDoorSave(client, false);
    await user.click(button);
    expect(await screen.findAllByText(/changed/i)).not.toHaveLength(0);
    expect(fake.of('security').status).not.toBe('signedOff');
  });

  it('a score decision moves the review by one and says so: accepted only when it is exactly one further', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    fake.of('security').version += 1;
    recordOwnMove('r1', { kind: 'exact', version: fake.of('security').version }, 'review:security');
    await user.click(button);
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('a score decision that a colleague change came with (two further) is not accepted', async () => {
    const user = userEvent.setup();
    renderApp('/submissions/r1/domains/security');
    const button = await signOff();
    fake.of('security').version += 2;
    recordOwnMove('r1', { kind: 'exact', version: fake.of('security').version }, 'review:security');
    await user.click(button);
    expect(await screen.findAllByText(/changed/i)).not.toHaveLength(0);
    expect(fake.of('security').status).not.toBe('signedOff');
  });
});

describe('H2: a note left by an earlier visit never counts, and seen never goes backwards', () => {
  it('stale notes (a door save never followed by a sign-off, a bar assign) are dropped when the page opens at a newer version', async () => {
    const user = userEvent.setup();
    fake.of('security').version = 5;
    recordOwnMove('r1', { kind: 'exact', version: 6 }, 'review:security');
    recordOwnMove('r1', { kind: 'door', prev: { version: 5, mine: false }, next: { version: 6, mine: true } }, 'review:security');
    recordBarAssign('r1', 6, 'review:security');
    renderApp('/submissions/r1/domains/security');
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });

  it('notes of another request or domain do not count here', async () => {
    const user = userEvent.setup();
    recordOwnMove('r2', { kind: 'exact', version: 2 }, 'review:security');
    recordBarAssign('r1', 2, 'review:legal');
    renderApp('/submissions/r1/domains/security');
    await user.click(await signOff());
    await screen.findByRole('button', { name: /Withdraw/ });
    signedOff();
  });
});
