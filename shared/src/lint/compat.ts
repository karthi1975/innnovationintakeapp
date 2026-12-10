import type { LintContext } from './context.ts';

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Compares against every earlier published version of the type (ARCH "Version compatibility"). */
export function lintCompatibility(ctx: LintContext): void {
  const reportedTypes = new Set<string>();
  const reportedOptions = new Set<string>();
  const previous = [...(ctx.opts.previousVersions ?? [])].sort((a, b) => b.version - a.version);
  for (const prev of previous) {
    for (const pq of prev.questions) {
      const q = ctx.questions.get(pq.id);
      if (!q) continue;
      const index = ctx.def.questions.indexOf(q);
      if (q.type !== pq.type && !reportedTypes.has(q.id)) {
        reportedTypes.add(q.id);
        ctx.report(
          'id-type-changed',
          `Question id "${q.id}" was a "${pq.type}" question in version ${prev.version} but is now "${q.type}". Answers already given would not fit. Give the new question a new id.`,
          `questions[${index}].type`,
          { kind: 'question', id: q.id },
        );
      }
      for (const po of pq.options ?? []) {
        const o = q.options?.find((x) => x.id === po.id);
        const key = `${q.id}/${po.id}`;
        if (o && norm(o.label) !== norm(po.label) && !reportedOptions.has(key)) {
          reportedOptions.add(key);
          ctx.report(
            'option-meaning-changed',
            `Option "${po.id}" of ${ctx.describeQuestion(q.id)} was labelled "${po.label}" in version ${prev.version} and is now "${o.label}". If the meaning changed, old answers will read differently; use a new option id.`,
            `questions[${index}].options`,
            { kind: 'question', id: q.id },
          );
        }
      }
    }
  }
}
