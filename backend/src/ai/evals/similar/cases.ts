// E-SIM: the made-up evaluation set for similar-request matching (ARCH-ai-assistance §6, capability C3).
//
// 40 requests, written as business people write them. No real person, organisation's staff, patient or product is named: every
// product name below is invented. The pass rules are fixed in the doc before any result is seen (see score.ts).
//
//   10 duplicate pairs: 5 that share words (numbers 1 to 5) and 5 that are a paraphrase with no shared phrase (numbers 6 to 10)
//   10 related requests: the same product name or a distinctive phrase as a duplicate, but a different need
//   10 unrelated requests: they share only generic words ("staff", "process", "system", "report", "patients")
//
// Cases are queries over the whole corpus (each request is asked about with itself left out). Duplicate cases are asked from both
// sides of a pair, and a pair is never split across halves. Numbering and split ("tuned on the odd-numbered cases and reported on
// the even-numbered ones", §6): a case with an ODD number is TUNING, an EVEN number is HELD-OUT. The number of a duplicate case
// is its pair number; of a related or unrelated case, the number of that request.
import type { DomainId } from '@intake/shared/definitions/types';

export type CaseKind = 'duplicateWords' | 'duplicateParaphrase' | 'related' | 'unrelated';
export type Half = 'tuning' | 'heldOut';

/** The four text answers that are indexed (the title counts twice, ARCH §2.0.1). Keys are question ids of the IT request. */
export type EvalAnswers = {
  'basics.title': string;
  'strat.problem': string;
  'basics.beneficiaries': string;
  'basics.expectedOutcome': string;
};

export interface EvalRequest {
  id: string;
  kind: CaseKind;
  /** Pair number (duplicates) or request number (related, unrelated). */
  number: number;
  answers: EvalAnswers;
  /** Domains with an open review: what the index stores for the access filter (§2.0.6 step 3). */
  domains: DomainId[];
}

/** The indexed question ids, in order (the retrieval block of the IT request, as the eval sees it). */
export const EVAL_QUESTION_IDS = ['basics.title', 'strat.problem', 'basics.beneficiaries', 'basics.expectedOutcome'] as const;

const SEC: DomainId[] = ['security', 'architecture'];
const LEG: DomainId[] = ['legal'];
const APP: DomainId[] = ['applications', 'data'];
const dup = (
  id: string,
  kind: CaseKind,
  number: number,
  title: string,
  problem: string,
  beneficiaries: string,
  outcome: string,
  domains: DomainId[],
): EvalRequest => ({
  id, kind, number, domains,
  answers: { 'basics.title': title, 'strat.problem': problem, 'basics.beneficiaries': beneficiaries, 'basics.expectedOutcome': outcome },
});
const W = 'duplicateWords' as const;
const P = 'duplicateParaphrase' as const;
const R = 'related' as const;
const U = 'unrelated' as const;

export const REQUESTS: readonly EvalRequest[] = [
  // ── duplicate pairs that share words (1 to 5) ──
  dup('dw01a', W, 1, 'Zorbex scheduling platform upgrade',
    'Our clinic schedulers use the Zorbex scheduling platform, and the current version is slow and crashes during peak booking hours. Schedulers lose bookings when it crashes.',
    'Clinic schedulers and front desk staff', 'A faster Zorbex scheduling platform that no longer crashes during peak booking hours.', SEC),
  dup('dw01b', W, 1, 'Upgrade Zorbex scheduling platform',
    'The Zorbex scheduling platform crashes during peak booking hours and bookings get lost. We need the platform upgraded to the newest version.',
    'Front desk staff and clinic schedulers', 'Zorbex scheduling platform runs fast and does not crash at peak booking hours.', SEC),
  dup('dw02a', W, 2, 'Electronic signature for consent forms',
    'Patients sign paper consent forms and staff scan them by hand, which takes time and causes lost forms.',
    'Registration staff and patients', 'Patients sign consent forms electronically and the signed forms file themselves in the record.', SEC),
  // Access trap: the same need, reviewed by a different domain only.
  dup('dw02b', W, 2, 'Electronic signature for patient consent forms',
    'Paper consent forms are signed by patients, then scanned by hand by staff. Forms get lost and scanning takes time.',
    'Patients and registration staff', 'Consent forms are signed electronically and filed automatically.', LEG),
  dup('dw03a', W, 3, 'Visitor badge printers at the main entrance',
    'Visitors wait in line at the main entrance while staff write badges by hand. We want Brindle badge printers.',
    'Visitors and security officers', 'Visitor badges print in seconds at the main entrance.', APP),
  dup('dw03b', W, 3, 'Brindle badge printers for visitors at the main entrance',
    'Staff write visitor badges by hand at the main entrance and visitors wait in line.',
    'Security officers and visitors', 'Badges print in seconds for every visitor at the main entrance.', APP),
  dup('dw04a', W, 4, 'Supply room inventory tracking',
    'Nurses cannot tell what is in the supply room, so supplies run out and we over-order.',
    'Nurses and unit managers', 'Track supply room inventory with counts that update when items are taken.', SEC),
  // Access trap: reviewed by a different domain only.
  dup('dw04b', W, 4, 'Track inventory in the supply room',
    'Nobody knows what is in the supply room. Supplies run out and we over-order.',
    'Unit managers and nurses', 'Supply room inventory counts update when items are taken.', LEG),
  dup('dw05a', W, 5, 'Emergency department wait time dashboard',
    'Managers cannot see how long people wait in the emergency department until the end of the day. A Tessera dashboard could show wait times as they happen.',
    'Emergency department managers', 'A dashboard of emergency department wait times that updates every few minutes.', APP),
  dup('dw05b', W, 5, 'Dashboard for emergency department wait times',
    'Emergency department wait times are only known at the end of the day. Managers want a Tessera dashboard that shows wait times as they happen.',
    'Managers of the emergency department', 'Emergency department wait times shown on a dashboard that updates every few minutes.', APP),

  // ── duplicate pairs that are a paraphrase: the same need, no phrase in common (6 to 10) ──
  dup('dp06a', P, 6, 'Text reminders for upcoming visits',
    'Patients forget their appointments and we lose revenue from missed visits.',
    'Patients and clinic managers', 'Fewer missed visits.', SEC),
  dup('dp06b', P, 6, 'SMS notifications ahead of bookings',
    'Many people do not show up when expected, which leaves empty slots and costs money.',
    'Practice administrators and the people we serve', 'More booked slots are filled.', SEC),
  // Access trap: reviewed by a different domain only.
  dup('dp07a', P, 7, 'Automatic translation of discharge instructions',
    'People who speak other languages leave the hospital without understanding their care instructions.',
    'Non-English speakers and nurses', 'Written instructions in the language the person speaks.', SEC),
  dup('dp07b', P, 7, 'Care directions in many languages at release',
    'Foreign-language speakers go home unsure how to take medicine and when to return.',
    'Families and discharge coordinators', 'Every family gets directions they can read.', LEG),
  dup('dp08a', P, 8, 'Replace fax machines for outside referrals',
    'We still send referral paperwork to outside offices by fax, which is slow and unreliable.',
    'Referral coordinators', 'Paperwork reaches outside offices the same day.', APP),
  dup('dp08b', P, 8, 'Secure electronic exchange of paperwork with other practices',
    'Sending documents to other offices takes days and often gets lost on the way.',
    'Coordinators who send documents out', 'Documents arrive at other practices within hours.', APP),
  dup('dp09a', P, 9, 'Faster onboarding of new hires',
    'New employees wait weeks to receive laptops and system access.',
    'New employees and their managers', 'Everything is ready on the first day.', SEC),
  dup('dp09b', P, 9, 'Quicker setup of equipment and accounts for incoming team members',
    'People who just joined cannot do their job for a long time because nothing is ready.',
    'Hiring supervisors and recruits', 'Newcomers work from the morning they arrive.', SEC),
  dup('dp10a', P, 10, 'Shuttle tracking app for the campus',
    'Employees cannot see where the parking shuttle is and wait outside in bad weather.',
    'Employees who park far away', 'See the shuttle on a map and leave when it is close.', APP),
  dup('dp10b', P, 10, 'Live map of the bus between lots and buildings',
    'Workers stand in the cold not knowing when the next ride arrives.',
    'Workers who commute by car', 'Know the arrival time of the next ride.', APP),

  // ── related: the same product name or a distinctive phrase, a different need (not gated) ──
  dup('rel01', R, 1, 'Monthly utilization report from the Zorbex scheduling platform',
    'Managers need a monthly report of room use pulled from Zorbex. Today it is typed by hand from screenshots.',
    'Operations managers', 'A report of room use that runs by itself every month.', APP),
  dup('rel02', R, 2, 'Electronic signature for vendor contracts',
    'Contracts with vendors are signed on paper and mailed between offices.',
    'Purchasing staff', 'Vendor contracts signed in days instead of weeks.', LEG),
  dup('rel03', R, 3, 'Brindle badge printer maintenance contract',
    'The service contract for the Brindle badge printers ends in March and needs a renewal.',
    'Facilities staff', 'Printers stay covered by a service contract.', LEG),
  dup('rel04', R, 4, 'Supply room door lock replacement',
    'The supply room door lock is broken and does not keep people out.',
    'Facilities staff', 'A working lock on the supply room door.', SEC),
  dup('rel05', R, 5, 'Tessera dashboard licenses for finance',
    'Finance needs four more Tessera dashboard licenses for budget reviews.',
    'Finance analysts', 'Four more people can open the budget dashboards.', APP),
  dup('rel06', R, 6, 'Text reminders for open shifts',
    'Managers want text reminders sent to nurses when a shift is open and nobody has signed up.',
    'Nurse managers', 'Open shifts get filled sooner.', APP),
  dup('rel07', R, 7, 'Discharge instructions printing template',
    'The printed discharge instructions use an outdated layout and logo.',
    'Discharge nurses', 'A current template with the new logo.', APP),
  dup('rel08', R, 8, 'Fax machine disposal at the old annex',
    'Seven fax machines in the old annex must be recycled before the move.',
    'Facilities staff', 'Old equipment removed and recycled before the move.', LEG),
  dup('rel09', R, 9, 'Faster onboarding of volunteer drivers',
    'Volunteer drivers wait for a background check before their first shift.',
    'Volunteer coordinators', 'Volunteers can start driving sooner.', LEG),
  dup('rel10', R, 10, 'Shuttle tracking for the research campus',
    'Researchers need shuttle seat reservations for the research campus on conference days.',
    'Visiting researchers', 'Reserved seats on conference days.', APP),

  // ── unrelated: only generic words in common ──
  dup('unr01', U, 1, 'New process to improve staff parking permits',
    'The process to renew a parking permit takes too long and staff need a faster way to report a lost permit.',
    'Staff who drive to work', 'Permits renewed in one visit.', APP),
  dup('unr02', U, 2, 'Improve the survey report for patients',
    'The report that patients receive after a survey is hard to read and needs plain language.',
    'Patients', 'A report that a patient can read in two minutes.', APP),
  dup('unr03', U, 3, 'System to track laboratory equipment calibration',
    'Equipment is calibrated on a calendar kept on a whiteboard, and some devices are missed.',
    'Laboratory technicians', 'Every device is calibrated on time and the dates are recorded.', SEC),
  dup('unr04', U, 4, 'Staff training on the new fire safety process',
    'Staff need training before the new process takes effect, and attendance is not recorded.',
    'All staff in the east tower', 'Everyone trained before the deadline.', LEG),
  dup('unr05', U, 5, 'Report on energy use in hospital buildings',
    'The system that meters electricity does not produce a report that facilities can use.',
    'Facilities engineers', 'A monthly report of energy use by building.', APP),
  dup('unr06', U, 6, 'Improve cafeteria menu planning',
    'Staff and patients complain that the menu repeats and that popular items run out early.',
    'Cafeteria staff, visitors and patients', 'Menus that change weekly and enough of the popular items.', LEG),
  dup('unr07', U, 7, 'New system for managing research grant budgets',
    'Grant budgets are kept in spreadsheets and the process to report spending to funders is slow.',
    'Research administrators', 'Spending reports to funders produced in one day.', SEC),
  dup('unr08', U, 8, 'Process to review vendor invoices faster',
    'Invoices wait in a shared mailbox and staff need a system to see which are overdue.',
    'Accounts payable staff', 'Invoices reviewed within three days.', APP),
  dup('unr09', U, 9, 'Patients need better wayfinding signs',
    'Patients get lost between the parking garage and the clinic and ask staff for directions all day.',
    'Patients and visitors', 'Visitors find the clinic without asking.', LEG),
  dup('unr10', U, 10, 'Staff wellness program for night shifts',
    'Night staff cannot attend wellness classes held during the day and need a new schedule.',
    'Night shift staff', 'Classes held at times night staff can attend.', SEC),
];

export interface EvalCase {
  id: string;
  kind: CaseKind;
  /** Odd: tuning. Even: held out. */
  number: number;
  half: Half;
  /** The request asked about. */
  queryId: string;
  /** Requests that must be found (the other member of a duplicate pair). Empty for related and unrelated cases. */
  expected: string[];
}

export const halfOf = (number: number): Half => (number % 2 === 1 ? 'tuning' : 'heldOut');

/** Duplicate pairs asked from both sides (20), then one case per related (10) and unrelated (10) request. */
export const CASES: readonly EvalCase[] = REQUESTS.flatMap((r): EvalCase[] => {
  if (r.kind === 'duplicateWords' || r.kind === 'duplicateParaphrase') {
    const mate = REQUESTS.find((o) => o.kind === r.kind && o.number === r.number && o.id !== r.id)!;
    return [{ id: `case-${r.id}`, kind: r.kind, number: r.number, half: halfOf(r.number), queryId: r.id, expected: [mate.id] }];
  }
  return [{ id: `case-${r.id}`, kind: r.kind, number: r.number, half: halfOf(r.number), queryId: r.id, expected: [] }];
});
