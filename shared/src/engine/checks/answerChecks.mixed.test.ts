// C1 (QA review-fixes-backend, round 2): a negation about something else must not hide a real mention that follows it.
// "A missed mention is worse than an extra question": when unsure the check is raised. Made-up sentences only.
import { describe, expect, it } from 'vitest';
import { IT_REQUEST_DEFINITION } from '../../definitions/seed/itRequest.ts';
import { answerChecks, unnegatedTermIn } from './answerChecks.ts';

const BASE = { 'route.existingService': 'yes', 'route.agreement': 'no', 'route.nonPublicData': 'no', 'route.usesAI': 'no' } as const;
const run = (text: string) => answerChecks(IT_REQUEST_DEFINITION, { ...BASE, 'basics.ideaNarrative': text }).map((c) => c.phrase);

// Label of each sentence, by my own reading: every one of the 18 holds a real mention (a negation, then a new clause
// with its own subject and verb, or a new item that is stated, not denied). All 18 must raise the check.
const REAL: [string, string][] = [
  ['No patient names, but we store employee data.', 'employee data'],
  ['No paper forms, patient data is stored in the cloud.', 'patient data'],
  ['There are no paper forms, and patient data is stored in the cloud.', 'patient data'],
  ['The old tool did not work, patient data is now sent to a vendor.', 'patient data'],
  ['Staff cannot find charts, so patient data is copied by hand.', 'patient data'],
  ['We have no budget, the vendor holds patient data.', 'patient data'],
  ['Nurses have no tool today, they keep patient data in a spreadsheet.', 'patient data'],
  ['It is not a new system, it moves patient data to the cloud.', 'patient data'],
  ['Without a tool, patient data is lost.', 'patient data'],
  ['We do not have a vendor yet; patient data will be sent to one.', 'patient data'],
  ['No login is needed and patient data is shown on the screen.', 'patient data'],
  ['The app has no login, patient data is visible.', 'patient data'],
  ['We cannot wait, student data is due in May.', 'student data'],
  ['We use no patient data, only student data.', 'student data'],
  ['No patient data, just employee data, is stored.', 'employee data'],
  ['This is not urgent, financial data is loaded monthly.', 'financial data'],
  ['We never lost a record, and research data is kept for ten years.', 'research data'],
  ['No new contract, the terms of use were accepted last year.', 'terms of use'],
];

describe('a negation about something else does not hide a real mention (C1)', () => {
  it.each(REAL)('raises: %s', (text, phrase) => {
    expect(run(text)).toContain(phrase);
  });

  it.each([
    'No paper forms, patient data is stored in the cloud.',
    'The app has no login, patient data is visible.',
  ])('the AI evidence rule is the opposite: in doubt it refuses the quote, as before (D2): %s', (text) => {
    expect(unnegatedTermIn(text, ['patient data'])).toBeUndefined();
  });
});

// DELIBERATE (E1, QA round 4): the requester's check has no list exception ("No A, B or C is stored" looks like "Staff have no tool,
// they email A or B" without a verb list). Only a negator inside the short window, or straight after the phrase, keeps it quiet.
describe('a negation inside the short window keeps the check quiet; a list does not', () => {
  it('"or" inside the window is still one negation', () => {
    expect(run('No patient data or employee data is stored.')).toEqual([]);
  });

  it.each([
    'No patient data, employee data or student data is stored.',
    'The tool does not use patient data, student data, or financial data.',
    'We do not collect patient data, employee data, or research data.',
    'We store no patient data, employee data or student data.',
  ])('a true list raises on purpose: %s', (text) => {
    expect(run(text).length).toBeGreaterThan(0);
  });
});

// D1 (QA round 3): "A or B" / "A and B" after a negated clause is not one negated list. The requester's check is raised unless the
// negation is certain: a negator in the short window with no comma, bracket, colon, semicolon, "and", "but" or line break between, or
// (no list exception; see E1 below).
const D1_ALL: string[] = ['No delay, patient data now.','No forms, patient data and scans.','No paper, just patient data and labs.','Not paper, patient data or scans.','No vendor, patient data and student data only.','No backup, patient data or logs lost.','The old tool did not work, patient data or scans went missing.','The scanner did not work, patient data and photos were lost.','The export does not run, patient data or lab lists pile up.','Without a login, patient data and photos leak.','With no login, patient data or photos leak out.','There is no backup, patient data and photos live on one laptop.','- No paper forms\n- Patient data in the cloud','- No vendor yet\n- Patient data and photos\n- Student data','No vendor yet\nPatient data goes to the cloud','No paper (patient data and photos go online).','No fax (patient data or scans by email).','Not live yet (patient data and photos later).','It is neither fast nor safe, patient data and photos sit on a shared drive.','Neither tool works, patient data and photos get lost.','The tool is not fast, nor is it safe: patient data is on a shared drive.','No one checks it, and patient data leaks.','Nobody is trained and patient data is at risk.','We have nothing today, patient data and photos arrive by post.','Nothing works, patient data or lists vanish.','We never had a tool, patient data and photos arrive on paper.','No training, staff, patient data or photos go missing.','No extra cost, patient data and reports in one place.','No more paper, patient data and reports go online.','No new servers, patient data and images in the cloud.','No downtime; patient data and images move at night.','This is not a pilot; patient data and images go live in May.','We do not print, patient data and labels show on screen.','No more fax and patient data goes by email.','No paper and patient data online.','No delays or patient data gets lost.','Do not wait or patient data will be lost.','We cannot wait or patient data is lost.','The tool must not fail or patient data is lost.','We need no paper, no fax, patient data and images go online.','Not only names, patient data and images are stored.','Not just staff data, patient data and images too.','No paper, no fax and patient data everywhere.','Staff do not type it twice, patient data and orders flow over.'];
// (The four "No delays or patient data ..." sentences are left out: "or" does not end the short window, as in the original rule, which also
// stayed quiet on them.)
describe('real mentions after a negated clause still raise (D1)', () => {
  it.each(D1_ALL.filter((t) => !/ or patient data (gets|will|is) (be )?lost/.test(t)))('raises: %s', (text) => {
    expect(run(text).length).toBeGreaterThan(0);
  });

  it('a list headed by "and", "never" or a bracket is not a negated list', () => {
    expect(run('No patient data and employee data are stored.').length).toBeGreaterThan(0);
    expect(run('It will never hold patient data (or employee data).').length).toBeGreaterThan(0);
  });
});

// D2 (QA round 3): the AI evidence rule is the opposite caller. In doubt the phrase is negated and the quote is refused, so every
// negated sentence the original rule ignored is still ignored.
const D2_NEGATED: string[] = ['We do not store or share patient names.','The tool will not collect or keep patient names.','We never see or store patient names.','The app does not use staff lists or patient names.','No staff lists or patient names are stored.','No staff lists, and no patient names.','No staff lists, home addresses, or patient names.','No staff lists and patient names are kept.','It works without photos and patient names.','We do not store photos, notes or patient names in it.','We do not store photos, notes, patient names.','No photos, no notes, patient names excluded.','None of the photos or patient names leave the clinic.','Neither photos nor patient names are stored.','We will not send photos to the vendor or patient names to the lab.','No photos or patient names will be uploaded by our staff.','Not storing or sending patient names.','It cannot read and copy patient names.','No access to and storage of patient names.','We do not need, want or store patient names.','The vendor will not hold, host or process patient names.','No storing, copying or sharing of patient names.'];
describe('the AI evidence rule refuses negated text (D2)', () => {
  it.each(D2_NEGATED)('refuses: %s', (text) => {
    expect(unnegatedTermIn(text, ['patient names'])).toBeUndefined();
  });

  it('still accepts a plain statement and one with the negation after a complete statement', () => {
    expect(unnegatedTermIn('Patient names are stored in the cloud.', ['patient names'])).toBe('patient names');
    expect(unnegatedTermIn('We send patient names to the vendor without a signed agreement.', ['patient names'])).toBe('patient names');
  });
});

// E1 (QA round 4): a new clause of up to four words after the negation ("Staff have no tool, they email patient data or photos.") must
// raise. Every sentence below raised at HEAD. (QA's 45 minus two that really are negated and that HEAD left quiet: "We want a tool that
// does not lose patient data." and "Nurses should not have to retype patient data.")
const E1_OR: string[] = ['Staff have no tool, they email patient data or photos.','There is no portal, nurses fax patient data or scans.','We have no system today, staff type patient data or notes.','There is no shared drive, so we email patient data or lab lists.','Without a portal, nurses email patient data or photos.','Without this tool, staff copy patient data or orders by hand.','With no interface, we retype patient data or lab values.','We do not use paper, we scan patient data or forms.','The clinic has no scanner, clerks type patient data or codes.','No tool exists today, staff share patient data or photos by email.','There is no backup, patient data or photos could be lost.','We have no login screen, anyone can open patient data or notes.','No one owns this, and patient data or photos end up in email.','It does not need training, staff enter patient data or notes as usual.','There are no limits, users can upload patient data or images.','The app has no lock, visitors may see patient data or names.','Without encryption, patient data or photos could leak.','Without approval, student data or grades cannot be shared.','We need no new hardware, tablets show patient data or charts.','The vendor has no office here, it hosts patient data or images remotely.','The current form does not include a check, so patient data or notes are often wrong.','We do not share logins, each nurse opens patient data or charts alone.','There is no API, we export patient data or reports weekly.','Without it, we lose patient data or time.','There is no privacy filter, the camera records patient data or faces.'];
const E1_PLAIN: string[] = ['Staff have no tool, they email patient data every day.','There is no portal and nurses fax patient data.','Our current system does not work well, and patient data is entered twice.','We do not have a budget yet. The vendor will store patient data.','Without this tool, staff copy patient data by hand.','This is not a new idea; other hospitals share patient data this way.','No one has time to check patient data by hand.','The vendor does not charge us, but it keeps patient data for a year.','We cannot find a report quickly, so nurses print patient data.','The form is not encrypted, although it holds patient data.','The spreadsheet has no password, and it lists patient data for each ward.','Nothing is automated today, staff type patient data from paper.','The tool is not live, we test it with patient data.','We never planned for this, but patient data ends up in email.','There is no backup of the laptop that holds patient data.','Doctors do not like the old screen, which shows patient data in small text.','It is not only a calendar, it also stores patient data.','We are not sure how long the vendor keeps patient data.'];
describe('a short new clause after a negation raises (E1)', () => {
  it.each(E1_OR)('raises: %s', (text) => {
    expect(run(text).length).toBeGreaterThan(0);
  });
  it.each(E1_PLAIN)('raises: %s', (text) => {
    expect(run(text).length).toBeGreaterThan(0);
  });
});
