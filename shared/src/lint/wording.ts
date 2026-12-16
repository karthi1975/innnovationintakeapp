import type { LintContext } from './context.ts';

/** Looks like a schema id: no spaces and either a separator or camelCase. */
export function looksLikeId(label: string): boolean {
  const t = label.trim();
  if (t === '' || /\s/.test(t)) return false;
  return /[._]/.test(t) || /[a-z][A-Z]/.test(t) || /^[a-z0-9]+(-[a-z0-9]+)+$/.test(t);
}

/** The longest short label the step bar can show, and the longest full label that needs none. */
export const SHORT_LABEL_MAX = 24;
export const LABEL_FITS_STEP_BAR = 28;

/** Questions that sit alone on their page in a paged view, where the step bar names the page after the question. */
function aloneOnAPage(ctx: LintContext): Set<string> {
  const alone = new Set<string>();
  for (const v of ctx.def.views) {
    if (v.layout.kind !== 'paged') continue;
    const groupSize = new Map<string, number>();
    if (v.layout.chunkBy === 'pageGroup') {
      for (const id of v.questionIds) {
        const g = ctx.questions.get(id)?.pageGroup;
        if (g !== undefined) groupSize.set(g, (groupSize.get(g) ?? 0) + 1);
      }
    }
    for (const id of v.questionIds) {
      const g = v.layout.chunkBy === 'pageGroup' ? ctx.questions.get(id)?.pageGroup : undefined;
      if (g === undefined || groupSize.get(g) === 1) alone.add(id);
    }
  }
  return alone;
}

/** The keys of `pageLabels` and `pageNotes` must be page groups of the view, or the text would never show. */
function lintPageText(ctx: LintContext): void {
  ctx.def.views.forEach((v, i) => {
    if (v.layout.kind !== 'paged') return;
    const groups = new Set<string>();
    for (const id of v.questionIds) {
      const g = ctx.questions.get(id)?.pageGroup;
      if (g !== undefined) groups.add(g);
    }
    for (const field of ['pageLabels', 'pageNotes'] as const) {
      for (const key of Object.keys(v.layout[field] ?? {})) {
        if (!groups.has(key)) ctx.report('page-text-unknown-group', `View ${v.id} has a ${field} entry for "${key}", but none of its questions is in the page group "${key}".`, `views[${i}].layout.${field}.${key}`, { kind: 'view', id: v.id });
      }
    }
  });
}

export function lintWording(ctx: LintContext): void {
  lintPageText(ctx);
  const alone = aloneOnAPage(ctx);
  ctx.def.questions.forEach((q, i) => {
    const entity = { kind: 'question', id: q.id };
    if (q.shortLabel !== undefined && q.shortLabel.length > SHORT_LABEL_MAX) {
      ctx.report('short-label-too-long', `The short label "${q.shortLabel}" of question ${q.id} has ${q.shortLabel.length} characters. The step bar shows at most ${SHORT_LABEL_MAX}.`, `questions[${i}].shortLabel`, entity);
    }
    if (q.shortLabel === undefined && alone.has(q.id) && q.label.length > LABEL_FITS_STEP_BAR) {
      ctx.report('short-label-missing', `${ctx.describeQuestion(q.id)} is on a page of its own and its label is long. Add a short label of up to ${SHORT_LABEL_MAX} characters for the step bar.`, `questions[${i}].shortLabel`, entity);
    }
    if (looksLikeId(q.label)) {
      ctx.report('id-like-label', `The label "${q.label}" of question ${q.id} looks like a technical id. Write it as a question or phrase a person would read.`, `questions[${i}].label`, entity);
    }
    if (!ctx.inView.has(q.id) && !q.required) {
      ctx.report('question-not-in-view', `${ctx.describeQuestion(q.id)} is in no view, so nobody can answer it. Add it to a view or remove it.`, `questions[${i}]`, entity);
    }
  });
  ctx.def.sections.forEach((s, i) => {
    if (looksLikeId(s.title)) ctx.report('id-like-label', `The section title "${s.title}" looks like a technical id.`, `sections[${i}].title`, { kind: 'section', id: s.id });
  });
}
