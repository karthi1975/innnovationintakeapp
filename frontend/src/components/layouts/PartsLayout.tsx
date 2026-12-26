/**
 * PartsLayout: a `paged` form whose view names its pages (ARCH-all-screens, screen 6). The heading is the name of the part, with "Part 2 of 5"
 * and the request's title under it; then the list of parts, the questions of this part, and the foot: Continue, Back, Finish later.
 * Behaviour is `usePagedForm`; what belongs to the request comes from `FormPageContext`.
 *
 * Continue with gaps says how many questions still need an answer, says it again at each of them, and puts the cursor in the first.
 * The foot stays at the bottom of the window where there is room for it (wide and tall); a box that gets the cursor is always scrolled clear
 * of it. On a smaller window or with a large zoom the foot is simply the end of the page.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ErrorCircle16Filled } from '@fluentui/react-icons';
import type { PagedLayout as PagedLayoutSpec, Question } from '@intake/shared/definitions/types';
import { cloneElement, isValidElement, useContext, type ReactNode, type Ref } from 'react';
import { statusTint } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppButton } from '../common/index.ts';
import { FieldEmphasisContext, HelpAsIconContext } from '../fields/AppFieldFrame.tsx';
import { PhiStatement, PhiStatementContext } from '../fields/PhiCaption.tsx';
import { usePageTitle } from '../layout/usePageTitle.ts';
import type { LayoutContext } from '../renderer/types.ts';
import { useCheckChanges } from '../routing/checkChangesContext.ts';
import { AppPartsList, type FormPart } from './AppPartsList.tsx';
import { CheckPage } from './CheckPage.tsx';
import { clearOfFootStyle, useClearOfFoot } from './clearOfFoot.ts';
import { gapsLine } from './gapsLine.ts';
import { PartsCheck } from './PartsCheck.tsx';
import { PartsFoot } from './PartsFoot.tsx';
import { FormPageContext, type FormPage } from './FormPageContext.ts';
import { usePagedForm, type PagedForm } from './usePagedForm.ts';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    [media.wide]: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: `calc(${density.gap.page} * 2)` },
  },
  // The heading and the foot span the page, over and under the list and the part.
  whole: { [media.wide]: { flexBasis: '100%' } },
  top: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, minWidth: 0 },
  title: { ...textStyle.pageTitle, outlineStyle: 'none', scrollMarginTop: density.stickyTop },
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.inline, rowGap: density.gap.tight, color: text.muted, minWidth: 0 },
  words: { minWidth: 0, overflowWrap: 'anywhere' },
  parts: { [media.wide]: { width: density.width.outline, flexShrink: 0 } },
  // At most 640 wide (four label columns), and beside the list only where both fit: they do not in a preview's narrow column.
  column: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
    maxWidth: `calc(${density.width.term} * 4)`,
    [media.wide]: { flexGrow: 1, flexBasis: density.width.side },
    ...clearOfFootStyle,
  },
  part: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    outlineStyle: 'none',
  },
  note: { margin: 0, color: tokens.colorNeutralForeground2 },
  gaps: { ...textStyle.labelDense, display: 'flex', alignItems: 'center', columnGap: density.gap.tight, margin: 0, color: statusTint.danger.foreground },
});

const HERE = 'Answer this question to continue.';

/** The heading of the page, and the name of the browser tab: the part's name, never the words a person typed. */
function Heading({ page, form, name, titleRef }: { page: FormPage; form: PagedForm; name: string; titleRef: Ref<HTMLHeadingElement> }) {
  const styles = useStyles();
  usePageTitle(name);
  return (
    <div className={mergeClasses(styles.whole, styles.top)}>
      <h1 ref={titleRef} tabIndex={-1} className={styles.title}>
        {name}
      </h1>
      <div className={styles.line}>
        <span className={styles.words}>{`${form.review ? '' : `Part ${form.idx + 1} of ${form.total} · `}${page.requestTitle}`}</span>
        {page.badge}
      </div>
      <div className={styles.line}>{page.status}</div>
      {page.problems}
    </div>
  );
}

export function PartsLayout({ ctx, layout }: { ctx: LayoutContext; layout: PagedLayoutSpec }) {
  const styles = useStyles();
  const page = useContext(FormPageContext);
  const { form, pageRef, headingRef, titleRef } = usePagedForm(ctx, layout);
  const { idx, total, review, chunk, note, missing } = form;
  const parts: FormPart[] = form.steps.map(({ id, name, state, needsAttention }, i) =>
    i < total ? { id, label: name, state, needsAttention } : { id, label: 'Check and send', state, uncounted: true },
  );
  const name = parts[idx]?.label ?? '';
  const gaps = gapsLine(form.shownErrors.map((e) => ({ reason: missing.find((m) => m.questionId === e.questionId)?.reason })));
  const changes = useCheckChanges();
  const clear = useClearOfFoot();

  /** At the question itself the name is already there, so the sentence does not repeat it. */
  const question = (q: Question): ReactNode => {
    const drawn = ctx.renderQuestion(q);
    const blank = missing.find((m) => m.questionId === q.id && m.reason === 'unanswered');
    return blank && isValidElement<{ error?: string }>(drawn) && drawn.props.error === blank.message ? cloneElement(drawn, { error: HERE }) : drawn;
  };

  return (
    <div className={styles.root}>
      {page ? <Heading page={page} form={form} name={name} titleRef={titleRef} /> : null}
      <div className={styles.parts}>
        <AppPartsList parts={parts} onSelect={form.jump} />
      </div>
      {review && changes ? (
        <HelpAsIconContext.Provider value>
          <PartsCheck ctx={ctx} form={form} page={page} changes={changes} />
        </HelpAsIconContext.Provider>
      ) : (
        <div className={styles.column} {...clear}>
          {page?.intro}
          <HelpAsIconContext.Provider value>
            {review ? (
              <>
                {form.holding ? <span role="status">Saving before moving on…</span> : null}
                <CheckPage ctx={ctx} form={form} headingRef={headingRef} />
              </>
            ) : (
              <PhiStatementContext.Provider value={form.statement ? form.statementId : null}>
                <div ref={pageRef} tabIndex={-1} role="group" aria-label={`Part ${idx + 1} of ${total}: ${name}`} className={styles.part} onKeyDownCapture={form.onEnter}>
                  {note ? <p className={styles.note}>{note}</p> : null}
                  {form.statement ? <PhiStatement id={form.statementId} /> : null}
                  {gaps ? (
                    <p role="alert" className={styles.gaps}>
                      <ErrorCircle16Filled aria-hidden />
                      {gaps}
                    </p>
                  ) : null}
                  <FieldEmphasisContext.Provider value={chunk.length === 1 ? 'prominent' : 'normal'}>
                    {chunk.map((q) => (
                      <div key={q.id}>{question(q)}</div>
                    ))}
                  </FieldEmphasisContext.Provider>
                </div>
              </PhiStatementContext.Provider>
            )}
          </HelpAsIconContext.Provider>
          {ctx.notice}
          {page?.sendNotice}
          {page?.after}
        </div>
      )}
      {review ? null : (
        <PartsFoot page={page} busy={form.holding} stayed={form.stayed} onBack={idx > 0 ? form.back : undefined} onSaveForLater={ctx.onSaveForLater}>
          <AppButton variant="primary" disabledFocusable={form.holding} onClick={form.onContinue}>
            {form.holding ? 'Saving before moving on…' : form.returnToCheck ? 'Back to check your answers' : 'Continue'}
          </AppButton>
        </PartsFoot>
      )}
    </div>
  );
}
