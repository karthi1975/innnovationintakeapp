export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Enough sample requests to need a second page (D-52). Made-up content only: no real people, systems or patients.
//   sam-ortiz: more drafts, triage requests, one waiting on his answer, one in assessment, one withdrawn and one
//              disqualified, so "My requests" holds 14 or more across stages
//   jamie-doe: the rest of the triage queue, so the Innovation triage queue holds 30 or more
//   One of Sam's triage requests (PAGING_ASSIGNED) is already taken by the analyst, who saved part of round 2 privately (path P11).
// Made by driving the real use-cases as the personas. Safe to run twice: a request whose title already exists for
// that person is left alone.
import type { AnswerValue } from '@intake/shared/definitions/types';
import type { AuthContext } from '@intake/shared/ports/models';
import { createDraft, runTransition, saveAnswers, type SubmissionDeps } from '../../../usecases/submissions/index.ts';
import { assignRequest, confirmCarried, getWorkspaceView } from '../../../usecases/workspace/index.ts';
import type { SeedContext, SeedScenario } from '../scenario.ts';
import { syntheticAnswers } from './synthetic.ts';
import { sampleSponsorAnswer } from '../sampleSponsors.ts';

type Answers = Record<string, AnswerValue>;

export interface PagingIdea {
  title: string;
  problem: string;
  description: string;
  /** Who asked for it; the first ten are Sam's, the rest Jamie's. */
  by: 'sam-ortiz' | 'jamie-doe';
  usesAI?: string;
  involvesPHI?: string;
}

const idea = (by: PagingIdea['by'], title: string, problem: string, description: string, extra: Pick<PagingIdea, 'usesAI' | 'involvesPHI'> = {}): PagingIdea => ({ by, title, problem, description, ...extra });

/** Thirty ideas for the triage queue. Each is sent and waits for a business analyst. */
export const PAGING_IDEAS: readonly PagingIdea[] = [
  idea('sam-ortiz', 'Equipment checkout log for the clinic floor', 'Shared devices go missing because nobody records who took them.', 'A sign-out list that shows who has each device and since when.'),
  idea('sam-ortiz', 'Quiet-hours board for the inpatient units', 'Night staff do not know which rooms asked for fewer interruptions.', 'A board that lists rooms with quiet-hour requests and the times.'),
  idea('sam-ortiz', 'Supply par-level reminders', 'Supply rooms run out of common items before anyone reorders.', 'A reminder to the unit lead when a supply drops below its usual stock level.'),
  idea('sam-ortiz', 'Drafting plain-language visit summaries', 'Visit summaries are hard for families to read.', 'Draft a plain-language summary that a nurse reviews before it is shared.', { usesAI: 'It would rewrite a nurse-written summary in simpler words. A nurse would check every summary first.' }),
  idea('sam-ortiz', 'Parking validation at the front desk', 'Visitors wait in line to get a parking ticket stamped.', 'Let the front desk mark a ticket as validated from a tablet.'),
  idea('sam-ortiz', 'Medication teaching sheet picker', 'Staff search several folders for the right teaching sheet.', 'One page where a nurse picks a medication and gets the matching sheet to print.', { involvesPHI: 'The kind of medication a patient takes. Only the nurse printing the sheet would see it.' }),
  idea('sam-ortiz', 'Room cleaning status lights', 'Nurses cannot tell if a room is ready for the next patient.', 'A colored light outside each room that shows when cleaning is done.'),
  idea('sam-ortiz', 'Shared calendar for procedure rooms', 'Two teams book the same procedure room by mistake.', 'One calendar that blocks a room once it is booked.'),
  idea('sam-ortiz', 'Badge reader for supply cabinets', 'Cabinet use is not tracked, so costs are hard to assign to a unit.', 'A badge tap that records which unit took which item.'),
  idea('sam-ortiz', 'Walking-route cards for new hires', 'New staff get lost on their first week.', 'A printed card with the route to the three places a new hire visits first.'),
  idea('jamie-doe', 'Visitor check-in kiosk for the cancer center', 'Visitors wait at the desk just to say who they are seeing.', 'A kiosk that prints a visitor badge with the patient room number.'),
  idea('jamie-doe', 'Interpreter request button on room tablets', 'Patients wait while staff look for an interpreter.', 'A button on the room tablet that asks for an interpreter in the chosen language.'),
  idea('jamie-doe', 'Fall-risk reminder cards', 'Staff forget to repeat fall-risk advice at shift change.', 'A one-line reminder on the handoff sheet for each patient at risk.', { involvesPHI: 'Whether a patient is at risk of falling. Only the nursing staff on that unit would see it.' }),
  idea('jamie-doe', 'Cafeteria wait-time display', 'Staff skip lunch because they cannot tell how long the line is.', 'A screen outside the cafeteria that shows the current wait.'),
  idea('jamie-doe', 'Suggesting a better time for follow-up calls', 'Follow-up calls often reach voicemail.', 'Suggest the time of day a caller is most likely to reach someone, from past call results.', { usesAI: 'It would look at past call outcomes and suggest a time. The caller would choose.' }),
  idea('jamie-doe', 'Lab pickup tracker', 'Couriers cannot tell which lab bins are ready.', 'A list of bins that are ready for pickup, updated by the lab.'),
  idea('jamie-doe', 'Digital sign for visiting hours', 'Printed visiting hours are out of date on some units.', 'One place to change visiting hours that updates every sign.'),
  idea('jamie-doe', 'Shift swap board', 'Shift swaps are arranged by group text and sometimes missed.', 'A board where staff post and accept shift swaps for a manager to approve.'),
  idea('jamie-doe', 'Wheelchair locator', 'Wheelchairs pile up in one lobby while another has none.', 'Tags that show which lobby has wheelchairs available.'),
  idea('jamie-doe', 'Orientation video library', 'New staff cannot find the orientation videos.', 'One page that lists every orientation video by role.'),
  idea('jamie-doe', 'Quarterly safety quiz reminders', 'Staff forget the yearly safety quiz until it is overdue.', 'An email reminder that goes out thirty days before the quiz is due.'),
  idea('jamie-doe', 'Break room supply request form', 'Break room supplies are requested by hallway conversation.', 'A short form that goes to the unit coordinator.'),
  idea('jamie-doe', 'Printer toner alerts', 'Printers run out of toner in the middle of clinic.', 'An alert to the help desk when a printer reports low toner.'),
  idea('jamie-doe', 'Grouping survey comments by theme', 'Hundreds of survey comments are read by hand once a year.', 'Group survey comments by theme so a team can read the biggest themes first.', { usesAI: 'It would group comments by theme and give each group a short name. A person would read the groups.' }),
  idea('jamie-doe', 'Lost-and-found photo board', 'Lost items are described by phone and often missed.', 'A page with photos of found items that staff can search.'),
  idea('jamie-doe', 'Meeting room sensors', 'Rooms look booked but sit empty.', 'A sensor that frees a booked room if nobody arrives within fifteen minutes.'),
  idea('jamie-doe', 'Hand-hygiene audit tablet form', 'Audit results are collected on paper and typed in later.', 'A tablet form for the audit that sends results straight to the unit lead.'),
  idea('jamie-doe', 'Vendor visit sign-in', 'Vendor visits are logged on a clipboard.', 'A sign-in screen that records the vendor, the host and the time.'),
  idea('jamie-doe', 'Courtesy call list for canceled visits', 'Patients with a canceled visit are not always called back.', 'A daily list of canceled visits for the clinic to call.', { involvesPHI: 'The clinic and the date of a canceled visit. Only the clinic staff making the calls would see it.' }),
  idea('jamie-doe', 'Charging station map', 'Staff carry device chargers between floors.', 'A map that shows where each charging station is.'),
];

/** P11: this triage request is already assigned to the analyst, who saved the first few round 2 answers privately (not yet marked answered). */
export const PAGING_ASSIGNED = { by: 'sam-ortiz', title: 'Supply par-level reminders' } as const;

const sponsor: AnswerValue = sampleSponsorAnswer('morgan-ellis');

const round1 = (i: PagingIdea): Answers => ({
  'basics.title': i.title,
  'strat.problem': i.problem,
  'basics.description': i.description,
  'basics.beneficiaries': 'Staff and patients in the outpatient clinics.',
  'strat.sponsor': sponsor,
  'basics.usesAI': i.usesAI !== undefined,
  ...(i.usesAI !== undefined ? { 'basics.aiPurpose': i.usesAI } : {}),
  'basics.involvesPHI': i.involvesPHI !== undefined,
  ...(i.involvesPHI !== undefined ? { 'basics.phiDetail': i.involvesPHI } : {}),
});

/** Sam's own extra requests, one per stage the "My requests" list should show. */
export const SAM_EXTRA = {
  draftA: 'Badge-tap sign-in for the staff lounge',
  draftB: 'Shift-start checklist on the unit tablet',
  moreInfo: 'Bedside whiteboard photo capture',
  assessment: 'Overflow bed request board',
  withdrawn: 'Lobby music playlist scheduler',
  disqualified: 'Personal parking space reservations',
} as const;

function person(ctx: SeedContext, id: string): AuthContext {
  const p = ctx.personas.find((x) => x.id === id);
  if (!p) throw new Error(`seed persona "${id}" is not defined`);
  return { ...p.auth, roles: [...p.auth.roles] };
}

export const pagingScenario: SeedScenario = {
  name: 'paging',
  async run(ctx) {
    const deps: SubmissionDeps = { ...ctx.deps, clock: ctx.clock };
    const def = (await deps.definitions.getPublished('innovation'))!;
    const bea = person(ctx, 'bea-lin');
    const sam = person(ctx, 'sam-ortiz');
    const people: Record<PagingIdea['by'], AuthContext> = { 'sam-ortiz': sam, 'jamie-doe': person(ctx, 'jamie-doe') };

    const taken = new Map<string, Set<string>>();
    const has = async (who: AuthContext, title: string): Promise<boolean> => {
      if (!taken.has(who.oid)) {
        const titles = new Set<string>();
        let cursor: string | undefined;
        do {
          const page = await deps.submissionReader.listByUser(who.oid, { limit: 50, ...(cursor ? { cursor } : {}) });
          for (const i of page.items) titles.add(i.title);
          cursor = page.cursor;
        } while (cursor);
        taken.set(who.oid, titles);
      }
      return taken.get(who.oid)!.has(title);
    };
    const version = async (id: string): Promise<number> => (await deps.submissionReader.load(id))!.version;
    const start = async (who: AuthContext, answers: Answers): Promise<string> => {
      const created = await createDraft(deps, who, { typeId: 'innovation' });
      const id = created.audience === 'submitter' ? created.view.id : created.submission.id;
      await saveAnswers(deps, who, id, { viewId: 'round1', answers, expectedVersion: created.version });
      taken.get(who.oid)?.add(String(answers['basics.title']));
      return id;
    };
    const send = async (who: AuthContext, id: string): Promise<void> => void (await runTransition(deps, who, id, { transitionId: 'submit', expectedVersion: await version(id) }));
    const plain = (title: string, extra: Answers = {}): Answers => ({
      'basics.title': title,
      'strat.problem': 'A made-up problem that staff mention in sample data.',
      'basics.description': 'A made-up description written for sample data.',
      'basics.beneficiaries': 'Staff and patients in the outpatient clinics.',
      'strat.sponsor': sponsor,
      'basics.usesAI': false,
      'basics.involvesPHI': false,
      ...extra,
    });

    // The triage queue.
    for (const i of PAGING_IDEAS) {
      const who = people[i.by];
      if (await has(who, i.title)) continue;
      await send(who, await start(who, round1(i)));
    }

    // P11: one of Sam's requests is already with the analyst, with part of round 2 saved as her private draft.
    {
      const mine = (await deps.submissionReader.listByUser(sam.oid, { limit: 200 })).items.find((i) => i.title === PAGING_ASSIGNED.title);
      if (mine && (await deps.submissionReader.load(mine.id))!.assignee === undefined) {
        await assignRequest(deps, bea, mine.id, { oid: bea.oid, expectedVersion: await version(mine.id) });
        const partial = Object.fromEntries(Object.entries(syntheticAnswers(def, 'round2')).slice(0, 4));
        await saveAnswers(deps, bea, mine.id, { viewId: 'round2', answers: partial, commit: false, expectedVersion: await version(mine.id) });
      }
    }

    // Sam's other stages.
    if (!(await has(sam, SAM_EXTRA.draftA))) await start(sam, { 'basics.title': SAM_EXTRA.draftA, 'strat.problem': 'Staff wait for someone to open the lounge door.' });
    if (!(await has(sam, SAM_EXTRA.draftB))) await start(sam, { 'basics.title': SAM_EXTRA.draftB });
    if (!(await has(sam, SAM_EXTRA.moreInfo))) {
      const id = await start(sam, plain(SAM_EXTRA.moreInfo));
      await send(sam, id);
      await runTransition(deps, bea, id, { transitionId: 'requestInfo', expectedVersion: await version(id), reason: 'Which units would take a photo, and who would look at it afterward?', askedQuestionIds: ['basics.beneficiaries'] });
    }
    if (!(await has(sam, SAM_EXTRA.assessment))) {
      const id = await start(sam, plain(SAM_EXTRA.assessment));
      await send(sam, id);
      await assignRequest(deps, bea, id, { oid: bea.oid, expectedVersion: await version(id) });
      const carried = (await getWorkspaceView(deps, bea, id)).carried.filter((c) => c.viewId === 'round2' && c.status === 'suggested').map((c) => c.targetId);
      if (carried.length > 0) await confirmCarried(deps, bea, id, { viewId: 'round2', questionIds: carried, expectedVersion: await version(id) });
      await saveAnswers(deps, bea, id, { viewId: 'round2', answers: syntheticAnswers(def, 'round2', {}, carried), commit: true, expectedVersion: await version(id) });
      await runTransition(deps, bea, id, { transitionId: 'startAssessment', expectedVersion: await version(id) });
    }
    if (!(await has(sam, SAM_EXTRA.withdrawn))) {
      const id = await start(sam, plain(SAM_EXTRA.withdrawn));
      await runTransition(deps, sam, id, { transitionId: 'withdraw', expectedVersion: await version(id), reason: 'Another team already has this in progress.' });
    }
    if (!(await has(sam, SAM_EXTRA.disqualified))) {
      const id = await start(sam, plain(SAM_EXTRA.disqualified));
      await send(sam, id);
      await runTransition(deps, bea, id, { transitionId: 'disqualify', expectedVersion: await version(id), reason: 'This is a facilities request, not a technology idea.' });
    }
  },
};
