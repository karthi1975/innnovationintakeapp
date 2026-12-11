import { describe, expect, it } from 'vitest';
import { ITEM_SCHEMAS } from './itemSchemas.ts';

const settings = { responsible: null, openIn: null, blocks: null, appliesWhen: null, submitterSees: null };
const base = { id: 'door.one', domain: 'data', label: 'Label', purpose: 'Why it is needed', status: 'inactive', settings, contact: null, source: 'Source.pdf' };
const kinds: Record<string, Record<string, unknown>> = {
  questions: { ...base, kind: 'questions', viewId: 'v.door' },
  producedDocument: { ...base, kind: 'producedDocument', template: { titlePattern: 'Case for {title}', sections: [{ id: 's1', heading: 'Heading', sources: [{ system: 'title' }] }] } },
  requiredDocument: { ...base, kind: 'requiredDocument', documentKindId: 'hecvat', minFiles: 1, allowRecordedElsewhere: null },
  externalForm: {
    ...base,
    kind: 'externalForm',
    system: 'Portal',
    formOwner: 'Security office',
    ownerContact: null,
    helpContact: null,
    formUrl: null,
    referenceLabel: 'Request number',
    statusOptions: [{ id: 'done', label: 'Done' }],
    completeStatusIds: ['done'],
    carryOver: [],
  },
};

describe('door requirement schema', () => {
  const schema = ITEM_SCHEMAS.doorRequirement;
  for (const [kind, item] of Object.entries(kinds)) {
    it(`accepts an inactive ${kind} with every setting undecided`, () => {
      expect(schema.safeParse(item).success).toBe(true);
    });
  }
  it('refuses an unknown kind', () => {
    expect(schema.safeParse({ ...kinds['questions'], kind: 'mystery' }).success).toBe(false);
  });
  it('refuses an extra unknown property', () => {
    expect(schema.safeParse({ ...kinds['questions'], extra: 1 }).success).toBe(false);
    expect(schema.safeParse({ ...kinds['questions'], settings: { ...settings, extra: 1 } }).success).toBe(false);
  });
  it('needs a contact with a name and a valid email', () => {
    const withContact = (contact: unknown) => schema.safeParse({ ...kinds['questions'], contact }).success;
    expect(withContact({ name: 'Door team', email: 'door-contact@example.org' })).toBe(true);
    expect(withContact({ name: '', email: 'door-contact@example.org' })).toBe(false);
    expect(withContact({ name: 'Door team', email: 'not-an-email' })).toBe(false);
    expect(withContact({ email: 'door-contact@example.org' })).toBe(false);
  });
});

describe('document kind and door profile schemas', () => {
  it('accept the real shapes and refuse extras', () => {
    const kind = { id: 'hecvat', label: 'HECVAT', description: 'd', acceptedExtensions: ['pdf'], templateUrl: null, extractor: 'none', contact: null };
    expect(ITEM_SCHEMAS.documentKind.safeParse(kind).success).toBe(true);
    expect(ITEM_SCHEMAS.documentKind.safeParse({ ...kind, extra: 1 }).success).toBe(false);
    const profile = { domain: 'data', guidance: 'g', contacts: [{ name: 'Team', email: 'door-contact@example.org' }] };
    expect(ITEM_SCHEMAS.doorProfile.safeParse(profile).success).toBe(true);
    expect(ITEM_SCHEMAS.doorProfile.safeParse({ ...profile, extra: 1 }).success).toBe(false);
  });
});
