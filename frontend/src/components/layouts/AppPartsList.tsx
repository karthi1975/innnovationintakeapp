/**
 * AppPartsList: the parts of a form as a quiet list beside it (ARCH-all-screens, screen 6). It only draws: the caller says what each part
 * is called and how it stands, and does the moving (save first, then go). `PagedLayout` shows it for a view that names its pages.
 *
 * Every part can be chosen at any time, by pointer or keyboard, exactly as in `AppStepBar`: nothing is locked and nothing is checked on
 * the way. A state is said by shape and in words, never by colour alone. The current place is `aria-current="step"`, and one polite status
 * says "Part 2 of 5: Hosting" after a move. Below 720 px the list is one button that opens a menu of the same parts.
 * HCI: Perceptibility (where you are, what is left), Ease (any part, one press), Constraints (a part with a gap says so).
 */
import { makeStyles, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronDown16Regular } from '@fluentui/react-icons';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { surface, text } from '../../theme/semantic.ts';
import { AppButton } from '../common/AppButton.tsx';
import { pad, radius } from '../common/styles.ts';
import { AppStateMark, type StateName } from '../progress/index.ts';

/** `attention`: the person has been there (or has seen the check page) and an answer is still missing. */
export type FormPartState = 'done' | 'current' | 'todo' | 'attention';

export interface FormPart {
  id: string;
  /** The part's name, as the person reads it. */
  label: string;
  state: FormPartState;
  /** The current part was tried with Continue and still has a gap. */
  needsAttention?: boolean | undefined;
  /** The check page: it stands in the list and is not one of the "5 parts". */
  uncounted?: boolean | undefined;
}

export interface AppPartsListProps {
  parts: readonly FormPart[];
  /** The part that was pressed, by its place in `parts`. Also called for the current one. */
  onSelect: (index: number) => void;
  /** The name of the list for a screen reader. */
  label?: string | undefined;
}

const MARK: Record<FormPartState, StateName> = { done: 'signedOff', current: 'working', todo: 'waiting', attention: 'again' };
const GAP = 'Needs an answer';

const stateWords = (p: FormPart): string => {
  if (p.state === 'current') return 'you are here';
  if (p.state === 'attention') return 'needs an answer';
  if (p.state === 'done') return p.uncounted ? 'done' : 'answered';
  return p.uncounted ? 'not done yet' : 'not answered yet';
};

const useStyles = makeStyles({
  list: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: tokens.spacingVerticalXXS,
    listStyleType: 'none',
    marginTop: 0,
    marginBottom: 0,
    marginLeft: 0,
    marginRight: 0,
    ...pad('0', '0'),
  },
  part: {
    ...textStyle.body,
    ...pad(density.gap.tight, density.gap.inline),
    ...radius(tokens.borderRadiusMedium),
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    width: '100%',
    minHeight: density.size.control,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    textAlign: 'start',
    color: text.muted,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    borderTopStyle: 'none',
    borderRightStyle: 'none',
    borderBottomStyle: 'none',
    borderLeftStyle: 'none',
    ':hover': { backgroundColor: surface.chosen },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  here: { color: text.primary, backgroundColor: surface.chosen },
  words: { minWidth: 0, overflowWrap: 'break-word' },
  gap: { ...textStyle.small, display: 'block' },
  hidden: { ...visuallyHidden },
  menuButton: { whiteSpace: 'normal', height: 'auto', textAlign: 'start' },
});

export function AppPartsList({ parts, onSelect, label = 'Parts of your request' }: AppPartsListProps) {
  const styles = useStyles();
  const narrow = useMediaQuery(mediaQuery.narrow);
  const current = parts.find((p) => p.state === 'current');
  const counted = parts.filter((p) => !p.uncounted);
  const place = current && !current.uncounted ? `Part ${counted.indexOf(current) + 1} of ${counted.length}` : undefined;
  const name = current?.label ?? '';
  const gap = current?.needsAttention ? `. ${GAP}` : '';

  if (narrow) {
    return (
      <nav aria-label={label}>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <AppButton
              className={styles.menuButton}
              variant="secondary"
              iconPosition="after"
              icon={<ChevronDown16Regular />}
              aria-label={`${place ? `${place} · ` : ''}${name}${gap}. Choose a part`}
            >
              {place ? `${place} · ${name}` : name}
            </AppButton>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {parts.map((p, i) => (
                <MenuItem key={p.id} icon={<AppStateMark state={MARK[p.state]} />} aria-current={p.state === 'current' ? 'step' : undefined} onClick={() => onSelect(i)}>
                  {`${p.label} (${stateWords(p)})`}
                </MenuItem>
              ))}
            </MenuList>
          </MenuPopover>
        </Menu>
      </nav>
    );
  }

  return (
    <nav aria-label={label}>
      <ol className={styles.list}>
        {parts.map((p, i) => {
          const here = p.state === 'current';
          return (
            <li key={p.id}>
              <button type="button" className={mergeClasses(styles.part, here && styles.here)} aria-current={here ? 'step' : undefined} onClick={() => onSelect(i)}>
                <AppStateMark state={MARK[p.state]} />
                <span className={styles.words}>
                  {p.label}
                  {here ? null : <span className={styles.hidden}>{p.state === 'attention' ? ', ' : `, ${stateWords(p)}`}</span>}
                  {p.state === 'attention' ? <span className={styles.gap}>{GAP}</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p role="status" className={styles.hidden}>
        {`${place ? `${place}: ` : ''}${name}${gap}`}
      </p>
    </nav>
  );
}
