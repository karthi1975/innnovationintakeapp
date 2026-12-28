// A request as a PDF: the sections of the person's own screen, built from the same API responses the screen used.
// Two adapters (the owner's projection, and the staff record) turn them into one small neutral model; `requestPdfDefinition`
// writes that model. Nothing here reads a field that is not on the response it is given.
import type { DocumentSnapshotView, DoorsOverview } from '@intake/shared/api/doors';
import type { RoutingPreview } from '@intake/shared/api/workspace';
import type { AnswerValue, Definition, Question, QuestionId } from '@intake/shared/definitions/types';
import { CONFIRMED_BEFORE_CHANGE } from '@intake/shared/api/ai';
import { isAnswered, isQuestionVisible } from '@intake/shared/engine/answers/index';
import type { DocumentModel } from '@intake/shared/engine/doors/index';
import type { WorkflowSubmission } from '@intake/shared/engine/workflow/index';
import { domainWorkOf } from '@intake/shared/policy/domainWork';
import type { SubmitterDoorItem, SubmitterView } from '@intake/shared/policy/project';
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { formatAnswer } from '../fields/registry.ts';
import { STATE_WORDS } from '../doors/doorWords.ts';
import { DOMAIN_PROGRESS_EMPTY, domainProgress, domainProgressHeading, domainsAtWork, type DomainProgressInput } from '../submission/domainProgress.ts';
import { decisionText } from '../submission/format.ts';
import { holderOf } from '../submission/holder.ts';
import { baseDefinition, blockContent, longDate, NOT_ANSWERED, SAMPLE_NOTICE, sentences, type ExportMeta } from './pdfCommon.ts';

export type ExportLine =
  | { kind: 'field'; label: string; text: string; note?: string | undefined }
  | { kind: 'text'; text: string }
  | { kind: 'document'; seq: number; issuedAt: string; model: DocumentModel };

export interface ExportSection {
  heading: string;
  lines: ExportLine[];
}

export interface RequestExport {
  reference?: string | undefined;
  title: string;
  /** One line under the title, e.g. "Innovation". */
  subtitle: string;
  sections: ExportSection[];
  /** True when something shown comes from sample data (a sample rubric). */
  sample: boolean;
}

type Questions = readonly Pick<Question, 'id' | 'label'>[];
const labelOf = (questions: Questions, id: QuestionId): string => questions.find((q) => q.id === id)?.label ?? id;
const field = (label: string, text: string, note?: string): ExportLine => ({ kind: 'field', label, text, note });
const text = (t: string): ExportLine => ({ kind: 'text', text: t });
/** A state of an IT domain requirement in words, never the name it has in the code. */
const stateWords = (state: string): string => (state in STATE_WORDS ? STATE_WORDS[state as keyof typeof STATE_WORDS].label : state);
const asText = (q: Question | undefined, v: AnswerValue): string => (q ? formatAnswer(q, v) : typeof v === 'string' ? v : JSON.stringify(v));

function answerLines(questions: readonly Question[], ids: readonly QuestionId[], answers: Readonly<Record<QuestionId, AnswerValue | undefined>>): ExportLine[] {
  const out: ExportLine[] = [];
  for (const id of ids) {
    const q = questions.find((x) => x.id === id);
    const v = answers[id];
    if (q && v !== undefined && isAnswered(v)) out.push(field(q.label, asText(q, v)));
  }
  return out;
}

/**
 * The ONE list of IT domains, the same rows and the same heading as the request page (`domainProgress`): each IT domain with its status
 * in words, why it was asked, its sign-off comment and any withdrawal; the domains not involved follow with their reasons.
 */
function domainSection(input: DomainProgressInput, undecided: readonly { label: string }[] = []): ExportSection {
  const { rows, total, signed, notInvolved } = domainProgress(input);
  const lines: ExportLine[] = rows.map((r) =>
    field(
      // A PDF is kept: the day always has its year.
      `${r.label}: ${r.signed && r.signedOffAt ? `Signed off on ${longDate(r.signedOffAt)}` : r.status}`,
      sentences([r.why ? `Why: ${r.why}` : '', r.comment ? `“${r.comment}”` : '', r.withdrawn ? `Sign-off withdrawn: ${r.withdrawn}` : '']),
      sentences(r.notes) || undefined,
    ),
  );
  for (const r of notInvolved) lines.push(field(`${r.label}: Not involved`, r.reason));
  for (const u of undecided) lines.push(field(`${u.label}: Not decided yet`, ''));
  if (lines.length === 0 && input.work === 'ended') return { heading: 'IT domains on this request', lines: [text('No IT domain was asked.')] };
  return { heading: domainProgressHeading(total, signed, domainsAtWork(input.work, input.reviews)), lines: lines.length > 0 ? lines : [text(DOMAIN_PROGRESS_EMPTY)] };
}

function doorLines(items: readonly SubmitterDoorItem[], questions: readonly Question[]): ExportLine[] {
  return items.flatMap((d): ExportLine[] => {
    const lines: ExportLine[] = [field(d.label, d.reason || stateWords(d.state))];
    const c = d.content;
    if (c?.answers)
      for (const [id, v] of Object.entries(c.answers))
        lines.push(
          field(
            labelOf(questions, id),
            asText(
              questions.find((q) => q.id === id),
              v,
            ),
          ),
        );
    if (c?.externalForm) lines.push(field('Form status', [c.externalForm.status, c.externalForm.reference].filter(Boolean).join(', ')));
    if (c?.document) lines.push({ kind: 'document', ...c.document });
    return lines;
  });
}

/** What the owner's request page shows, in its order. `definition` may be missing while it loads; labels then fall back to ids. */
export function submitterRequestExport(v: SubmitterView, definition: PinnedDefinition | undefined, typeLabel: string): RequestExport {
  const questions = (definition?.questions ?? []) as readonly Question[];
  const round1 = definition?.views.find((x) => x.id === 'round1')?.questionIds ?? [];
  const decisionIds = Object.keys(v.decision?.answers ?? {});
  const plain = Object.fromEntries(Object.entries(v.answers).map(([k, a]) => [k, a.value]));
  const mine = answerLines(questions, round1, plain);
  const recorded = answerLines(
    questions,
    Object.keys(v.answers).filter((k) => !round1.includes(k) && !decisionIds.includes(k)),
    plain,
  );
  const closed = v.disqualification !== undefined || v.domainWork === 'ended';
  const where: ExportLine[] = v.disqualification
    ? [field('Where it is', `Not going forward, ${longDate(v.disqualification.at)}`), field('Reason given', v.disqualification.reason)]
    : [field('Where it is', v.stage.label), ...(closed ? [] : [field('Who has it now', holderOf(v, v.stage.id === 'draft'))])];
  if (!closed || v.whatHappensNext !== '') where.push(field('What is next', v.whatHappensNext));
  const sections: ExportSection[] = [{ heading: 'Where your request is', lines: where }];
  if (v.decision && v.decision.fields.length > 0) {
    sections.push({
      heading: 'The decision',
      lines: v.decision.fields.flatMap((f) => {
        const value = v.decision?.answers[f.id];
        return value === undefined ? [] : [field(f.label, decisionText(value, f.options))];
      }),
    });
  }
  sections.push({ heading: 'Your answers', lines: mine.length > 0 ? mine : [text('You have not answered any questions yet.')] });
  // As on the page: said only when there is something the requester may read.
  if (recorded.length > 0) sections.push({ heading: 'What the intake team recorded', lines: recorded });
  sections.push(domainSection({ routing: v.routing, reviews: v.domainReviews, items: v.doors, work: v.domainWork }));
  if (v.scores.length > 0 || v.noScores !== true) sections.push({
    heading: 'Scores',
    lines:
      v.scores.length > 0
        ? v.scores.map((s) =>
            field(
              `${s.label}: ${s.score}${s.scaleMax !== undefined ? ` of ${s.scaleMax}` : ''}${s.rubricLabel ? ` (${s.rubricLabel})` : ''}`,
              s.rationale,
              sentences([`Confirmed by ${s.confirmedBy}`, s.outdatedLabel]),
            ),
          )
        : [text(closed ? 'No confirmed score.' : 'No confirmed score yet.')],
  });
  // Nothing about the summary unless the owner may read text of it.
  if (v.committeeSummary !== undefined)
    sections.push({ heading: 'Summary for the committee', lines: [text(v.committeeSummary), ...(v.committeeSummaryOutdatedLabel ? [text(v.committeeSummaryOutdatedLabel)] : [])] });
  if (v.doors && v.doors.length > 0) sections.push({ heading: 'IT domain work', lines: doorLines(v.doors, questions) });
  sections.push({
    heading: 'Files',
    lines:
      v.attachments.length > 0
        ? v.attachments.map((a) => field(a.displayName, a.status === 'removed' ? (a.removedAt ? longDate(a.removedAt) : '') : sentences([a.statusLabel, a.documentKind])))
        : [text('No files.')],
  });
  sections.push({
    heading: 'History',
    lines: v.history.length > 0 ? v.history.map((h) => field(`${longDate(h.at)}, ${h.actor}`, `${h.label}${h.reason ? ` (“${h.reason}”)` : ''}`)) : [text('Nothing yet.')],
  });
  return {
    reference: v.reference,
    title: `${v.reference ? `${v.reference} ` : ''}${v.title || 'Untitled idea'}`,
    subtitle: typeLabel,
    sections,
    sample: v.scores.some((s) => s.rubricLabel !== undefined),
  };
}

export interface StaffExportInput {
  record: WorkflowSubmission;
  definition: Definition;
  typeLabel: string;
  stageLabel: string;
  assignee?: string | undefined;
  routing: Pick<RoutingPreview, 'rows'>;
  doors?: DoorsOverview | undefined;
  /** The latest issued snapshot of each produced document, as the screen can show them. */
  snapshots: readonly DocumentSnapshotView[];
  sample?: boolean | undefined;
  /** From the server: which confirmations were made from inputs that have since changed. */
  confirmedOutdated?: { summary: boolean; domains: Record<string, boolean> } | undefined;
}

/** What the analyst's workspace holds for the request: the submitter's answers, the team's, routing, sign-offs and IT domain work. */
export function staffRequestExport(i: StaffExportInput): RequestExport {
  const { record, definition } = i;
  const submitterViewId = definition.workflow.stages.find((s) => s.kind === 'draft')?.editable[0]?.viewId;
  const submitterIds = definition.views.find((v) => v.id === submitterViewId)?.questionIds ?? [];
  const visible = (id: QuestionId): boolean => isQuestionVisible(definition, record.answers, id);
  const said = answerLines(definition.questions, submitterIds.filter(visible), record.answers);
  const recorded = answerLines(
    definition.questions,
    Object.keys(record.answers).filter((k) => !submitterIds.includes(k) && visible(k)),
    record.answers,
  );
  const work = domainWorkOf(definition.workflow.stages.find((s) => s.id === record.stage));
  const closed = work === 'ended';
  const holder = closed ? (i.assignee ? [field('Was assigned to', i.assignee)] : []) : [field('Assigned to', i.assignee ?? 'Not assigned')];
  const sections: ExportSection[] = [
    { heading: 'Where it is', lines: [field('Stage', i.stageLabel), ...holder, field('Submitted by', record.submitter.name)] },
    { heading: 'What the submitter said', lines: said.length > 0 ? said : [text('The submitter has not answered anything.')] },
    { heading: 'What the intake team recorded', lines: recorded.length > 0 ? recorded : [text(closed ? 'Nothing.' : 'Nothing yet.')] },
  ];
  const domainLabel = (id: string): string => definition.domains.find((d) => d.id === id)?.label ?? id;
  // The same single list as the request page, built by the same function from the staff record: routed rows, their reviews, not involved.
  sections.push(
    domainSection(
      {
        routing: i.routing.rows.filter((r) => r.routed !== null).map((r) => ({ domain: r.domain, label: r.label, routed: r.routed === true, reason: r.reason })),
        reviews: record.domainReviews.map((r) => ({
          domain: r.domain,
          label: domainLabel(r.domain),
          status: r.status,
          ...(r.status === 'signedOff' && r.signedOffAt ? { signedOffAt: r.signedOffAt } : {}),
          ...(r.status === 'signedOff' && r.comment ? { comment: r.comment } : {}),
          ...(r.withdrawal ? { withdrawalReason: r.withdrawal.reason } : {}),
        })),
        work,
      },
      i.routing.rows.filter((r) => r.routed === null),
    ),
  );
  // Only what a reviewer or an analyst confirmed is ever written; a draft is not part of the record. The same as the governance page.
  const scores = record.domainReviews.flatMap((r): ExportLine[] => {
    const a = r.assessment;
    if (a?.confirmedBy === undefined) return [];
    const max = definition.rubrics?.find((x) => x.id === a.rubricId)?.scale.max;
    const outdated = i.confirmedOutdated?.domains[r.domain] === true;
    return [
      field(
        `${domainLabel(r.domain)}: ${a.score}${max !== undefined ? ` of ${max}` : ''}`,
        a.rationale,
        sentences([`Confirmed by ${a.confirmedBy}`, outdated ? CONFIRMED_BEFORE_CHANGE : '']),
      ),
    ];
  });
  if (scores.length > 0 || (definition.rubrics ?? []).length > 0) sections.push({ heading: 'Scores', lines: scores.length > 0 ? scores : [text(closed ? 'No confirmed score.' : 'No confirmed score yet.')] });
  const cs = record.committeeSummary;
  if (cs?.confirmedBy !== undefined || !closed) sections.push({
    heading: 'Summary for the committee',
    lines:
      cs?.confirmedBy !== undefined
        ? [field('Confirmed summary', cs.text, sentences([`Confirmed by ${cs.confirmedBy}`, i.confirmedOutdated?.summary === true ? CONFIRMED_BEFORE_CHANGE : '']))]
        : [text('It has not been written yet.')],
  });
  if (i.doors && i.doors.requirements.length > 0) {
    const lines: ExportLine[] = [];
    for (const r of i.doors.requirements) {
      lines.push(field(r.label, r.reason || stateWords(r.state)));
      const snap = i.snapshots.find((s) => s.requirementId === r.requirementId);
      if (snap) lines.push({ kind: 'document', seq: snap.seq, issuedAt: snap.issuedAt, model: snap.model });
    }
    lines.push(...answerLines(definition.questions, Object.keys(i.doors.answers), i.doors.answers));
    sections.push({ heading: 'IT domain work', lines });
  }
  return {
    reference: record.reference,
    title: `${record.reference ? `${record.reference} ` : ''}${record.title || 'Untitled idea'}`,
    subtitle: i.typeLabel,
    sections,
    sample: i.sample === true,
  };
}

function lineContent(l: ExportLine): Content[] {
  if (l.kind === 'text') return [{ text: l.text }];
  if (l.kind === 'field') return [{ text: l.label, style: 'label' }, { text: l.text === '' ? NOT_ANSWERED : l.text }, ...(l.note ? [{ text: l.note, style: 'meta' }] : [])];
  const body: Content[] = [{ text: `${l.model.title}. Version ${l.seq}, issued ${longDate(l.issuedAt)}`, style: 'h3', headlineLevel: 3 }];
  for (const s of l.model.sections) {
    body.push({ text: s.heading, style: 'label' });
    if (s.empty) body.push({ text: NOT_ANSWERED });
    else for (const b of s.blocks) body.push(...blockContent(b));
  }
  return body;
}

export function requestPdfDefinition(ex: RequestExport, meta: ExportMeta): TDocumentDefinitions {
  const content: Content[] = [
    { text: ex.title, style: 'h1', headlineLevel: 1 },
    { text: ex.subtitle, style: 'meta' },
  ];
  if (ex.sample || meta.sample) content.push({ text: SAMPLE_NOTICE, style: 'banner' });
  for (const s of ex.sections) {
    content.push({ text: s.heading, style: 'h2', headlineLevel: 2 });
    for (const l of s.lines) content.push(...lineContent(l));
  }
  return baseDefinition(`Request ${ex.reference ?? ''}${ex.reference ? ': ' : ''}${ex.title.replace(`${ex.reference ?? ''} `, '')}`.trim(), content, meta);
}
