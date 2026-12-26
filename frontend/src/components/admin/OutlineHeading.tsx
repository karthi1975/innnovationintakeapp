/** OutlineHeading: the heading of a group of the outline. The whole row is the button that opens and closes it. Closed, it says when the open item is inside. */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronDown16Regular, ChevronRight16Regular } from '@fluentui/react-icons';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { pad } from '../common/styles.ts';

const useStyles = makeStyles({
  heading: { margin: 0, backgroundColor: brand.background },
  stays: { [media.workspace]: { position: 'sticky', top: 0, zIndex: 1 } },
  button: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    minHeight: density.size.control,
    textAlign: 'left',
    cursor: 'pointer',
    backgroundColor: 'transparent',
    color: brand.bodyText,
    fontFamily: 'inherit',
    ...textStyle.labelDense,
    ...pad(density.gap.tight, density.gap.tight),
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: density.size.rule,
    borderLeftStyle: 'solid',
    borderLeftColor: 'transparent',
    ':hover': { backgroundColor: brand.saltFlat },
    // Inside the row: the pane cuts what is drawn outside it.
    ':focus-visible': {
      outlineWidth: tokens.strokeWidthThicker,
      outlineStyle: 'solid',
      outlineColor: brand.red,
      outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})`,
    },
  },
  area: { ...textStyle.heading },
  holds: { borderLeftColor: brand.red },
  arrow: { flexShrink: 0 },
  title: { minWidth: 0, flexGrow: 1, overflowWrap: 'anywhere', display: 'flex', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.inline },
  // Several marks go under the title: beside it they would leave it no width.
  over: { flexDirection: 'column', alignItems: 'flex-start' },
  mark: {
    ...textStyle.small,
    fontWeight: tokens.fontWeightRegular,
    color: brand.slateGray,
    flexShrink: 0,
  },
});

export interface OutlineHeadingProps {
  id: string;
  title: string;
  level: 2 | 3;
  open: boolean;
  /** The selected item is inside it. */
  holds: boolean;
  /** How many of its items have words that are not saved. */
  notSaved: number;
  /** How many of its items changed. */
  changed: number;
  onToggle: () => void;
  /** Stays at the top of the pane while its rows scroll. */
  stays?: boolean;
}

export function OutlineHeading({ id, title, level, open, holds, notSaved, changed, onToggle, stays = true }: OutlineHeadingProps) {
  const styles = useStyles();
  const Heading = level === 2 ? 'h2' : 'h3';
  const marks = open ? [] : [holds ? 'Selected' : '', notSaved > 0 ? `${notSaved} not saved` : '', changed > 0 ? `${changed} changed` : ''].filter(Boolean);
  return (
    <Heading id={`nav-${id}`} className={mergeClasses(styles.heading, stays && styles.stays)} {...(stays ? { 'data-pane-head': '' } : {})}>
      <button
        type="button"
        className={mergeClasses(styles.button, level === 2 && styles.area, !open && holds && styles.holds)}
        aria-expanded={open}
        aria-controls={`nav-${id}-body`}
        onClick={onToggle}
      >
        {open ? <ChevronDown16Regular aria-hidden className={styles.arrow} /> : <ChevronRight16Regular aria-hidden className={styles.arrow} />}
        <span className={mergeClasses(styles.title, marks.length > 1 && styles.over)}>
          <span>{title}</span>{' '}
          {marks.length > 0 ? <span className={styles.mark}>{marks.join(' · ')}</span> : null}
        </span>
      </button>
    </Heading>
  );
}
