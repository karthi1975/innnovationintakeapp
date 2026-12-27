// The inside of the command bar: a combobox over a listbox (arrows, Enter, Escape, one tap), with words for loading, a failed read, an empty queue
// and "Nothing matches". The cursor stays in the box and the active entry is named by aria-activedescendant. What is typed lives here only.
// On a narrow or short screen it fills the screen: the box at the top, results in their own scroll, a Close button, kept above the keyboard.
import { DialogBody, DialogSurface, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, border as quiet, surface, text } from '../../theme/semantic.ts';
import { AppButton } from '../common/index.ts';
import { countWords, showCommands, type Command, type Shown } from './commands.ts';
import type { AssignOutcome, CommandData } from './useCommandData.ts';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { useVisibleHeight } from './useVisibleHeight.ts';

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
  /** What happened to the one write, or to a lookup that found nothing. */
  outcome: AssignOutcome | null;
  busy: boolean;
  onChoose: (command: Command) => void;
  onClose: () => void;
}

export function CommandPanel({ data, commands, outcome, busy, onChoose, onClose }: CommandPanelProps) {
  const styles = useStyles();
  const uid = useId();
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const small = useMediaQuery(mediaQuery.small);
  const visible = useVisibleHeight(small);
  const shown: Shown[] = useMemo(() => showCommands(commands, typed), [commands, typed]);
  const flat = shown.flatMap((s) => s.items);
  const at = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (c: Command): string => `${uid}-${c.id}`;
  const current = flat[at];
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (current) listRef.current?.querySelector<HTMLElement>(`[id="${optionId(current)}"]`)?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the entry's id is its identity
  }, [current?.id]);

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (flat.length > 0) setActive((at + (e.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (current && !busy) onChoose(current);
    }
  };

  const say = data.state === 'loading' ? 'Loading your requests' : countWords(flat.length, typed);
  return (
    <DialogSurface className={styles.surface} style={small ? { ...FULL, height: visible ?? '100dvh' } : undefined} aria-label="Find a request or page">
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
              setActive(0);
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
              <div key={s.group} role="group" aria-labelledby={`${uid}-g-${s.group}`} className={styles.group}>
                <p id={`${uid}-g-${s.group}`} className={styles.groupTitle}>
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
                      onClick={() => !busy && onChoose(c)}
                      onMouseMove={() => setActive(flat.indexOf(c))}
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
              </div>
            ))}
          </div>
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
          {flat.length === 0 && typed.trim() !== '' && data.state !== 'loading' ? <p className={styles.words}>{`Nothing matches “${typed.trim()}”.`}</p> : null}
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
