import { describe, expect, it } from 'vitest';
import { attention, attentionTarget, keptCheckSentence, type AttentionSubject } from './index.ts';

type Row = [string, AttentionSubject, string | null, string?];

const sub = (stageOwner: Extract<AttentionSubject, { kind: 'submission' }>['stageOwner'], stageKind: 'draft' | 'active' | 'terminal', more: object = {}): AttentionSubject => ({
  kind: 'submission',
  stageKind,
  stageOwner,
  ownerOid: 'o1',
  ...more,
});

// The ARCH "Attention list" table, one row per item state.
const TABLE: Row[] = [
  ['draft (submitter-owned)', sub('submitter', 'draft'), 'USER#o1', 'Finish your draft'],
  ['moreInfo (submitter-owned)', sub('submitter', 'active'), 'USER#o1', "You've been asked a question"],
  ['BA stage, assigned', sub('ba', 'active', { assigneeOid: 'a9' }), 'USER#a9', 'Waiting for you'],
  ['BA stage, unassigned', sub('ba', 'active'), 'ROLE#ba', 'Unassigned'],
  ['terminal, owner has not seen', sub('ba', 'terminal'), 'USER#o1', 'Decision recorded'],
  ['terminal, owner has seen', sub('ba', 'terminal', { decisionSeen: true }), null],
  ['terminal ignores the assignee', sub('ba', 'terminal', { assigneeOid: 'a9' }), 'USER#o1'],
  ['routedDomains stage: the root targets nobody (the reviews do)', sub('routedDomains', 'active'), null],
  ['domain review awaiting, unassigned', { kind: 'domainReview', domain: 'security', domainLabel: 'Security', status: 'awaiting' }, 'ROLE#domain:security', 'Sign-off needed for Security'],
  ['domain review needsReReview, assigned', { kind: 'domainReview', domain: 'legal', domainLabel: 'Legal', status: 'needsReReview', assigneeOid: 'r7' }, 'USER#r7', 'Sign-off needed for Legal'],
  ['domain review signedOff', { kind: 'domainReview', domain: 'legal', domainLabel: 'Legal', status: 'signedOff', assigneeOid: 'r7' }, null],
  ['misroute flag open, assigned', { kind: 'misrouteFlag', status: 'open', domainLabel: 'Legal', assigneeOid: 'a9' }, 'USER#a9', 'Flagged as misrouted by Legal'],
  ['misroute flag open, unassigned', { kind: 'misrouteFlag', status: 'open', domainLabel: 'Legal' }, 'ROLE#ba'],
  ['misroute flag resolved', { kind: 'misrouteFlag', status: 'resolved', domainLabel: 'Legal' }, null],
  ['follow-up proposals: the root already targets the BA', { kind: 'followUpProposals', count: 3 }, null],
  ['definition draft dirty', { kind: 'definitionDraft', dirty: true, typeLabel: 'Innovation' }, 'ROLE#admin', 'Unpublished changes to Innovation'],
  ['definition draft clean', { kind: 'definitionDraft', dirty: false, typeLabel: 'Innovation' }, null],
];

describe('attention targets (ARCH Attention list)', () => {
  for (const [name, subject, target, label] of TABLE) {
    it(name, () => {
      expect(attentionTarget(subject)).toBe(target);
      const a = attention(subject);
      if (target === null) expect(a).toBeNull();
      else {
        expect(a?.target).toBe(target);
        if (label !== undefined) expect(a?.label).toBe(label);
      }
    });
  }

  it('an assigned domain-review target is the user, never the role', () => {
    const t = attentionTarget({ kind: 'domainReview', domain: 'a', domainLabel: 'A', status: 'awaiting', assigneeOid: 'x' });
    expect(t).toBe('USER#x');
  });

  it('a domain with a colon-free id round-trips into the role key', () => {
    expect(attentionTarget({ kind: 'domainReview', domain: 'projectManagement', domainLabel: 'PM', status: 'awaiting' })).toBe('ROLE#domain:projectManagement');
  });
});

describe('checks the requester kept (ARCH-ai-assistance 2.2)', () => {
  it('waits on the intake coordinator role, with the sentence naming the question and the phrase', () => {
    const a = attention({ kind: 'checkKept', stageKind: 'active', open: 1, first: { questionLabel: '\u201cWill it use AI?\u201d', phrase: 'machine learning' } });
    expect(a).toEqual({ target: 'ROLE#ba', label: 'The requester kept \u201cNo\u201d for \u201cWill it use AI?\u201d although the description mentions \u201cmachine learning\u201d' });
    expect(keptCheckSentence('X', 'y')).toBe('The requester kept \u201cNo\u201d for X although the description mentions \u201cy\u201d');
  });
  it('says how many when more than one is open, and nothing when all are dismissed or the request is closed', () => {
    expect(attention({ kind: 'checkKept', stageKind: 'active', open: 2 })?.label).toBe('The requester kept 2 answers the description may contradict');
    expect(attention({ kind: 'checkKept', stageKind: 'active', open: 0 })).toBeNull();
    expect(attention({ kind: 'checkKept', stageKind: 'terminal', open: 1 })).toBeNull();
    expect(attention({ kind: 'checkKept', stageKind: 'draft', open: 1 })).toBeNull();
  });
});
