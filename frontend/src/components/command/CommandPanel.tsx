// The inside of the command bar: a combobox over a listbox (arrows, Enter, Escape, one tap), with words for loading, a failed read, an empty queue
// and "Nothing matches". The cursor stays in the box and the active entry is named by aria-activedescendant. What is typed lives here only.
// On a narrow or short screen it fills the screen: the box at the top, results in their own scroll, a Close button, kept above the keyboard.
import { DialogBody, DialogSurface, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, border as quiet, surface, text } from '../../theme/semantic.ts';
import { AppButton } from '../common/index.ts';
import { countWords, CUT_WORDS, GROUPS, showCommands, startOf, type Command, type Shown } from './commands.ts';
import type { AssignOutcome, CommandData } from './useCommandData.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { useVisibleHeight } from './useVisibleHeight.ts';

const CUT_LIST_WORDS = 'Only the oldest requests are listed here. Type a whole reference number to find any other.';
const COARSE = '@media (pointer: coarse)';
/** The size of a finger target by touch (44 x 44 CSS pixels). */
const FINGER = `calc(${tokens.spacingHorizontalXXL} + ${tokens.spacingHorizontalXXL} - ${tokens.spacingHorizontalXS})`;
/** A phone, or a window too short for a box and a list: the bar fills the screen, inside the safe areas, above the keyboard. Inline, so that nothing of the dialog's own sizing can win. */
const edgeOf = (side: 'top' | 'right' | 'bottom' | 'left'): string => `env(safe-area-inset-${side}, 0px)`;
const FULL = {
  margin: 0,
  width: '100vw',
  maxWidth: 'none',
  maxHeight: 'none',
  borderRadius: 0,
  paddingTop: edgeOf('top'),
  paddingRight: edgeOf('right'),
  paddingBottom: edgeOf('bottom'),
  paddingLeft: edgeOf('left'),
} as const;

const useStyles = makeStyles({
  surface: {
    padding: 0,
    marginBlockStart: tokens.spacingVerticalXXXL,
    marginBlockEnd: 'auto',
    width: density.width.command,
    maxWidth: `calc(100vw - ${tokens.spacingHorizontalXXL})`,
    maxHeight: [`calc(100vh - ${tokens.spacingVerticalXXXL} * 2)`, `calc(100dvh - ${tokens.spacingVerticalXXXL} * 2)`],
    overflow: 'hidden',
    boxSizing: 'border-box',
  },
  body: { display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%', maxHeight: 'inherit', padding: 0, ...textStyle.body, color: text.primary },
  top: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalS,
    paddingInlineEnd: tokens.spacingHorizontalS,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: quiet.quiet,
  },
  // 16 px or more, so a phone does not zoom in when the box is focused.
  input: {
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    boxSizing: 'border-box',
    flexGrow: 1,
    minWidth: 0,
    minHeight: density.size.row,
    paddingInline: tokens.spacingHorizontalL,
    border: 'none',
    color: text.primary,
    backgroundColor: surface.card,
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: action.quiet, outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})` },
    [COARSE]: { minHeight: FINGER },
  },
  close: { flexShrink: 0, [COARSE]: { minHeight: FINGER, minWidth: FINGER } },
  list: { overflowY: 'auto', overscrollBehavior: 'contain', minHeight: 0, flexGrow: 1, paddingBlock: tokens.spacingVerticalXS, paddingInline: tokens.spacingHorizontalS },
  group: { margin: 0, padding: 0 },
  groupTitle: { ...textStyle.small, color: text.muted, margin: 0, paddingBlock: tokens.spacingVerticalS, paddingInline: tokens.spacingHorizontalS },
  option: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: tokens.spacingHorizontalM,
    minHeight: density.size.control,
    boxSizing: 'border-box',
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    cursor: 'pointer',
    [COARSE]: { minHeight: FINGER },
  },
  active: { backgroundColor: surface.chosen, outlineWidth: tokens.strokeWidthThin, outlineStyle: 'solid', outlineColor: action.quiet },
  what: { minWidth: 0, overflowWrap: 'anywhere' },
  whatActive: { textDecorationLine: 'underline', textUnderlineOffset: tokens.spacingHorizontalXS },
  note: { ...textStyle.small, color: text.muted, textAlign: 'right', flexShrink: 0, maxWidth: '60%' },
  // A reference number is never broken at its hyphens; the reason after it may wrap between words.
  part: { whiteSpace: 'nowrap' },
  words: {
    ...textStyle.body,
    margin: 0,
    paddingBlock: tokens.spacingVerticalM,
    paddingInline: tokens.spacingHorizontalS,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalM,
    rowGap: tokens.spacingVerticalXS,
  },
  problem: { color: brand.bodyText, fontWeight: tokens.fontWeightSemibold },
  hidden: { ...visuallyHidden },
});

export interface CommandPanelProps {
  data: CommandData;
  commands: readonly Command[];
  /** The page behind the bar is a request's own. */
  onRequest?: boolean | undefined;
  /** What happened to the one write, or to a lookup that found nothing. */
  outcome: AssignOutcome | null;
  /** What is going on, said while it does ('Looking for …', 'Assigning…'); null when nothing. */
  working: string | null;
  onChoose: (command: Command) => void | Promise<void>;
  /** The words in the box changed: what was said, or is being asked, about the ones before is over. */
  onTyped: () => void;
  onClose: () => void;
}

export function CommandPanel({ data, commands, onRequest, outcome, working, onChoose, onTyped, onClose }: CommandPanelProps) {
  const styles = useStyles();
  const uid = useId();
  const [typed, setTyped] = useState('');
  // The entry the person chose, kept by what it is (its id), never by where it stands: a list read again may move it. 'first' is the one at the top
  // until the list is ready, when it is pinned by its id. null: nothing is active (after a choice, or when the chosen entry has gone).
  const [active, setActive] = useState<string | null>('first');
  // One choice at a time: a second Enter in the same tick, or while the first is on its way, sends nothing.
  const gate = useRef<Command | null>(null);
  // The row the finger or pointer went down on: it is the one a click means, even if the list slid under it meanwhile.
  const down = useRef<{ command: Command; timer: number } | null>(null);
  const small = useMediaQuery(mediaQuery.small);
  const visible = useVisibleHeight(small);
  const shown: Shown[] = useMemo(() => showCommands(commands, typed, data.state !== 'loading'), [commands, typed, data.state]);
  const flat = shown.flatMap((s) => s.items);
  const start = startOf(flat, typed, data.state === 'ready' && !data.cut, onRequest);
  const current = active === null ? undefined : active === 'first' ? start : flat.find((c) => c.id === active);
  const optionId = (c: Command): string => `${uid}-${c.id.replace(/\s/g, '_')}`;
  // Pinned or dropped as the list arrives (state adjusted while drawing, never after).
  if (active === 'first' && start) setActive(start.id);
  else if (active !== null && active !== 'first' && !flat.some((c) => c.id === active)) setActive(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current) listRef.current?.querySelector<HTMLElement>(`[id="${optionId(current)}"]`)?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the entry's id is its identity
  }, [current?.id]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (flat.length === 0) return;
      const at = current ? flat.indexOf(current) : e.key === 'ArrowDown' ? -1 : 0;
      setActive(flat[(at + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length]?.id ?? null);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // Not a held key, and not the Enter that accepts text from an input method.
      if (e.repeat || e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (current) void choose(current);
    }
  };
  const choose = async (c: Command): Promise<void> => {
    // Going to a page always works; a look-up or an assign on its way holds only the next look-up or assign.
    if (gate.current || (working !== null && c.does.kind !== 'go')) return;
    gate.current = c;
    try {
      await onChoose(c);
    } finally {
      if (gate.current === c) gate.current = null;
      // After a write nothing is active until the person moves or types (the next row would slide under the cursor).
      if (c.does.kind === 'assign') setActive(null);
    }
  };

  const cutShown = shown.some((s) => s.cut === true);
  const say =
    working ?? (outcome?.ok === true ? outcome.words : data.state === 'loading' ? 'Loading your requests' : `${countWords(flat.length, typed)}${cutShown ? `. ${CUT_WORDS}` : ''}`);
  return (
    <DialogSurface
      className={styles.surface}
      style={small ? { ...FULL, height: visible?.height ?? '100dvh', ...(visible ? { top: visible.top, bottom: 'auto' } : {}) } : undefined}
      aria-label="Find a request or page"
    >
      <DialogBody className={styles.body}>
        <div className={styles.top}>
          <input
            type="search"
            role="combobox"
            enterKeyHint="go"
            autoCapitalize="off"
            autoCorrect="off"
            aria-expanded="true"
            aria-controls={`${uid}-list`}
            aria-autocomplete="list"
            aria-activedescendant={current ? optionId(current) : undefined}
            aria-label="Find a request, go to a page, or do something now"
            placeholder="Find a request, a page or an action"
            autoComplete="off"
            spellCheck={false}
            value={typed}
            className={styles.input}
            onChange={(e) => {
              setTyped(e.target.value);
              setActive('first');
              // A look-up of the words before no longer holds the next choice; an assign on its way still does.
              if (gate.current?.does.kind === 'lookup') gate.current = null;
              onTyped();
            }}
            onKeyDown={onKey}
          />
          <AppButton variant="secondary" className={styles.close} onClick={onClose}>
            Close
          </AppButton>
        </div>
        <div className={styles.list} ref={listRef}>
          <div id={`${uid}-list`} role="listbox" aria-label="Results">
            {shown.map((s) => (
              <div key={s.group} role="group" aria-labelledby={`${uid}-g-${GROUPS.indexOf(s.group)}`} className={styles.group}>
                <p id={`${uid}-g-${GROUPS.indexOf(s.group)}`} className={styles.groupTitle}>
                  {s.group}
                </p>
                {s.items.map((c) => {
                  const on = c === current;
                  return (
                    <div
                      key={c.id}
                      id={optionId(c)}
                      role="option"
                      aria-selected={on}
                      className={mergeClasses(styles.option, on && styles.active)}
                      onPointerDown={() => {
                        if (down.current) window.clearTimeout(down.current.timer);
                        down.current = { command: c, timer: window.setTimeout(() => (down.current = null), 1500) };
                      }}
                      onClick={(e) => {
                        // A click with no press of its own (voice control, a key) means the row clicked.
                        const meant = e.detail === 0 ? c : (down.current?.command ?? c);
                        if (down.current) window.clearTimeout(down.current.timer);
                        down.current = null;
                        void choose(meant);
                      }}
                      onMouseMove={() => setActive(c.id)}
                    >
                      <span className={mergeClasses(styles.what, on && styles.whatActive)}>{c.label}</span>
                      {c.note ? (
                        <span className={styles.note}>
                          {c.note.split(' · ').map((part, i) => (
                            <span key={i} className={/^[A-Z]{2,4}-\d{4}-\d+$/.test(part) ? styles.part : undefined}>
                              {i > 0 ? ' · ' : ''}
                              {part}
                            </span>
                          ))}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
                {s.cut ? <p className={styles.words}>{CUT_WORDS}</p> : null}
              </div>
            ))}
          </div>
          {data.cut ? <p className={styles.words}>{CUT_LIST_WORDS}</p> : null}
          {data.state === 'loading' ? <p className={styles.words}>Loading your requests…</p> : null}
          {data.state === 'failed' ? (
            <div className={styles.words}>
              <span>We could not load your requests. The pages still work.</span>
              <AppButton variant="secondary" onClick={data.retry}>
                Try again
              </AppButton>
            </div>
          ) : null}
          {data.state === 'ready' && data.empty && typed.trim() === '' ? <p className={styles.words}>No open requests need you right now.</p> : null}
          {flat.length === 0 && typed.trim() !== '' && data.state !== 'loading' && !outcome ? <p className={styles.words}>{`Nothing matches “${typed.trim()}”.`}</p> : null}
          {working ? <p className={styles.words}>{working}</p> : null}
          {outcome ? (
            outcome.ok ? (
              <p className={styles.words}>{outcome.words}</p>
            ) : (
              <p className={mergeClasses(styles.words, styles.problem)} role="alert">
                {outcome.title} {outcome.text}
              </p>
            )
          ) : null}
        </div>
        <p className={styles.hidden} role="status" aria-live="polite">
          {say}
        </p>
      </DialogBody>
    </DialogSurface>
  );
}
