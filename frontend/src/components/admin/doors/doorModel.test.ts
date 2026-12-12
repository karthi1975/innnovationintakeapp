import { describe, expect, it } from 'vitest';
import { innovationDefinition } from '../../../test/fakeAdminApi.ts';
import { REQUIREMENTS, withDoors } from '../../../test/doorsAdminFixture.ts';
import { activationBlocker, contactProblems, doorViewChoices, linkProblem, newRequirement, notDecidedText, requestViewChoices, settingNumbers, stageChoices, transitionChoices, undecidedOf } from './doorModel.ts';

const def = withDoors(innovationDefinition());
const [edw, irq, hecvat] = REQUIREMENTS as [(typeof REQUIREMENTS)[0], (typeof REQUIREMENTS)[0], (typeof REQUIREMENTS)[0]];

describe('undecided settings and their question numbers', () => {
  it('names the number where there is one, and says so where there is none', () => {
    expect(notDecidedText(settingNumbers(irq, 'openIn'))).toBe('Not decided (O-22, O-30)');
    expect(notDecidedText(settingNumbers(irq, 'responsible'))).toBe('Not decided (O-19)');
    expect(notDecidedText(settingNumbers(hecvat, 'appliesWhen'))).toBe('Not decided (O-23)');
    expect(notDecidedText(settingNumbers(edw, 'blocks'))).toBe('Not decided (O-29)');
    expect(notDecidedText(settingNumbers(edw, 'openIn'))).toBe('Not decided (O-30)');
    expect(notDecidedText(settingNumbers(edw, 'submitterSees'))).toBe('Not decided (O-31)');
    expect(notDecidedText([])).toBe('Not decided (no question number yet)');
  });
  it('a required document also has the recording decision; a decided requirement has none left', () => {
    expect(undecidedOf(hecvat).map((u) => u.key)).toEqual(['responsible', 'openIn', 'blocks', 'appliesWhen', 'submitterSees', 'allowRecordedElsewhere']);
    const decided = { ...edw, settings: { responsible: ['ba' as const], openIn: ['draft'], blocks: { signOff: false, transitionIds: [] }, appliesWhen: 'always' as const, submitterSees: 'status' as const } };
    expect(undecidedOf(decided)).toEqual([]);
    expect(activationBlocker(decided)).toBeNull();
    expect(activationBlocker(edw)).toMatch(/^It cannot be switched on yet\. Still to decide: Who does the work \(O-19\)/);
  });
});

describe('contact and link checks', () => {
  it('checks name, email and role', () => {
    expect(contactProblems({ name: 'Example Desk', email: 'door-contact@example.org', role: '' })).toEqual({});
    expect(Object.keys(contactProblems({ name: '', email: 'x', role: 'r'.repeat(61) }))).toEqual(['name', 'email', 'role']);
  });
  it('accepts https, and /templates/ only where allowed', () => {
    expect(linkProblem('https://example.org')).toBeNull();
    expect(linkProblem('http://example.org')).not.toBeNull();
    expect(linkProblem('/templates/a.docx')).not.toBeNull();
    expect(linkProblem('/templates/a.docx', true)).toBeNull();
  });
});

describe('pickers offer only valid choices', () => {
  it('stages: no closing stage for questions; a reviewer needs reviews open', () => {
    expect(stageChoices(def, edw).filter((s) => s.reason).map((s) => s.id)).toEqual(['done']);
    expect(stageChoices(def, irq).filter((s) => s.reason)).toEqual([]);
    const reviewer = { ...irq, settings: { ...irq.settings, responsible: ['reviewer' as const] } };
    expect(stageChoices(def, reviewer).filter((s) => s.reason).map((s) => s.id)).toEqual(['draft']);
  });
  it('steps: none until "when it is open" is decided, then only from that stage on', () => {
    expect(transitionChoices(def, null)).toEqual([]);
    expect(transitionChoices(def, ['review']).map((t) => t.id)).toEqual(['approve', 'return']);
    expect(transitionChoices(def, ['draft']).map((t) => t.id)).toEqual(['submit', 'approve', 'return']);
  });
  it('pages: door pages only, and one requirement per page', () => {
    expect(doorViewChoices(def, undefined, undefined).map((v) => v.id)).toEqual([]);
    expect(doorViewChoices(def, 'd1.edw', 'dv1').map((v) => v.id)).toEqual(['dv1']);
    expect(requestViewChoices(def).map((v) => v.id)).toEqual(['v1', 'v2']);
  });
});

describe('a new requirement', () => {
  it('starts off with every setting undecided', () => {
    const r = newRequirement(def, { kind: 'externalForm', domain: 'd1', label: 'Example form', purpose: 'Why.' })!;
    expect(r.status).toBe('inactive');
    expect(Object.values(r.settings)).toEqual([null, null, null, null, null]);
    expect(r.id).toBe('d1.example-form');
    expect(newRequirement(def, { kind: 'questions', domain: 'd1', label: 'x', purpose: 'y' })).toBeNull();
  });
});
