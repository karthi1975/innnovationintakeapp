/**
 * `sectioned`: every section on one page with an outline on the side (DESIGN-intake-ux 3.B). The staff
 * layout (D-22). The outline shows each section's completeness in words. Questions are shown in runs
 * of at most `chunkSize` so a long section reads as small groups. The field controls are the same
 * ones `paged` uses.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { QuestionId, SectionedLayout as SectionedLayoutSpec } from '@intake/shared/definitions/types';
import { useEffect, useId, useRef, useState } from 'react';
import { AppButton } from '../common/index.ts';
import { hasFreeText, PhiStatement, PhiStatementContext } from '../fields/PhiCaption.tsx';
import { border, pad, radius } from '../common/styles.ts';
import { density, media, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppErrorSummary } from '../renderer/AppErrorSummary.tsx';
import type { LayoutContext } from '../renderer/types.ts';
import { runsOf, sectionGroups } from './chunking.ts';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
  },
  frame: {
    display: 'grid',
    gridTemplateColumns: `${density.width.outline} minmax(0, 1fr)`,
    columnGap: density.gap.page,
    alignItems: 'start',
    [media.narrow]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  // The questions alone, when another screen supplies the outline, the actions and the reminder (the AI page).
  frameEmbedded: { gridTemplateColumns: 'minmax(0, 1fr)' },
  // Sticky under the product header and the mock banner while the questions scroll.
  outline: {
    position: 'sticky',
    top: density.stickyTop,
    maxHeight: `calc(100vh - ${density.stickyTop} - ${density.gap.section})`,
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    [media.narrow]: { position: 'static', maxHeight: 'none' },
  },
  outlineTitle: {
    ...textStyle.small,
    margin: 0,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground2,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  outlineList: {
    listStyleType: 'none',
    margin: 0,
    ...pad('0', '0'),
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
  },
  // Each outline item is one left-aligned click target: name, status word, then the count.
  outlineItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'flex-start',
    rowGap: tokens.spacingVerticalXXS,
    width: '100%',
    height: 'auto',
    minHeight: density.size.row,
    textAlign: 'left',
    letterSpacing: 'normal',
    color: tokens.colorNeutralForeground1,
    ...pad(density.pad.rowV, density.pad.rowH),
    borderLeftWidth: density.size.rule,
    borderLeftColor: 'transparent',
    ...radius(tokens.borderRadiusMedium),
    ':hover': {
      backgroundColor: tokens.colorNeutralBackground1Hover,
      color: tokens.colorNeutralForeground1,
    },
  },
  // The current section: a solid bar, a white surface and bold text; the item also says "You are here".
  outlineCurrent: {
    borderLeftColor: tokens.colorBrandForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  outlineName: { ...textStyle.labelDense },
  outlineNameCurrent: { fontWeight: tokens.fontWeightBold },
  outlineStatusWord: {
    ...textStyle.small,
    fontWeight: tokens.fontWeightSemibold,
  },
  outlineStatus: {
    ...textStyle.small,
    display: 'block',
    fontWeight: tokens.fontWeightRegular,
    color: tokens.colorNeutralForeground2,
  },
  main: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
  },
  sectionTitle: {
    ...textStyle.heading,
    outlineStyle: 'none',
  },
  // The first title of a plain form: still the section's name, not drawn (the page above already says where the person is).
  titleUnseen: visuallyHidden,
  chunk: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
  },
  comfortable: { rowGap: density.gap.section },
  compact: { rowGap: density.gap.field },
  statement: {
    ...border(tokens.colorNeutralStroke2),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
  },
  context: { ...textStyle.body },
  contextRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 2fr)',
    columnGap: density.gap.section,
    ...pad(density.gap.tight, '0'),
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.field,
  },
});

/** The status in a word, so progress never depends on colour or on reading the count. */
export function sectionStatusWord(s: { answered: number; total: number }): 'Not started' | 'In progress' | 'Complete' {
  if (s.answered === 0) return 'Not started';
  return s.answered >= s.total ? 'Complete' : 'In progress';
}

function SectionedBody({ ctx, layout }: { ctx: LayoutContext; layout: SectionedLayoutSpec }) {
  const styles = useStyles();
  const uid = useId();
  const groups = sectionGroups(ctx.questions, ctx.sections);
  const [summaryIds, setSummaryIds] = useState<readonly QuestionId[] | null>(null);
  const [bump, setBump] = useState(0);
  const summaryRef = useRef<HTMLDivElement>(null);
  const freeText = hasFreeText(ctx.questions);
  const [currentId, setCurrentId] = useState<string | undefined>(undefined);
  const statementId = `${uid}-phi-statement`;
  // Beside another screen's own headings, the section titles sit one level lower.
  const Heading = ctx.embedded ? 'h3' : 'h2';
  const gap = layout.density === 'compact' ? styles.compact : styles.comfortable;

  useEffect(() => {
    if (bump > 0) summaryRef.current?.focus();
  }, [bump]);

  const secId = (id: string): string => `${uid}-sec-${id}`;
  const activeId = currentId ?? groups[0]?.section.id;
  const sectionKey = groups.map((g) => g.section.id).join('|');

  // Follow the scroll: the current section is the last one whose heading has passed the top.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = groups.find((g) => seen.get(`${secId(g.section.id)}-wrap`));
        if (first) setCurrentId(first.section.id);
      },
      { rootMargin: `-${density.scrollTop} 0px -60% 0px` },
    );
    for (const g of groups) {
      const el = document.getElementById(`${secId(g.section.id)}-wrap`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionKey]);

  const jump = (id: string): void => {
    setCurrentId(id);
    const el = document.getElementById(secId(id));
    el?.scrollIntoView?.({ block: 'start' });
    el?.focus();
  };

  const finish = (): void => {
    const ids = ctx.questions.map((q) => q.id);
    const errors = ctx.attempt(ids);
    if (errors.length > 0) {
      setSummaryIds(ids);
      setBump((b) => b + 1);
      return;
    }
    ctx.onSubmit?.();
  };

  const shownErrors = summaryIds ? ctx.errorsFor(summaryIds) : [];

  const main = (
    <div className={mergeClasses(styles.main, gap)}>
      {groups.map(({ section, questions }, index) => {
        const runs = runsOf(questions, layout.chunkSize);
        return (
          <section
            key={section.id}
            id={`${secId(section.id)}-wrap`}
            className={mergeClasses(styles.section, gap)}
            aria-labelledby={`${secId(section.id)}-title`}
          >
            <Heading id={secId(section.id)} tabIndex={-1} className={mergeClasses(styles.sectionTitle, ctx.plain && index === 0 && styles.titleUnseen)}>
              <span id={`${secId(section.id)}-title`}>{section.title}</span>
            </Heading>
            {section.intro && !ctx.plain ? <p style={{ margin: 0 }}>{section.intro}</p> : null}
            {runs.map((run, i) => (
              <div
                key={run[0]?.id ?? i}
                role={runs.length > 1 ? 'group' : undefined}
                aria-label={
                  runs.length > 1
                    ? `${section.title}, questions ${i * layout.chunkSize + 1} to ${i * layout.chunkSize + run.length} of ${questions.length}`
                    : undefined
                }
                className={mergeClasses(styles.chunk, gap)}
              >
                {run.map((q) => (
                  <div key={q.id}>{ctx.renderQuestion(q)}</div>
                ))}
              </div>
            ))}
          </section>
        );
      })}
      {ctx.notice}
      {ctx.onSubmit && !ctx.embedded ? (
        <div className={styles.actions}>
          <AppButton variant="primary" onClick={finish}>
            {ctx.submitLabel ?? 'Save and continue'}
          </AppButton>
          {ctx.onSaveForLater ? (
            <AppButton variant="ghost" onClick={ctx.onSaveForLater}>
              Save and finish later
            </AppButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  return (
    <div className={styles.root}>
      <AppErrorSummary ref={summaryRef} errors={shownErrors} onSelect={ctx.focusQuestion} />
      {ctx.phiWarning && freeText && !ctx.embedded ? <PhiStatement id={statementId} /> : null}
      {layout.context.includes('earlierAnswers') && ctx.contextRows.length > 0 ? (
        <details className={styles.context}>
          <summary>{`Earlier answers (${ctx.contextRows.length})`}</summary>
          <dl style={{ margin: 0 }}>
            {ctx.contextRows.map((r) => (
              <div key={r.questionId} className={styles.contextRow}>
                <dt>{r.label}</dt>
                <dd style={{ margin: 0 }}>{r.display}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      <div className={mergeClasses(styles.frame, ctx.embedded && styles.frameEmbedded)}>
        {ctx.embedded ? null : (
          <nav aria-label={`${ctx.view.title}: sections`} className={styles.outline}>
            <h2 className={styles.outlineTitle}>Sections</h2>
            <ol className={styles.outlineList}>
              {groups.map(({ section, questions }) => {
                const s = ctx.statusOf(questions.map((q) => q.id));
                const word = sectionStatusWord(s);
                const count = `${s.answered} of ${s.total} answered${s.requiredMissing > 0 ? `, ${s.requiredMissing} required to answer` : ''}`;
                const current = section.id === activeId;
                return (
                  <li key={section.id}>
                    <AppButton
                      variant="ghost"
                      className={mergeClasses(styles.outlineItem, current && styles.outlineCurrent)}
                      aria-current={current ? 'location' : undefined}
                      onClick={() => jump(section.id)}
                    >
                      <span className={mergeClasses(styles.outlineName, current && styles.outlineNameCurrent)}>{section.title}</span>
                      <span className={styles.outlineStatusWord}>{current ? `${word}. You are here` : word}</span>
                      <span className={styles.outlineStatus}>{count}</span>
                    </AppButton>
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
        {ctx.embedded ? main : <PhiStatementContext.Provider value={ctx.phiWarning && freeText ? statementId : null}>{main}</PhiStatementContext.Provider>}
      </div>
    </div>
  );
}

export function SectionedLayout({ ctx }: { ctx: LayoutContext }) {
  const layout = ctx.view.layout;
  return layout.kind === 'sectioned' ? <SectionedBody ctx={ctx} layout={layout} /> : null;
}
