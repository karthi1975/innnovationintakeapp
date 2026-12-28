// Where the IT domains cannot work, an unsigned one reads as paused; where the request has ended, as not finished; and never as asked or at work.
import { describe, expect, it } from 'vitest';
import { domainProgress, domainProgressHeading, domainsAtWork } from './domainProgress.ts';
import { holderOf } from './holder.ts';
import { laneWords } from './AppRequestLanes.tsx';
import { cameBack } from './whereLine.ts';

const routing = [
  { domain: 'data', label: 'Data', routed: true, reason: 'r' },
  { domain: 'security', label: 'Security', routed: true, reason: 'r' },
  { domain: 'legal', label: 'Legal', routed: true, reason: 'r' },
];
const reviews = [
  { domain: 'data', label: 'Data', status: 'awaiting' as const, openedAt: '2026-12-01T10:00:00.000Z' },
  { domain: 'security', label: 'Security', status: 'signedOff' as const, signedOffAt: '2026-12-02T10:00:00.000Z' },
  { domain: 'legal', label: 'Legal', status: 'needsReReview' as const },
];
const started = [{ requirementId: 'd', domain: 'data', label: 'Data questions', state: 'inProgress' as const, reason: '' }];
const words = (work: 'open' | 'paused' | 'ended' | undefined, items = [] as typeof started) =>
  domainProgress({ routing, reviews, work, items }).rows.map((r) => laneWords(r, new Date('2026-12-06T12:00:00.000Z')).replace(/^Signed off.*/, 'Signed off'));

describe('domainProgress by what the domains can do', () => {
  it('open: as before', () => expect(words('open')).toEqual(['Asked 5 days ago', 'Signed off', 'Needs another look']));
  it('not known (an older server): as before', () => expect(words(undefined)).toEqual(words('open')));
  it('paused: also for work that was begun', () => {
    expect(words('paused')).toEqual(['Paused', 'Signed off', 'Paused']);
    expect(words('paused', started)[0]).toBe('Paused');
  });
  it('ended: not finished, whatever it was', () => {
    expect(words('ended')).toEqual(['Not finished', 'Signed off', 'Not finished']);
    expect(words('ended', started)[0]).toBe('Not finished');
    expect(domainProgress({ routing, reviews: [], work: 'ended' }).rows.map((r) => r.status)).toEqual(['Not finished', 'Not finished', 'Not finished']);
  });
  it('before any domain was asked: not started, and the heading does not say they are working on it', () => {
    expect(domainProgress({ routing, reviews: [], work: 'paused' }).rows.map((r) => r.status)).toEqual(['Not started', 'Not started', 'Not started']);
    expect(domainProgressHeading(3, 0, domainsAtWork('paused'))).toBe('IT domains on this request: 0 of 3 signed off');
    expect(domainProgressHeading(0, 0, domainsAtWork('paused'))).toBe('IT domains on this request');
    expect(domainProgressHeading(0, 0, domainsAtWork('open'))).toBe('IT domains working on this');
  });
  it('the heading: "on this request" wherever they cannot work', () => {
    expect(domainProgressHeading(3, 1, domainsAtWork('paused'))).toBe('IT domains on this request: 1 of 3 signed off');
    expect(domainProgressHeading(3, 1, domainsAtWork('open'))).toBe('IT domains working on this: 1 of 3 signed off');
    expect(domainsAtWork('ended')).toBe(false);
  });
  it('the holder is the intake team while the domains are paused', () => {
    expect(holderOf({ domainReviews: reviews, domainWork: 'paused' }, false)).toBe('The intake team');
    expect(holderOf({ domainReviews: reviews, domainWork: 'open' }, false)).toBe('The IT domains');
  });
});

describe('cameBack: a question that was undone', () => {
  const back = { action: 'backToTriage', toStage: 'triage', reason: 'The plan changed.' };
  const ask = { action: 'requestInfo', toStage: 'moreInfo' };
  const undo = { action: 'undo', toStage: 'triage' };
  it('leaves the reason for going back, or for reopening, where it was', () => {
    expect(cameBack('triage', [back, ask, undo])).toEqual({ back: { reason: 'The plan changed.' } });
    expect(cameBack('triage', [back, ask, undo, ask, undo])).toEqual({ back: { reason: 'The plan changed.' } });
    expect(cameBack('triage', [{ ...back, action: 'reopen' }, ask, undo])).toEqual({ reopened: { reason: 'The plan changed.' } });
  });
  it('an answered question, or an undo with nothing before it, says nothing of the kind', () => {
    expect(cameBack('triage', [back, ask, { action: 'respondInfo', toStage: 'triage' }])).toEqual({});
    expect(cameBack('triage', [undo])).toEqual({});
  });
});
