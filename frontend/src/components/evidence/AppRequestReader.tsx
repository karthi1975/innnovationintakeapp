/**
 * AppRequestReader: the request, read-only, with the requester's words marked (ARCH-evidence-desk ADR-E3, ADR-E4, ADR-E5).
 *
 *   <AppRequestReader groups={[{ id, title, questions }]} answers={answers} titleFor={readerTitle} heading="The request" />
 *
 * Inside an `EvidenceProvider` and a `RequestTextProvider` (fed by `requestAnswers`), one press on a claim's "Show in the request" does,
 * in two panes (`mediaQuery.desk`), exactly this and nothing else:
 *   1. opens the group that holds the answer, if the person had folded it;
 *   2. marks the words (a native `<mark>`; the whole answer when only the whole answer can be marked);
 *   3. moves the nearest scroll box above it (never the window), only when the MARKED WORDS are not in clear view, so an answer taller
 *      than the pane still brings its words into sight (for 'whole', the top of the answer);
 *   4. says one polite line: Marked in the request, under "<question>", then up to 300 characters around the words.
 * Pressing again, also on the same claim, does 1 to 4 again (`show()` makes a new value each press). Focus never leaves the button.
 * The mark is worked out on every render, so a re-read that changes the text never leaves a stale mark, and never moves or speaks again.
 * Escape, dismissing the claim, or showing another claim clears the mark and the line. In one column nothing here marks or moves: the
 * claim opens the words under its own button, and this part is only the request, folded.
 *
 * Groups: open in two panes, folded in one column (a fold line "Title (n)"). `titleFor` renames a page ("Your request" is "The request"
 * to a reviewer). A single group named like the region around the reader (`heading`) is not named again: the region's own heading is
 * enough, so its line reads "Answers (n)" and is not drawn at all in two panes. A group nobody answered is not drawn.
 * No text box lives here.
 */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { isAnswered } from '@intake/shared/engine/answers/index';
import { useEffect, useMemo, useRef } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { density, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { text as textColour } from '../../theme/semantic.ts';
import { AppDisclosure } from '../common/AppDisclosure.tsx';
import { AppAnswerList } from '../reviewer/AppAnswerList.tsx';
import { useEvidence } from './EvidenceContext.tsx';
import { scrollPaneTo, scrollParent } from './paneScroll.ts';
import { contextAround } from './requestText.ts';
import { useRequestText } from './RequestTextContext.tsx';

export interface RequestGroup {
  id: string;
  /** The page's name as stored ("Your request"). Passed through `titleFor`. */
  title: string;
  questions: readonly Question[];
}

export interface AppRequestReaderProps {
  groups: readonly RequestGroup[];
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  /** Renames a group for this reader. Default: as stored. */
  titleFor?: ((title: string) => string) | undefined;
  /** The name of the region the reader sits in ("The request"). A single group with this name is not named a second time. */
  heading?: string | undefined;
  /** Said when nothing is answered. */
  empty?: string | undefined;
  /** Opt in: short question names (see `AppAnswerList`). Absent: the full questions, as always. */
  short?: boolean | undefined;
  /** Opt in: short answers sit beside their question (see `AppAnswerList`). */
  pairs?: boolean | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, minWidth: 0 },
  empty: { ...textStyle.body, color: textColour.muted },
  live: { ...visuallyHidden },
});

/** Delay before the line is set, so a line equal to the last one is still announced. */
const ANNOUNCE_DELAY_MS = 30;

export function AppRequestReader({ groups, answers, titleFor, heading, empty = 'Nothing has been answered yet.', short, pairs }: AppRequestReaderProps) {
  const styles = useStyles();
  const twoPanes = useMediaQuery(mediaQuery.desk);
  const evidence = useEvidence();
  const requestText = useRequestText();
  const rootRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLParagraphElement>(null);
  const latest = useRef(requestText);
  useEffect(() => {
    latest.current = requestText;
  });

  const active = twoPanes ? (evidence?.active ?? null) : null;
  const place = useMemo(() => (active === null || requestText === null ? null : requestText.locate(active)), [active, requestText]);
  const marked = place !== null && place.kind === 'here' ? { questionId: place.questionId, text: place.text, range: place.range } : null;

  // A change of layout ends what was shown: the words are then shown by the claim itself, or not at all.
  const clear = evidence?.clear;
  useEffect(() => {
    clear?.();
  }, [twoPanes, clear]);

  // One press: open, move, say. Keyed on the shown value itself (a new object per press), never on the text, so a re-read stays quiet.
  useEffect(() => {
    const live = liveRef.current;
    if (live) live.textContent = '';
    const root = rootRef.current;
    if (active === null || root === null) return undefined;
    const found = latest.current?.locate(active);
    if (found === undefined || found.kind !== 'here') return undefined;
    const row = Array.from(root.querySelectorAll<HTMLElement>('[data-question-id]')).find((el) => el.dataset['questionId'] === found.questionId);
    if (row === undefined) return undefined;
    for (let node = row.parentElement; node !== null && node !== root; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement && !node.open) node.open = true;
    }
    // What was just opened must be laid out before anything is measured.
    void row.offsetHeight;
    const words = found.range === 'whole' ? null : row.querySelector('mark');
    if (found.range !== 'whole' && words === null) return undefined;
    const pane = scrollParent(row);
    const stop = pane === null ? undefined : scrollPaneTo(pane, words ?? row);
    const timer = setTimeout(() => {
      if (live) live.textContent = `Marked in the request, under \u201C${found.label}\u201D. ${contextAround(found.text, found.range)}`;
    }, ANNOUNCE_DELAY_MS);
    return () => {
      stop?.();
      clearTimeout(timer);
    };
  }, [active]);

  const shown = groups.map((g) => ({ group: g, count: g.questions.filter((q) => isAnswered(answers[q.id])).length })).filter((g) => g.count > 0);
  const single = shown.length === 1 && heading !== undefined && (titleFor ?? ((t: string) => t))((shown[0] as (typeof shown)[number]).group.title) === heading;

  return (
    <div className={styles.root} ref={rootRef}>
      {shown.length === 0 ? <span className={styles.empty}>{empty}</span> : null}
      {shown.map(({ group, count }) => (
        <AppDisclosure
          key={`${group.id}:${twoPanes ? 'two' : 'one'}`}
          title={single ? 'Answers' : titleFor ? titleFor(group.title) : group.title}
          count={count}
          quiet={twoPanes}
          bare={twoPanes && single}
          defaultOpen={twoPanes}
        >
          <AppAnswerList
            questions={group.questions}
            answers={answers}
            short={short}
            pairs={pairs}
            marked={marked !== null && group.questions.some((q) => q.id === marked.questionId) ? marked : null}
          />
        </AppDisclosure>
      ))}
      <p ref={liveRef} className={styles.live} role="status" aria-live="polite" />
    </div>
  );
}
