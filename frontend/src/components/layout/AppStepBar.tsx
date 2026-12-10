/**
 * AppStepBar: the numbered steps of a form (D-52). Every step is a numbered item with a short name and a
 * state, and every step can be chosen, by pointer or keyboard, at any time.
 *
 * States, each said in words as well as by shape and colour (never colour alone):
 *   done (check mark) | current (`aria-current="step"`) | not started | needs attention (warning icon and the words).
 * Needs attention is only offered by the caller for a step the person has visited or tried to send past.
 *
 * On a narrow screen the bar becomes one button, "Step 3 of 8 · Name", that opens a menu of the steps.
 * HCI: Discoverability (every step is visible), Perceptibility (where you are, what is left), Ease (jump to
 * any step), Constraints (a step that needs attention says so), Equity (works without colour, by keyboard).
 */
import { Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { Checkmark16Filled, ChevronDown16Regular, Warning16Filled } from '@fluentui/react-icons';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand, statusTint } from '../../theme/colors.ts';
import { density, mediaQuery, textStyle, visuallyHidden } from '../../theme/density.ts';
import { AppButton } from '../common/AppButton.tsx';

export type StepState = 'done' | 'current' | 'todo' | 'attention';

export interface StepBarStep {
  id: string;
  /** The short name under the number. */
  name: string;
  /** The whole name, when the short one is cut. Shown on hover and read by assistive technology. */
  fullName?: string | undefined;
  state: StepState;
}

export interface AppStepBarProps {
  steps: readonly StepBarStep[];
  /** Accessible name of the bar, for example "Steps in your request". */
  label: string;
  onSelect: (index: number) => void;
}

const STATE_WORDS: Record<StepState, string> = { done: 'done', current: 'current step', todo: 'not started', attention: 'needs attention' };

const useStyles = makeStyles({
  list: { display: 'flex', alignItems: 'flex-start', listStyleType: 'none', margin: 0, padding: 0 },
  item: {
    position: 'relative',
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    display: 'flex',
    justifyContent: 'center',
    // The line that joins this number to the one before it (decoration only).
    ':not(:first-child)::before': {
      content: '""',
      position: 'absolute',
      top: `calc(${density.size.dot} / 2)`,
      right: '50%',
      width: '100%',
      height: tokens.strokeWidthThick,
      backgroundColor: brand.saltFlat,
    },
  },
  joined: { ':not(:first-child)::before': { backgroundColor: statusTint.success.border } },
  step: {
    ...textStyle.small,
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    rowGap: density.gap.tight,
    maxWidth: '100%',
    minWidth: density.size.target,
    boxSizing: 'border-box',
    fontFamily: 'inherit',
    textAlign: 'center',
    color: brand.slateGray,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    borderTopStyle: 'none',
    borderRightStyle: 'none',
    borderBottomStyle: 'none',
    borderLeftStyle: 'none',
    paddingTop: 0,
    paddingBottom: density.gap.tight,
    paddingLeft: density.gap.tight,
    paddingRight: density.gap.tight,
    ':hover': { color: brand.bodyText },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  dot: {
    ...textStyle.small,
    fontWeight: tokens.fontWeightSemibold,
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: density.size.dot,
    height: density.size.dot,
    borderTopLeftRadius: tokens.borderRadiusCircular,
    borderTopRightRadius: tokens.borderRadiusCircular,
    borderBottomLeftRadius: tokens.borderRadiusCircular,
    borderBottomRightRadius: tokens.borderRadiusCircular,
    borderTopWidth: tokens.strokeWidthThick,
    borderRightWidth: tokens.strokeWidthThick,
    borderBottomWidth: tokens.strokeWidthThick,
    borderLeftWidth: tokens.strokeWidthThick,
    borderTopStyle: 'solid',
    borderRightStyle: 'solid',
    borderBottomStyle: 'solid',
    borderLeftStyle: 'solid',
    borderTopColor: brand.granitePeak,
    borderRightColor: brand.granitePeak,
    borderBottomColor: brand.granitePeak,
    borderLeftColor: brand.granitePeak,
    backgroundColor: brand.white,
    color: brand.bodyText,
  },
  dotDone: {
    backgroundColor: statusTint.success.border,
    borderTopColor: statusTint.success.border,
    borderRightColor: statusTint.success.border,
    borderBottomColor: statusTint.success.border,
    borderLeftColor: statusTint.success.border,
    color: brand.white,
  },
  dotCurrent: {
    backgroundColor: brand.red,
    borderTopColor: brand.red,
    borderRightColor: brand.red,
    borderBottomColor: brand.red,
    borderLeftColor: brand.red,
    color: brand.white,
  },
  dotAttention: {
    backgroundColor: statusTint.warning.background,
    borderTopColor: statusTint.warning.border,
    borderRightColor: statusTint.warning.border,
    borderBottomColor: statusTint.warning.border,
    borderLeftColor: statusTint.warning.border,
    color: statusTint.warning.foreground,
  },
  name: {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: 2,
    overflowX: 'hidden',
    overflowY: 'hidden',
    overflowWrap: 'anywhere',
  },
  nameCurrent: { fontWeight: tokens.fontWeightSemibold, color: brand.bodyText },
  nameDone: { color: brand.bodyText },
  words: { fontWeight: tokens.fontWeightSemibold, color: statusTint.warning.foreground },
  hidden: { ...visuallyHidden },
  narrow: { display: 'flex' },
});

function Dot({ index, state }: { index: number; state: StepState }) {
  const styles = useStyles();
  return (
    <span aria-hidden className={mergeClasses(styles.dot, state === 'done' && styles.dotDone, state === 'current' && styles.dotCurrent, state === 'attention' && styles.dotAttention)}>
      {state === 'done' ? <Checkmark16Filled /> : state === 'attention' ? <Warning16Filled /> : index + 1}
    </span>
  );
}

export function AppStepBar({ steps, label, onSelect }: AppStepBarProps) {
  const styles = useStyles();
  const narrow = useMediaQuery(mediaQuery.narrow);
  const at = Math.max(
    0,
    steps.findIndex((s) => s.state === 'current'),
  );
  const current = steps[at];

  if (narrow) {
    return (
      <nav aria-label={label} className={styles.narrow}>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <AppButton variant="secondary" iconPosition="after" icon={<ChevronDown16Regular />} aria-label={`Step ${at + 1} of ${steps.length}: ${current?.fullName ?? current?.name ?? ''}. Choose a step`}>
              {`Step ${at + 1} of ${steps.length} · ${current?.name ?? ''}`}
            </AppButton>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {steps.map((s, i) => (
                <MenuItem key={s.id} aria-current={s.state === 'current' ? 'step' : undefined} onClick={() => onSelect(i)}>
                  {`${i + 1}. ${s.fullName ?? s.name} (${STATE_WORDS[s.state]})`}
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
        {steps.map((s, i) => {
          const prev = steps[i - 1];
          const joined = prev !== undefined && prev.state !== 'todo' && prev.state !== 'attention' && (s.state === 'done' || s.state === 'current');
          return (
            <li key={s.id} className={mergeClasses(styles.item, joined && styles.joined)}>
              <button type="button" className={styles.step} aria-current={s.state === 'current' ? 'step' : undefined} title={s.fullName} onClick={() => onSelect(i)}>
                <Dot index={i} state={s.state} />
                <span className={styles.hidden}>{`Step ${i + 1}: `}</span>
                <span className={mergeClasses(styles.name, s.state === 'current' && styles.nameCurrent, s.state === 'done' && styles.nameDone)}>{s.name}</span>
                {s.state === 'attention' ? <span className={styles.words}>Needs attention</span> : <span className={styles.hidden}>{`, ${STATE_WORDS[s.state]}`}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <span role="status" aria-live="polite" className={styles.hidden}>
        {`Step ${at + 1} of ${steps.length}: ${current?.fullName ?? current?.name ?? ''}`}
      </span>
    </nav>
  );
}
