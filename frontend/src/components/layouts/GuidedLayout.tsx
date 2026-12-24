/**
 * `GuidedLayout`: the one-screen AI intake's list of questions (ARCH-guided-ai-intake 5). It is passed to
 * `AppFormRenderer` as its `layout` prop, so it is not a registry kind. It arranges the visible questions in the
 * guide's order (`guide.ts`), names the Next one in a guide line with "Go to next question", and folds answered
 * questions to one line at settle points only: when the page opens, when the page raises `settleKey` (a draft or
 * Accept all finished) and on Go to next question. A settle that comes while the cursor is in the list waits
 * until it leaves. Typing, Use, Edit, Dismiss and choosing never fold, reorder, open help or move focus.
 * Every question is drawn by `ctx.renderQuestion`, so a field looks the same here as in Form mode.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { Question } from '@intake/shared/definitions/types';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { density, media, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { pad } from '../common/styles.ts';
import { HelpOpenContext } from '../fields/AppFieldFrame.tsx';
import type { CheckRow, LayoutContext } from '../renderer/types.ts';
import { AppFoldedAnswer } from './AppFoldedAnswer.tsx';
import { buildGuide, canFold, settleFolds, unfold, type Facts } from './guide.ts';

/** State only the guided list uses, kept out of `LayoutContext` (ISP). The page raises `settleKey` when a draft or Accept all finishes. */
export interface GuidedLayoutState {
  settleKey: number;
  /**
   * The page asks for one question to be open with the cursor in it (after "Edit" on a suggestion, which puts words in the box
   * for the person to change): a folded answer is unfolded first. Raise `n` to ask again for the same question.
   */
  /** `from` is what had the cursor when it was asked: if the person has put it somewhere else since, it is left there. */
  openRequest?: { id: string; n: number; from?: Element | null } | undefined;
}
export const GuidedLayoutContext = createContext<GuidedLayoutState>({ settleKey: 0 });

export const ALL_ANSWERED_TEXT = 'Every question is answered. Check and send when you are ready.';

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  // Sticky at the top of the scrolling list only where there are two panes; in one column nothing sticks.
  guide: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    // One gap both ways, so the sentence and the button are the same distance apart side by side and when the button wraps.
    columnGap: density.gap.field,
    rowGap: density.gap.field,
    backgroundColor: tokens.colorNeutralBackground1,
    ...pad(density.gap.inline, '0'),
    [media.twoPane]: { position: 'sticky', top: 0, zIndex: 1 },
  },
  guideText: { margin: 0, fontWeight: tokens.fontWeightSemibold, overflowWrap: 'anywhere' },
  list: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  // Every item has the same bar width and padding, so marking Next changes no height (and nothing moves).
  item: {
    minWidth: 0,
    borderLeftStyle: 'solid',
    borderLeftWidth: density.size.rule,
    borderLeftColor: 'transparent',
    ...pad(density.gap.tight, density.gap.inline),
  },
  next: { borderLeftColor: tokens.colorBrandForeground1, backgroundColor: tokens.colorBrandBackground2 },
  live: { ...visuallyHidden },
});

interface Pending {
  id: string;
  n: number;
  from?: Element | null | undefined;
}

function GuidedBody({ ctx }: { ctx: LayoutContext }) {
  const styles = useStyles();
  const { settleKey, openRequest } = useContext(GuidedLayoutContext);
  const listRef = useRef<HTMLDivElement>(null);

  // Facts from what the renderer already knows: a question the view still needs is in `missing()`.
  const missingIds = new Set(ctx.missing().map((m) => m.questionId));
  const rows = new Map<string, CheckRow>(ctx.checkRows.map((r) => [r.questionId, r] as const));
  const facts: Record<string, Facts> = {};
  for (const q of ctx.questions) {
    const row = rows.get(q.id);
    const answered = row?.answered === true;
    const missing = missingIds.has(q.id);
    facts[q.id] = { answered, suggestion: row?.hasSuggestion === true, required: missing && !answered, invalid: missing && answered };
  }
  const guide = buildGuide(ctx.questions, facts);
  const guideRef = useRef(guide);
  useEffect(() => {
    guideRef.current = guide;
  });

  // R5: the page opening is a settle point.
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => settleFolds(new Set(), guide, { cursorInList: false }));
  const [helpFor, setHelpFor] = useState<string | undefined>(undefined);
  const [focusReq, setFocusReq] = useState<Pending | undefined>(undefined);
  const [announce, setAnnounce] = useState('');
  const [wasDone, setWasDone] = useState(guide.allDone);
  const pendingSettle = useRef(false);

  const cursorInList = (): boolean => {
    const el = listRef.current;
    return el !== null && el.contains(document.activeElement);
  };
  const settle = (): void => {
    pendingSettle.current = false;
    setFolded((cur) => settleFolds(cur, guideRef.current, { cursorInList: false }));
  };

  // A draft or Accept all finished: settle now, or when the cursor leaves the list.
  const lastKey = useRef(settleKey);
  useEffect(() => {
    if (lastKey.current === settleKey) return;
    lastKey.current = settleKey;
    if (cursorInList()) pendingSettle.current = true;
    else settle();
  }, [settleKey]);

  // The page asked for a question to be open and focused: unfold it and move the cursor there (never folds it again until the next settle).
  const lastOpen = useRef(openRequest?.n);
  useEffect(() => {
    if (!openRequest || lastOpen.current === openRequest.n) return;
    lastOpen.current = openRequest.n;
    setFolded((cur) => unfold(cur, openRequest.id));
    setFocusReq((r) => ({ id: openRequest.id, n: (r?.n ?? 0) + 1, from: openRequest.from }));
  }, [openRequest]);

  const onBlur = (e: FocusEvent<HTMLDivElement>): void => {
    if (!pendingSettle.current) return;
    const to = e.relatedTarget;
    if (to instanceof Node && e.currentTarget.contains(to)) return;
    settle();
  };

  // Focus moves only after Go to next question or Change, once the new state is on screen.
  useEffect(() => {
    if (!focusReq) return;
    const now = document.activeElement;
    // Asked from a button that is gone by now: the cursor is on the page body. Anywhere else, the person moved it and it stays.
    if (focusReq.from !== undefined && now !== focusReq.from && now !== document.body && now !== null) return;
    ctx.focusQuestion(focusReq.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusReq]);

  // "Every question is answered" is announced when it becomes true, never on mount.
  if (wasDone !== guide.allDone) {
    setWasDone(guide.allDone);
    setAnnounce(guide.allDone ? ALL_ANSWERED_TEXT : '');
  }

  const nextItem = guide.items.find((i) => i.id === guide.nextId);
  const goToNext = (): void => {
    if (!nextItem) return;
    pendingSettle.current = false;
    setFolded((cur) => settleFolds(cur, guideRef.current, { cursorInList: cursorInList(), goToNext: true }));
    setHelpFor(nextItem.id);
    setFocusReq((r) => ({ id: nextItem.id, n: (r?.n ?? 0) + 1 }));
  };
  const change = (id: string): void => {
    setFolded((cur) => unfold(cur, id));
    setFocusReq((r) => ({ id, n: (r?.n ?? 0) + 1 }));
  };

  const guideText = useMemo(() => {
    if (!nextItem) return guide.allDone ? ALL_ANSWERED_TEXT : '';
    return `Next: ${nextItem.question.label}${nextItem.status === 'toCheck' ? ' (AI suggestion to check)' : ''}`;
  }, [nextItem, guide.allDone]);

  const shortName = (q: Question): string => q.shortLabel ?? q.label;

  return (
    <div className={styles.root}>
      <div className={styles.guide}>
        {guideText ? <p className={styles.guideText}>{guideText}</p> : null}
        {nextItem ? (
          <AppButton variant="secondary" onClick={goToNext}>
            Go to next question
          </AppButton>
        ) : null}
      </div>
      <div ref={listRef} className={styles.list} onBlur={onBlur}>
        {guide.items.map((item) => {
          const row = rows.get(item.id);
          const isNext = item.id === guide.nextId;
          // A folded question that is no longer foldable (the person emptied it) is shown open, whatever the set says.
          const isFolded = folded.has(item.id) && canFold(item.status);
          return (
            <div key={item.id} className={mergeClasses(styles.item, isNext && styles.next)} aria-current={isNext ? 'step' : undefined}>
              {isFolded ? (
                <AppFoldedAnswer
                  questionId={item.id}
                  name={shortName(item.question)}
                  answer={row?.display ?? ''}
                  provenance={row?.note}
                  onChange={() => change(item.id)}
                />
              ) : (
                <HelpOpenContext.Provider value={helpFor === item.id}>{ctx.renderQuestion(item.question)}</HelpOpenContext.Provider>
              )}
            </div>
          );
        })}
      </div>
      {ctx.notice}
      <div role="status" aria-live="polite" className={styles.live}>
        {announce}
      </div>
    </div>
  );
}

export function GuidedLayout({ ctx }: { ctx: LayoutContext }) {
  return <GuidedBody ctx={ctx} />;
}
