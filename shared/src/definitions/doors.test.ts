import { describe, expect, expectTypeOf, it } from 'vitest';
import type {
  Contact,
  DoorRequirement,
  DocumentKind,
  DoorProfile,
  RequirementSettings,
  ResponsibleRole,
  Setting,
} from './doors.ts';
import type { AiTaskConfig, Definition, Question, View } from './types.ts';
import {
  DOCUMENT_EXTRACTORS,
  DOOR_REQUIREMENT_KINDS,
  RESPONSIBLE_ROLES,
  TABLE_COLUMN_TYPES,
  TEMPLATE_SYSTEM_SOURCES,
} from './registries.ts';
import { INNOVATION_DEFINITION } from './seed/innovation.ts';

describe('door model types', () => {
  it('every setting accepts null (not decided)', () => {
    const undecided: RequirementSettings = {
      responsible: null,
      openIn: null,
      blocks: null,
      appliesWhen: null,
      submitterSees: null,
    };
    expect(Object.values(undecided).every((v) => v === null)).toBe(true);
    expectTypeOf<null>().toMatchTypeOf<Setting<string>>();
    expectTypeOf<null>().toMatchTypeOf<RequirementSettings['responsible']>();
    expectTypeOf<null>().toMatchTypeOf<RequirementSettings['openIn']>();
    expectTypeOf<null>().toMatchTypeOf<RequirementSettings['blocks']>();
    expectTypeOf<null>().toMatchTypeOf<RequirementSettings['appliesWhen']>();
    expectTypeOf<null>().toMatchTypeOf<RequirementSettings['submitterSees']>();
    expectTypeOf<null>().toMatchTypeOf<DoorRequirement['contact']>();
    expectTypeOf<null>().toMatchTypeOf<DocumentKind['contact']>();
    expectTypeOf<null>().toMatchTypeOf<
      Extract<DoorRequirement, { kind: 'requiredDocument' }>['allowRecordedElsewhere']
    >();
    const ext: Extract<DoorRequirement, { kind: 'externalForm' }> | undefined = undefined;
    expectTypeOf(ext).toMatchTypeOf<{ ownerContact: Contact | null; helpContact: Contact | null; formUrl: string | null } | undefined>();
  });

  it('Contact has name, email and optional role', () => {
    const c: Contact = { name: 'Example Intake Desk', email: 'door-contact@example.org' };
    const withRole: Contact = { ...c, role: 'Help' };
    expect(withRole.role).toBe('Help');
    expectTypeOf<Contact['name']>().toEqualTypeOf<string>();
    expectTypeOf<Contact['email']>().toEqualTypeOf<string>();
    expectTypeOf<Contact['role']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<DoorProfile['contacts']>().toEqualTypeOf<Contact[]>();
  });

  it('new definition props are optional', () => {
    expectTypeOf<Definition['doorRequirements']>().toEqualTypeOf<DoorRequirement[] | undefined>();
    expectTypeOf<Definition['documentKinds']>().toEqualTypeOf<DocumentKind[] | undefined>();
    expectTypeOf<Definition['doorProfiles']>().toEqualTypeOf<DoorProfile[] | undefined>();
    expectTypeOf<Question['scope']>().toEqualTypeOf<'request' | 'door' | undefined>();
    expectTypeOf<Question['aiExcluded']>().toEqualTypeOf<true | undefined>();
    expectTypeOf<View['contextQuestionIds']>().toEqualTypeOf<string[] | undefined>();
    expectTypeOf<AiTaskConfig['domains']>().toEqualTypeOf<string[] | undefined>();
    expectTypeOf<AiTaskConfig['documentKindIds']>().toEqualTypeOf<string[] | undefined>();
  });

  it('the seeded Innovation definition is unchanged by the additions', () => {
    const def: Definition = INNOVATION_DEFINITION;
    expect(def.doorRequirements).toBeUndefined();
    expect(def.documentKinds).toBeUndefined();
    expect(def.doorProfiles).toBeUndefined();
  });
});

describe('door registries', () => {
  it('match their unions', () => {
    expect([...DOOR_REQUIREMENT_KINDS]).toEqual(['questions', 'producedDocument', 'requiredDocument', 'externalForm']);
    expect([...RESPONSIBLE_ROLES]).toEqual(['submitter', 'ba', 'reviewer']);
    expect([...DOCUMENT_EXTRACTORS]).toEqual(['none', 'generic', 'hecvat4']);
    expect([...TEMPLATE_SYSTEM_SOURCES]).toEqual(['reference', 'title', 'typeLabel', 'submittedAt', 'attachments', 'routedDomains']);
    expect([...TABLE_COLUMN_TYPES]).toEqual(['shortText', 'longText', 'number']);
    expectTypeOf<(typeof DOOR_REQUIREMENT_KINDS)[number]>().toEqualTypeOf<DoorRequirement['kind']>();
    expectTypeOf<(typeof RESPONSIBLE_ROLES)[number]>().toEqualTypeOf<ResponsibleRole>();
    expectTypeOf<(typeof DOCUMENT_EXTRACTORS)[number]>().toEqualTypeOf<DocumentKind['extractor']>();
  });
});
