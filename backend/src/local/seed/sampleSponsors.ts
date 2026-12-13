export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample data for the approved-sponsor list (ARCH-approved-sponsors 3.10): seven made-up sponsors with fixed ids so seed code can
// name them, and a labelled sample intake contact. Everything here is invented; addresses use the reserved example.org domain.
// A deployed build ships both empty.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { SponsorActor, SponsorInput } from '@intake/shared/ports/sponsors';
import type { HandlerDeps } from '../../http/types.ts';
import { PERSONAS } from '../personas.ts';

export interface SampleSponsor {
  id: string;
  name: string;
  title: string;
  department: string;
  email: string;
}

export const SAMPLE_SPONSORS = [
  { id: 'sample-sponsor-morgan-ellis', name: 'Morgan Ellis', title: 'Chief Nursing Officer', department: 'Nursing Administration', email: 'morgan.ellis@example.org' },
  { id: 'sample-sponsor-maria-gomez', name: 'Maria Gomez', title: 'Director of Nursing Informatics', department: 'Nursing Informatics', email: 'm.gomez@example.org' },
  { id: 'sample-sponsor-marcus-lee', name: 'Marcus Lee', title: 'Director of Pharmacy', department: 'Pharmacy', email: 'marcus.lee@example.org' },
  { id: 'sample-sponsor-priya-raman', name: 'Priya Raman', title: 'Chief Data Officer', department: 'Data Science', email: 'p.raman@example.org' },
  { id: 'sample-sponsor-daniel-okafor', name: 'Daniel Okafor', title: 'Chair of Surgery', department: 'Surgery', email: 'd.okafor@example.org' },
  { id: 'sample-sponsor-hannah-berg', name: 'Hannah Berg', title: 'Chief Compliance Officer', department: 'Compliance', email: 'h.berg@example.org' },
  { id: 'sample-sponsor-riley-chen', name: 'Riley Chen', title: 'Vice President, Facilities', department: 'Facilities', email: 'riley.chen@example.org' },
] as const satisfies readonly SampleSponsor[];

export type SampleSponsorKey = (typeof SAMPLE_SPONSORS)[number]['id'] extends `sample-sponsor-${infer K}` ? K : never;

/** The sponsor made inactive at the end of the seed, after requests were filed while it was active. */
export const SAMPLE_INACTIVE_KEY: SampleSponsorKey = 'riley-chen';

export const SAMPLE_INTAKE_CONTACT = { name: 'Intake team (sample)', email: 'intake.team@example.org' } as const;

/** The answer a request holds after its sponsor was chosen from the list: the snapshot the server stores. */
export function sampleSponsorAnswer(key: SampleSponsorKey): AnswerValue {
  const s = SAMPLE_SPONSORS.find((x) => x.id === `sample-sponsor-${key}`);
  if (!s) throw new Error(`no sample sponsor "${key}"`);
  return { sponsorId: s.id, displayName: s.name, mail: s.email, title: s.title, department: s.department };
}

const admin = (): SponsorActor => {
  const ada = PERSONAS.find((p) => p.id === 'ada-park');
  if (!ada) throw new Error('seed persona "ada-park" is not defined');
  return { oid: ada.auth.oid, name: ada.auth.name };
};

const inputOf = (s: SampleSponsor, active: boolean): SponsorInput => ({ name: s.name, email: s.email, department: s.department, title: s.title, active, sample: true });

/**
 * Creates the sample sponsors and the sample intake contact, only into an empty list. Returns true when this call created
 * them (so the caller may make the inactive one inactive at the end of the seed).
 */
export async function ensureSampleSponsors(deps: Pick<HandlerDeps, 'sponsors' | 'settings'>, clock: { now(): string }): Promise<boolean> {
  if ((await deps.sponsors.list()).length > 0) return false;
  const actor = admin();
  for (const s of SAMPLE_SPONSORS) await deps.sponsors.create({ ...inputOf(s, true), id: s.id }, actor, clock.now());
  const setting = await deps.settings.getIntakeContact();
  if (setting.contact === null && setting.version === 0) await deps.settings.putIntakeContact({ ...SAMPLE_INTAKE_CONTACT }, 0, actor, clock.now());
  return true;
}

/** Makes the inactive sample sponsor inactive (the end of the seed). */
export async function deactivateSampleSponsor(deps: Pick<HandlerDeps, 'sponsors'>, clock: { now(): string }): Promise<void> {
  const s = SAMPLE_SPONSORS.find((x) => x.id === `sample-sponsor-${SAMPLE_INACTIVE_KEY}`);
  const record = s ? await deps.sponsors.get(s.id) : null;
  if (!s || !record || !record.active) return;
  await deps.sponsors.update(s.id, record.version, inputOf(s, false), admin(), clock.now());
}
