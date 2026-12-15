export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Sample requests for the paths no earlier scenario reaches (ARCH-local-mock 2.4 and the "new" rows of section 3), made by driving
// the real use-cases as the personas. It runs after the sample set-up is published, so every request is on the version whose door
// requirements are switched on. Made-up content only; contacts and addresses use the reserved test domain. No AI result is seeded.
// The dates spread over the weeks before now, oldest first (the clock jumps forward between requests).
//
//   staleSignOff   Lost-and-found log               Security signed, then the answers changed: the sign-off is out of date
//   approved       Badge reader for the supply room Decided Approved; the IRQ is tracked on after the decision
//   deferred       Meeting room booking screens     Decided Deferred
//   noAgreement    Supply reorder dashboard         no agreement: HECVAT not needed; EDW (two required answers left) and IRQ block the sign-offs
//   vendorHecvat   Vendor scheduling app            signed by Security and Legal; no HECVAT, so governance is refused
//   hecvatResultMissing Vendor appointment kiosk  HECVAT attached and clean, signed off, but its result is not recorded: governance is refused
//   vendorFile     Vendor invoice portal            holds the clean sample HECVAT, to download and to score
//   hecvatWaived   Vendor survey tool               HECVAT waived with a reason
//   keptOutside    Courier tracking service         HECVAT recorded as kept outside the app
//   sharedAnswers  Gift shop online orders          in assessment; Lean Business Case answers the owner and analyst share
//   lbcOutOfDate   Volunteer roster app             Lean Business Case issued, then an answer changed
//   (draft)        Quiet-hours lighting on inpatient units  a draft, round 1 complete; its sponsor was approved when saved and is not now (P39)
// Safe to run twice: a request whose title already exists for that person is left alone.
import { runTransition } from '../../../usecases/submissions/index.ts';
import type { PathIdea } from '../paths/drive.ts';
import { PathDriver } from '../paths/drive.ts';
import { attachSampleFile } from '../paths/files.ts';
import { buildSampleHecvat } from '../paths/hecvat.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';

const idea = (by: PathIdea['by'], title: string, problem: string, description: string): PathIdea => ({ by, title, problem, description });

export const PATH_REQUESTS = {
  staleSignOff: idea('jamie-doe', 'Lost-and-found log', 'Found items are written on paper and often not matched to their owners.', 'A shared list of found items with where each was found and who claimed it.'),
  approved: idea('sam-ortiz', 'Badge reader for the supply room', 'The supply room key is passed from hand to hand and nobody knows who opened it.', 'A badge reader on the door that records who entered and when.'),
  deferred: idea('jamie-doe', 'Meeting room booking screens', 'People walk to a meeting room to find out it is already booked.', 'A small screen at each meeting room door that shows today bookings.'),
  noAgreement: idea('sam-ortiz', 'Supply reorder dashboard', 'Supply reorders are decided from a printed list that is out of date by the time it is read.', 'A dashboard of supply levels and what is due to be reordered.'),
  vendorHecvat: idea('jamie-doe', 'Vendor scheduling app', 'Booking vendor visits takes many emails between the front desk and the vendors.', 'A hosted scheduling app from an outside vendor for booking vendor visits.'),
  hecvatResultMissing: idea('jamie-doe', 'Vendor appointment kiosk', 'Patients check in at a desk and wait in line to confirm their appointment.', 'A hosted check-in kiosk from an outside vendor that confirms appointments.'),
  vendorFile: idea('sam-ortiz', 'Vendor invoice portal', 'Vendor invoices arrive by email and are keyed in by hand.', 'A hosted portal from an outside vendor where vendors send their invoices.'),
  hecvatWaived: idea('sam-ortiz', 'Vendor survey tool', 'Staff surveys are collected on paper and typed in later.', 'A hosted survey tool from an outside vendor for short staff surveys.'),
  keptOutside: idea('jamie-doe', 'Courier tracking service', 'Staff phone the courier to ask where a sample delivery is.', 'A hosted service from an outside vendor that shows where each courier delivery is.'),
  sharedAnswers: idea('sam-ortiz', 'Gift shop online orders', 'Gift shop orders are taken by phone and written on slips.', 'An online order page for the gift shop, as a small application.'),
  lbcOutOfDate: idea('jamie-doe', 'Volunteer roster app', 'Volunteer shifts are arranged in spreadsheets that people overwrite.', 'A small application where volunteers pick shifts and coordinators see the roster.'),
} as const satisfies Record<string, PathIdea>;

/** P39: a draft, not a sent request. Its sponsor was approved when it was saved and is taken off the list at the end of the seed. */
export const PATH_DRAFT_SPONSOR_GONE: PathIdea = idea('sam-ortiz', 'Quiet-hours lighting on inpatient units', 'Hallway lights stay bright at night and wake patients who are trying to sleep.', 'Dim the hallway lights on a schedule, with a switch for staff who need them bright.');

// Security routed (no existing service covers it); a vendor agreement also routes Legal and makes the HECVAT apply.
const SECURITY_ONLY = { 'fact.existingServiceScope': false, 'fact.hasAgreement': false, 'fact.estimatedHours': 10 };
const WITH_VENDOR = { 'fact.existingServiceScope': false, 'fact.hasAgreement': true, 'fact.estimatedHours': 10 };

/** Eleven requests, so they end about five days before now when the clock starts 60 days back. */
const DAYS_BETWEEN = 5;

export const pathsScenario: SeedScenario = {
  name: 'paths',
  async run(ctx: SeedContext) {
    const d = new PathDriver(ctx);
    const next = async (spec: PathIdea, build: (id: string) => Promise<void>): Promise<void> => {
      if (await d.exists(spec)) return;
      ctx.clock.jump(DAYS_BETWEEN);
      await build(await d.submit(spec));
    };
    const R = PATH_REQUESTS;

    // Lost-and-found log: Security signs, then the analyst sends it back, changes an answer and sends it on again.
    await next(R.staleSignOff, async (id) => {
      await d.toAssessment(id, SECURITY_ONLY);
      await d.toDomains(id);
      await d.irq(id, 'completed', 'SAMPLE-1001');
      await d.sign(id, 'security');
      await runBackToAssessment(d, id);
      await d.answerRound3(id, { 'tech.integrations': 'Updated after the Security sign-off: it will also read the lost-property list kept by the front desk.' });
      await d.confirmAndSend(id);
    });

    // Badge reader: all signed, decided Approved, and the IRQ is tracked on after the decision.
    await next(R.approved, async (id) => {
      await d.toAssessment(id, SECURITY_ONLY);
      await d.toDomains(id);
      await d.irq(id, 'completed', 'SAMPLE-1002');
      await d.sign(id, 'security');
      await d.toGovernance(id);
      await d.decide(id, 'approved');
      await d.irq(id, 'inReview', 'SAMPLE-1002', 'A follow-up review was opened after the decision (made-up note).');
    });

    await next(R.deferred, async (id) => {
      await d.toAssessment(id, SECURITY_ONLY);
      await d.toDomains(id);
      await d.irq(id, 'completed', 'SAMPLE-1003');
      await d.sign(id, 'security');
      await d.toGovernance(id);
      await d.decide(id, 'deferred');
    });

    // Supply reorder dashboard: Data and Security routed. The IRQ is not started. One of the three required EDW intake questions is
    // answered, so the Data reviewer types two answers (P28), not three.
    await next(R.noAgreement, async (id) => {
      await d.toAssessment(id, { ...SECURITY_ONLY, 'fact.newNonPublicDataAccess': true });
      await d.toDomains(id);
      await d.doorAnswers(id, 'data.edwIntake', { 'door.customerLocation': 'internal' }, d.reviewer('data'));
    });

    // Vendor scheduling app: signed by Security and Legal, no HECVAT yet, so governance is refused until one is attached.
    await next(R.vendorHecvat, async (id) => {
      await d.toAssessment(id, WITH_VENDOR);
      await d.toDomains(id);
      await d.irq(id, 'completed', 'SAMPLE-1004');
      await d.sign(id, 'security');
      await d.sign(id, 'legal');
      // Two other domains are routed, so Project Management is too.
      await d.sign(id, 'projectManagement');
    });

    // Vendor appointment kiosk: the HECVAT is attached and clean and every sign-off is in, but its result is not recorded.
    await next(R.hecvatResultMissing, async (id) => {
      await d.toAssessment(id, WITH_VENDOR);
      await d.toDomains(id);
      await d.irq(id, 'completed', 'SAMPLE-1005');
      await attachSampleFile(d.deps, d.bea, id, {
        filename: 'sample-hecvat.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        bytes: await buildSampleHecvat(),
        documentKindId: 'hecvat',
      });
      await d.sign(id, 'security');
      await d.sign(id, 'legal');
      await d.sign(id, 'projectManagement');
    });

    // Vendor invoice portal: holds the sample HECVAT (clean, tagged), so there is a document to download and to score.
    await next(R.vendorFile, async (id) => {
      await d.toAssessment(id, WITH_VENDOR);
      await d.toDomains(id);
      await attachSampleFile(d.deps, d.bea, id, {
        filename: 'sample-hecvat.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        bytes: await buildSampleHecvat(),
        documentKindId: 'hecvat',
      });
    });

    await next(R.hecvatWaived, async (id) => {
      await d.toAssessment(id, WITH_VENDOR);
      await d.toDomains(id);
      await d.waive(id, 'security.hecvat', 'This is a short, internal-use survey tool and holds no patient information, so the vendor questionnaire adds nothing here.');
    });

    await next(R.keptOutside, async (id) => {
      await d.toAssessment(id, WITH_VENDOR);
      await d.toDomains(id);
      await d.keptOutside(id, 'security.hecvat', 'The Security team shared drive, folder "Vendor files"', 'The vendor sent it by email and the file cannot be attached here yet.');
    });

    // Gift shop online orders: an application, so the Lean Business Case questions are open to the owner and the analyst in assessment.
    await next(R.sharedAnswers, async (id) => {
      await d.toAssessment(id, { ...SECURITY_ONLY, 'fact.isApplication': true });
      await d.doorAnswers(id, 'applications.lbcFields', { 'door.inScope': 'Taking orders online and showing the pickup time.' });
    });

    // Volunteer roster app: the Lean Business Case is issued, then an answer it shows changes.
    await next(R.lbcOutOfDate, async (id) => {
      await d.toAssessment(id, { ...SECURITY_ONLY, 'fact.isApplication': true });
      await d.toDomains(id);
      await d.doorAnswers(id, 'applications.lbcFields', { 'lbc.owners': 'Pat Example, with a made-up helper from IT.' });
      await d.issue(id, 'applications.lbcDocument');
      await d.doorAnswers(id, 'applications.lbcFields', { 'lbc.owners': 'Pat Example and Alex Sample, with a made-up helper from IT.' });
    });

    // Quiet-hours lighting: round 1 complete, sponsor Riley Chen saved while approved; left as a draft (no jump: it stays dated with the last request).
    if (!(await d.exists(PATH_DRAFT_SPONSOR_GONE))) await d.draft(PATH_DRAFT_SPONSOR_GONE, sampleSponsorAnswer('riley-chen'));
  },
};

async function runBackToAssessment(d: PathDriver, id: string): Promise<void> {
  await runTransition(d.deps, d.bea, id, { transitionId: 'backToAssessment', reason: 'The integration answer needs another look before Security can rely on it.', expectedVersion: await d.version(id) });
}
