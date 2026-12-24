import { describe, expect, it } from 'vitest';
import { heldLine, type HeldContext } from './heldWords.ts';

const row = (domain: string, label: string, routed: boolean | null, extra: object = {}) => ({ domain, label, routed, mode: 'computed' as const, ...extra });
const ctx = (extra: Partial<HeldContext> = {}): HeldContext => ({
  rows: [row('legal', 'Legal', false), row('security', 'Security', true), row('innovation', 'Innovation', true, { mode: 'manual' }), row('data', 'Data', true, { override: { routed: false } })],
  canAdd: true,
  canChange: true,
  checkDomains: [{ id: 'legal', label: 'Legal' }],
  flags: [{ id: 'f1', domain: 'security', domainLabel: 'Security' }],
  footSteps: { requestInfo: 'Request more information', disqualify: 'Disqualify' },
  undo: true,
  requester: 'Ana Shah',
  ...extra,
});

describe('heldLine: what words left behind are about, and whether their step can open again', () => {
  it('names the kind truthfully', () => {
    expect(heldLine('add:legal', ctx()).sentence).toBe('Your reason for adding Legal is not sent.');
    expect(heldLine('settle:legal', ctx()).sentence).toBe('Your reason for adding Legal is not sent.');
    expect(heldLine('decide:security:out', ctx()).sentence).toBe('Your reason for removing Security is not sent.');
    expect(heldLine('decide:legal:in', ctx()).sentence).toBe('Your reason for adding Legal is not sent.');
    expect(heldLine('decide:innovation:out', ctx()).sentence).toBe('Your reason for not routing to Innovation is not sent.');
    expect(heldLine('clear:data', ctx()).sentence).toBe('Your reason for taking back the change to Data is not sent.');
    expect(heldLine('flag:f1:remove', ctx()).sentence).toBe('Your reason for removing Security is not sent.');
    expect(heldLine('flag:f1:keep', ctx()).sentence).toBe('Your reason for keeping Security is not sent.');
    expect(heldLine('foot:step:requestInfo', ctx()).sentence).toBe('Your message to Ana Shah is not sent.');
    expect(heldLine('foot:step:disqualify', ctx()).sentence).toBe('Your reason for \u201CDisqualify\u201D is not sent.');
    expect(heldLine('foot:undo', ctx()).sentence).toBe('Your reason for undoing the last step is not sent.');
  });

  it('gives the step to open, or null where it cannot be chosen any more', () => {
    expect(heldLine('add:legal', ctx()).step).toEqual({ kind: 'routing', step: { kind: 'add', domains: ['legal'] } });
    expect(heldLine('add:security', ctx()).step).toBeNull(); // routed now
    expect(heldLine('add:legal', ctx({ canAdd: false })).step).toBeNull();
    expect(heldLine('settle:legal', ctx()).step).toEqual({ kind: 'routing', step: { kind: 'settle', domains: ['legal'] } });
    expect(heldLine('settle:data', ctx()).step).toBeNull();
    expect(heldLine('decide:security:out', ctx()).step).toEqual({ kind: 'routing', step: { kind: 'decide', domain: 'security', routed: false } });
    expect(heldLine('decide:legal:out', ctx()).step).toBeNull(); // already not routed
    expect(heldLine('decide:security:out', ctx({ canChange: false })).step).toBeNull();
    expect(heldLine('clear:data', ctx()).step).toEqual({ kind: 'routing', step: { kind: 'clear', domain: 'data' } });
    expect(heldLine('clear:security', ctx()).step).toBeNull(); // nothing by hand to take back
    expect(heldLine('flag:f1:keep', ctx()).step).toEqual({ kind: 'routing', step: { kind: 'flag', flagId: 'f1', resolution: 'keep' } });
    expect(heldLine('flag:f9:keep', ctx()).step).toBeNull();
    expect(heldLine('foot:step:requestInfo', ctx()).step).toEqual({ kind: 'foot', key: 'step:requestInfo' });
    expect(heldLine('foot:step:reopen', ctx()).step).toBeNull();
    expect(heldLine('foot:undo', ctx()).step).toEqual({ kind: 'foot', key: 'undo' });
    expect(heldLine('foot:undo', ctx({ undo: false })).step).toBeNull();
  });
});
