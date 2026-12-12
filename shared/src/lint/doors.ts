// Door requirement rules (ARCH-door-requirements section 9) plus the table-question rules.
import { sharedDoorQuestions, type Contact, type DoorRequirement } from '../definitions/doors.ts';
import type { Condition, Definition, Question, View } from '../definitions/types.ts';
import type { LintContext } from './context.ts';
import type { LintEntity } from './types.ts';

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const MAX_COLUMNS = 6;
const MAX_ROWS = 20;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every question id a condition reads. Tolerates malformed input (other rules report it). */
export function conditionAnswerRefs(node: unknown, out: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const n of node) conditionAnswerRefs(n, out);
  } else if (isObj(node)) {
    if (typeof node['answer'] === 'string') out.push(node['answer']);
    for (const [k, v] of Object.entries(node)) if (k !== 'answer') conditionAnswerRefs(v, out);
  }
  return out;
}

/** The door questions a requirement asks (the view of a questions requirement, the result view of a required document). */
function requirementQuestionIds(def: Pick<Definition, 'views' | 'questions'>, r: DoorRequirement): string[] {
  const viewIds = r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId !== undefined ? [r.resultViewId] : [];
  return viewIds.flatMap((vid) => def.views.find((v) => v.id === vid)?.questionIds ?? []);
}

const SETTING_NAMES: Record<string, string> = {
  responsible: 'Who does the work',
  openIn: 'When it is open',
  blocks: 'What it blocks',
  appliesWhen: 'When it applies',
  submitterSees: 'What the request owner sees',
};

export function lintDoors(ctx: LintContext): void {
  const { def } = ctx;
  const reqs = def.doorRequirements ?? [];
  const kinds = def.documentKinds ?? [];
  const profiles = def.doorProfiles ?? [];
  const stages = def.workflow.stages;
  const stageIndex = new Map(stages.map((s, i) => [s.id, i] as const));
  const transitions = new Map(def.workflow.transitions.map((t) => [t.id, t] as const));
  const kindIds = new Set(kinds.map((k) => k.id));

  // Door views: those a requirement points at.
  const doorViewIds = new Set<string>();
  const doorViewDomains = new Map<string, Set<string>>();
  for (const r of reqs) {
    const ids = r.kind === 'questions' ? [r.viewId] : r.kind === 'requiredDocument' && r.resultViewId ? [r.resultViewId] : [];
    for (const id of ids) {
      doorViewIds.add(id);
      doorViewDomains.set(id, (doorViewDomains.get(id) ?? new Set()).add(r.domain));
    }
  }

  const shared = sharedDoorQuestions(def);
  reqs.forEach((r, i) => lintRequirement(ctx, r, `doorRequirements[${i}]`, { shared, stageIndex, transitions, kindIds, profiles }));
  lintViewsAndQuestions(ctx, doorViewIds);
  lintContacts(ctx, reqs, kinds, profiles);
  profiles.forEach((p, i) => {
    if (p.sampleSetup === true) {
      ctx.report('door-sample-setup', `The profile of IT domain "${p.domain}" is SAMPLE SET-UP, not a decision. Its contacts and guidance are made up for local testing.`, `doorProfiles[${i}].sampleSetup`, { kind: 'door profile', id: p.domain });
    }
  });
  lintDocumentKinds(ctx, reqs, kinds);
  lintTableQuestions(ctx);
  lintTemplates(ctx);
  lintAiTasks(ctx, doorViewIds, doorViewDomains);
}

interface Lookups {
  shared: Map<string, DoorRequirement[]>;
  stageIndex: Map<string, number>;
  transitions: Map<string, { from: string[] }>;
  kindIds: Set<string>;
  profiles: readonly { domain: string; contacts: Contact[] }[];
}

function lintRequirement(ctx: LintContext, r: DoorRequirement, path: string, lk: Lookups): void {
  const entity: LintEntity = { kind: 'door requirement', id: r.id };
  const name = `"${r.label}"`;
  const s = r.settings;

  // door-setting-undecided
  if (r.status === 'active') {
    for (const key of Object.keys(SETTING_NAMES)) {
      const v = (s as unknown as Record<string, unknown>)[key];
      if (v === null || v === undefined) {
        ctx.report('door-setting-undecided', `${name} is switched on, but "${SETTING_NAMES[key]}" has not been decided yet. Decide it, or switch the requirement off until you do.`, `${path}.settings.${key}`, entity);
      }
    }
    if (r.kind === 'requiredDocument' && (r.allowRecordedElsewhere === null || r.allowRecordedElsewhere === undefined)) {
      ctx.report('door-setting-undecided', `${name} is switched on, but "May it be recorded as kept outside the app" has not been decided yet. Decide it, or switch the requirement off until you do.`, `${path}.allowRecordedElsewhere`, entity);
    }
  }

  // door-unknown-reference
  const unknown = (what: string, value: string, p: string): void =>
    ctx.report('door-unknown-reference', `${name} refers to ${what} "${value}", which does not exist. Pick one that exists or remove the reference.`, p, entity);
  if (!ctx.domainIds.has(r.domain)) unknown('the review domain', r.domain, `${path}.domain`);
  if (r.kind === 'questions' && !ctx.viewIds.has(r.viewId)) unknown('the view', r.viewId, `${path}.viewId`);
  if (r.kind === 'requiredDocument') {
    if (!lk.kindIds.has(r.documentKindId)) unknown('the document kind', r.documentKindId, `${path}.documentKindId`);
    if (r.resultViewId !== undefined && !ctx.viewIds.has(r.resultViewId)) unknown('the view', r.resultViewId, `${path}.resultViewId`);
  }
  s.openIn?.forEach((st, j) => {
    if (!lk.stageIndex.has(st)) unknown('the stage', st, `${path}.settings.openIn[${j}]`);
  });
  s.blocks?.transitionIds.forEach((t, j) => {
    if (!lk.transitions.has(t)) unknown('the transition', t, `${path}.settings.blocks.transitionIds[${j}]`);
  });
  if (r.kind === 'producedDocument') {
    r.template.sections.forEach((sec, a) =>
      sec.sources.forEach((src, b) => {
        if ('answer' in src && !ctx.questions.has(src.answer)) unknown('the question', src.answer, `${path}.template.sections[${a}].sources[${b}]`);
      }),
    );
  }
  if (r.kind === 'externalForm') {
    r.carryOver.forEach((row, a) =>
      row.from.forEach((q, b) => {
        if (!ctx.questions.has(q)) unknown('the question', q, `${path}.carryOver[${a}].from[${b}]`);
      }),
    );
  }

  // door-open-in-terminal
  if ((r.kind === 'questions' || r.kind === 'producedDocument') && s.openIn) {
    const terminal = ctx.def.workflow.stages.filter((st) => st.kind === 'terminal' && s.openIn?.includes(st.id));
    for (const st of terminal) {
      ctx.report('door-open-in-terminal', `${name} is open in "${st.label}", a closing stage. Questions and produced documents cannot be worked on after the request has closed. Remove that stage.`, `${path}.settings.openIn`, entity);
    }
  }

  // door-gate-unsatisfiable
  if (s.openIn && s.blocks) {
    const first = Math.min(...s.openIn.map((st) => lk.stageIndex.get(st) ?? Infinity));
    if (first === Infinity) return; // only unknown stages; reported as door-unknown-reference
    s.blocks.transitionIds.forEach((tid, j) => {
      const t = lk.transitions.get(tid);
      if (!t || s.openIn!.length === 0) return;
      const reachable = t.from.some((f) => {
        const idx = lk.stageIndex.get(f);
        return s.openIn!.includes(f) || (idx !== undefined && idx > first);
      });
      if (!reachable) {
        ctx.report('door-gate-unsatisfiable', `${name} blocks the step "${tid}", but that step can only be taken from stages before this requirement opens, so it would never be held up. Pick a step that happens while or after the requirement is open.`, `${path}.settings.blocks.transitionIds[${j}]`, entity);
      }
    });
  }

  // door-reviewer-before-review
  if (s.responsible?.includes('reviewer') && s.openIn) {
    const reviewIdx = ctx.def.workflow.stages.findIndex((st) => st.signOffOpen === true);
    const early = s.openIn.filter((st) => {
      const idx = lk.stageIndex.get(st);
      return idx !== undefined && (reviewIdx === -1 || idx < reviewIdx);
    });
    if (early.length > 0) {
      ctx.report('door-reviewer-before-review', `${name} is assigned to the reviewer but is open in ${early.map((e) => `"${e}"`).join(', ')}, before reviews open. Reviewers cannot see a request until then. Open it later or give it to someone else.`, `${path}.settings.responsible`, entity);
    }
  }

  // door-produced-document-submitter: whoever issues a document must be able to read what was issued.
  if (r.kind === 'producedDocument' && r.status === 'active' && s.responsible?.includes('submitter') && s.submitterSees !== 'statusAndContent') {
    ctx.report('door-produced-document-submitter', `${name} is issued by the person who made the request, but that person is not allowed to read the content of what is issued. The person who issues a document must be able to read it. Set "What the request owner sees" to status and content, or take the request owner out of "Who does the work".`, `${path}.settings.submitterSees`, entity);
  }

  // door-shared-visibility (D-60): a question the owner and staff both answer (through this or another requirement) is
  // saved for both at once, so every requirement showing it must let the owner see content. Once per requirement.
  if (r.status === 'active' && s.submitterSees !== null && s.submitterSees !== undefined && s.submitterSees !== 'statusAndContent') {
    const hit = [...lk.shared].find(([id, asking]) => asking.some((x) => x.id === r.id) && requirementQuestionIds(ctx.def, r).includes(id));
    if (hit) {
      const [id, asking] = hit;
      const label = ctx.def.questions.find((q) => q.id === id)?.label ?? id;
      const owner = asking.filter((x) => x.settings.responsible?.includes('submitter')).map((x) => `"${x.label}"`);
      const staff = asking.filter((x) => x.settings.responsible?.some((w) => w === 'ba' || w === 'reviewer')).map((x) => `"${x.label}"`);
      ctx.report('door-shared-visibility', `${name} asks "${label}", which the person who made the request answers (in ${[...new Set(owner)].join(', ')}) and staff answer (in ${[...new Set(staff)].join(', ')}). What either of them saves is shared at once, so the request owner must be allowed to see it. Set "What the request owner sees" to status and content, or change who does the work so only one side answers it.`, `${path}.settings.submitterSees`, entity);
    }
  }

  // external-form-url, external-form-status
  if (r.kind === 'externalForm') {
    if (r.formUrl !== null && r.formUrl !== undefined && !isHttps(r.formUrl)) {
      ctx.report('external-form-url', `${name} has a form link that is not a secure address. It must start with https://.`, `${path}.formUrl`, entity);
    }
    const ids = new Set(r.statusOptions.map((o) => o.id));
    if (r.completeStatusIds.length === 0) {
      ctx.report('external-form-status', `${name} does not say which status means the form is complete. Pick at least one from its status list.`, `${path}.completeStatusIds`, entity);
    } else {
      for (const id of r.completeStatusIds.filter((c) => !ids.has(c))) {
        ctx.report('external-form-status', `${name} counts the status "${id}" as complete, but that status is not in its status list. Pick a status from the list.`, `${path}.completeStatusIds`, entity);
      }
    }
  }

  // door-sample-setup (ARCH-local-mock §2.3): a marked item is made-up local data, never a decision.
  if (r.sampleSetup === true) {
    ctx.report('door-sample-setup', `${name} is SAMPLE SET-UP, not a decision. Its values are made up for local testing. The open questions (${(r.openQuestions ?? []).join(', ') || 'O-19 to O-32'}) are still unanswered.`, `${path}.sampleSetup`, entity);
  }

  // door-contact-missing
  if (r.status === 'active') {
    const own = r.contact !== null && r.contact !== undefined;
    const form = r.kind === 'externalForm' && (r.ownerContact != null || r.helpContact != null);
    const profile = lk.profiles.some((p) => p.domain === r.domain && p.contacts.length > 0);
    if (!own && !form && !profile) {
      ctx.report('door-contact-missing', `${name} has nobody to contact, and its IT domain has no contacts either. Add a contact so people know who to ask.`, `${path}.contact`, entity);
    }
  }
}

const isHttps = (u: string): boolean => /^https:\/\/[^\s/]+/i.test(u);
const isTemplateUrl = (u: string): boolean => isHttps(u) || (/^\/templates\/[^\s]+$/.test(u) && !u.includes('..'));

function lintViewsAndQuestions(ctx: LintContext, doorViewIds: Set<string>): void {
  const { def } = ctx;
  const isDoor = (q: Question | undefined): boolean => q?.scope === 'door';

  // door-question-scope
  def.views.forEach((v: View, i) => {
    const door = doorViewIds.has(v.id);
    v.questionIds.forEach((id, j) => {
      const q = ctx.questions.get(id);
      if (!q) return;
      const entity = { kind: 'view', id: v.id };
      if (isDoor(q) && !door) {
        ctx.report('door-question-scope', `${ctx.describeQuestion(id)} is an IT domain question, but view "${v.title}" is not used by any IT domain requirement. Move it to an IT domain view, or attach this view to a requirement.`, `views[${i}].questionIds[${j}]`, entity);
      } else if (!isDoor(q) && door) {
        ctx.report('door-question-scope', `${ctx.describeQuestion(id)} is a request question, but view "${v.title}" is an IT domain view. Show it as context instead, or move it to a request view.`, `views[${i}].questionIds[${j}]`, entity);
      }
    });
  });

  // door-question-read-by-request
  const flag = (refs: string[], where: string, path: string, entity?: LintEntity): void => {
    for (const id of new Set(refs)) {
      if (isDoor(ctx.questions.get(id))) {
        ctx.report('door-question-read-by-request', `${where} reads ${ctx.describeQuestion(id)}, an IT domain question. Request questions, routing and the workflow can only read request answers. Remove that condition.`, path, entity);
      }
    }
  };
  def.questions.forEach((q, i) => {
    if (isDoor(q)) return;
    const entity = { kind: 'question', id: q.id };
    const label = `The question ${ctx.describeQuestion(q.id)}`;
    if (q.visibleWhen) flag(conditionAnswerRefs(q.visibleWhen), `${label} shows only when a condition holds, and the condition`, `questions[${i}].visibleWhen`, entity);
    if (q.required !== undefined && typeof q.required !== 'boolean') flag(conditionAnswerRefs(q.required), `${label} is required only when a condition holds, and the condition`, `questions[${i}].required`, entity);
    if (q.carryForward) flag([q.carryForward.from, ...(q.carryForward.describeFrom ? [q.carryForward.describeFrom] : [])], `${label} carries an answer forward and it`, `questions[${i}].carryForward`, entity);
  });
  def.routing.rules.forEach((rule, i) => {
    const refs = rule.mode === 'computed' ? conditionAnswerRefs(rule.when as Condition) : rule.factIds;
    flag(refs, `The routing rule for domain "${rule.domain}"`, `routing.rules[${i}]`, { kind: 'routing rule', id: rule.domain });
  });
  def.workflow.transitions.forEach((t, i) =>
    t.requires.forEach((req, j) => {
      if ('condition' in req) flag(conditionAnswerRefs(req.condition), `The step "${t.label}"`, `workflow.transitions[${i}].requires[${j}]`, { kind: 'transition', id: t.id });
    }),
  );

  // door-question-order
  let lastRequest = -1;
  for (const q of def.questions) if (!isDoor(q)) lastRequest = Math.max(lastRequest, ctx.questionOrder.get(q.id) ?? -1);
  def.questions.forEach((q, i) => {
    if (!isDoor(q) || ctx.questions.get(q.id) !== q) return;
    if ((ctx.questionOrder.get(q.id) ?? Infinity) < lastRequest) {
      ctx.report('door-question-order', `The IT domain question ${ctx.describeQuestion(q.id)} comes before a request question. IT domain questions must come after all request questions. Move its section later.`, `questions[${i}]`, { kind: 'question', id: q.id });
    }
  });

  // door-duplicate-label
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const requestLabels = new Set(def.questions.filter((q) => !isDoor(q)).map((q) => norm(q.label)));
  def.questions.forEach((q, i) => {
    if (isDoor(q) && requestLabels.has(norm(q.label))) {
      ctx.report('door-duplicate-label', `The IT domain question ${ctx.describeQuestion(q.id)} has the same wording as a request question. Reword it, or show the request answer as context instead of asking again.`, `questions[${i}].label`, { kind: 'question', id: q.id });
    }
  });
}

function checkContact(ctx: LintContext, c: Contact | null | undefined, where: string, path: string, entity: LintEntity): void {
  if (c === null || c === undefined) return;
  const bad = (why: string): void => ctx.report('contact-invalid', `${where}: ${why}`, path, entity);
  const name = typeof c.name === 'string' ? c.name.trim() : '';
  if (name.length === 0 || c.name.length > 120) bad('the contact name must be 1 to 120 characters. Enter a name.');
  if (typeof c.email !== 'string' || c.email.length > 254 || !EMAIL.test(c.email)) bad('the email address is not valid. Enter an address like name@example.org.');
  if (c.role !== undefined && c.role.length > 60) bad('the contact role is longer than 60 characters. Shorten it.');
}

function lintContacts(ctx: LintContext, reqs: readonly DoorRequirement[], kinds: readonly { id: string; label: string; contact: Contact | null }[], profiles: readonly { domain: string; contacts: Contact[] }[]): void {
  reqs.forEach((r, i) => {
    const entity = { kind: 'door requirement', id: r.id };
    checkContact(ctx, r.contact, `The contact for "${r.label}"`, `doorRequirements[${i}].contact`, entity);
    if (r.kind === 'externalForm') {
      checkContact(ctx, r.ownerContact, `The form owner contact for "${r.label}"`, `doorRequirements[${i}].ownerContact`, entity);
      checkContact(ctx, r.helpContact, `The help contact for "${r.label}"`, `doorRequirements[${i}].helpContact`, entity);
    }
  });
  kinds.forEach((k, i) => checkContact(ctx, k.contact, `The contact for document kind "${k.label}"`, `documentKinds[${i}].contact`, { kind: 'document kind', id: k.id }));
  profiles.forEach((p, i) =>
    p.contacts.forEach((c, j) => checkContact(ctx, c, `A contact for IT domain "${p.domain}"`, `doorProfiles[${i}].contacts[${j}]`, { kind: 'door profile', id: p.domain })),
  );
}

function lintDocumentKinds(ctx: LintContext, reqs: readonly DoorRequirement[], kinds: readonly { id: string; label: string; templateUrl: string | null }[]): void {
  const used = new Set(reqs.flatMap((r) => (r.kind === 'requiredDocument' ? [r.documentKindId] : [])));
  kinds.forEach((k, i) => {
    const entity = { kind: 'document kind', id: k.id };
    if (!used.has(k.id)) ctx.report('document-kind-unused', `Document kind "${k.label}" is not used by any requirement. Use it in a requirement or remove it.`, `documentKinds[${i}]`, entity);
    if (k.templateUrl !== null && k.templateUrl !== undefined && !isTemplateUrl(k.templateUrl)) {
      ctx.report('external-form-url', `The blank-copy link for "${k.label}" must start with https:// or /templates/.`, `documentKinds[${i}].templateUrl`, entity);
    }
  });
}

function lintTableQuestions(ctx: LintContext): void {
  ctx.def.questions.forEach((q, i) => {
    const path = `questions[${i}]`;
    const entity = { kind: 'question', id: q.id };
    const label = ctx.describeQuestion(q.id);
    const cols = q.columns ?? [];
    if (q.type !== 'table') {
      if (q.columns !== undefined) ctx.report('table-columns', `${label} is not a table question but has table columns. Remove the columns or change the type to table.`, `${path}.columns`, entity);
      return;
    }
    if (cols.length === 0) ctx.report('table-columns-missing', `${label} is a table question with no columns. Add at least one column.`, `${path}.columns`, entity);
    if (q.constraints?.maxRows === undefined) ctx.report('table-columns-missing', `${label} is a table question with no row limit. Set the most rows a person may add.`, `${path}.constraints.maxRows`, entity);
    cols.forEach((c, j) => {
      if (typeof c.label !== 'string' || c.label.trim() === '') {
        ctx.report('table-columns-missing', `Column ${j + 1} of ${label} has no label. Give every column a label.`, `${path}.columns[${j}].label`, entity);
      }
    });
    if (cols.length > MAX_COLUMNS) ctx.report('table-columns', `${label} has ${cols.length} columns. A table may have at most ${MAX_COLUMNS}. Remove some.`, `${path}.columns`, entity);
    const seen = new Set<string>();
    cols.forEach((c, j) => {
      if (seen.has(c.id)) ctx.report('table-columns', `${label} has two columns with the id "${c.id}". Give each column its own id.`, `${path}.columns[${j}].id`, entity);
      seen.add(c.id);
    });
    const rows = q.constraints?.maxRows;
    if (rows !== undefined && (!Number.isInteger(rows) || rows < 1 || rows > MAX_ROWS)) {
      ctx.report('table-columns', `${label} allows ${String(rows)} rows. The row limit must be a whole number from 1 to ${MAX_ROWS}.`, `${path}.constraints.maxRows`, entity);
    }
  });
}

function lintAiTasks(ctx: LintContext, doorViewIds: Set<string>, doorViewDomains: Map<string, Set<string>>): void {
  ctx.def.aiTasks.forEach((t, i) => {
    const path = `aiTasks[${i}]`;
    const entity = { kind: 'AI task', id: String(t.kind) };
    if (t.documentKindIds !== undefined && t.kind !== 'domainScore') {
      ctx.report('ai-documents-not-scoring', `The AI task "${t.kind}" lists documents it may read, but only domain scoring reads documents. Remove the document list.`, `${path}.documentKindIds`, entity);
    }
    if (t.kind === 'doorDraft') {
      if (!t.domains || t.domains.length !== 1) {
        ctx.report('ai-door-draft-domain', 'The AI drafting task must name exactly one IT domain. Pick one IT domain for it.', `${path}.domains`, entity);
      } else if (!t.targetViewId || !doorViewIds.has(t.targetViewId) || !doorViewDomains.get(t.targetViewId)?.has(t.domains[0]!)) {
        ctx.report('ai-door-draft-domain', `The AI drafting task must write into an IT domain view of IT domain "${t.domains[0]}". Pick a view used by one of that IT domain's requirements.`, `${path}.targetViewId`, entity);
      }
    }
  });
}

/** template-empty lives with the requirements loop; kept separate for readability. */
export function lintTemplates(ctx: LintContext): void {
  (ctx.def.doorRequirements ?? []).forEach((r, i) => {
    if (r.kind !== 'producedDocument') return;
    const entity = { kind: 'door requirement', id: r.id };
    if (r.template.sections.length === 0) {
      ctx.report('template-empty', `The document template for "${r.label}" has no sections. Add at least one section.`, `doorRequirements[${i}].template.sections`, entity);
    }
    r.template.sections.forEach((s, j) => {
      if (s.sources.length === 0) {
        ctx.report('template-empty', `Section "${s.heading}" of the template for "${r.label}" has no content. Add a source or remove the section.`, `doorRequirements[${i}].template.sections[${j}].sources`, entity);
      }
    });
  });
}
