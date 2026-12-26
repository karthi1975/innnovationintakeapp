/**
 * AppTabs: a row of tabs and the panel of the selected one. Written by hand (roving focus, Left and Right move,
 * Home and End jump) because the Fluent TabList installs Tabster, which stalls Tab in jsdom (as Card does), and the
 * keyboard walks need real Tab. Every tab is a button; the panel is labelled by its tab.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { ScrollPane } from './ScrollPane.tsx';
import { pad } from './styles.ts';

export interface AppTab {
  id: string;
  label: string;
  /** A count or state shown after the label, in text ("2", "1 error"). */
  note?: string | undefined;
  panel: ReactNode;
  /** With `fill`: stays above the scrolling panel (a summary line). */
  top?: ReactNode;
  /** With `fill`: what the scroll position is remembered for (default: the tab). */
  place?: string | undefined;
}

export interface AppTabsProps {
  label: string;
  tabs: readonly AppTab[];
  selected: string;
  onSelect: (id: string) => void;
  /**
   * With one tab there is nothing to choose: no tab list and no tab role are shown, and the panel is the same element it is once
   * more tabs appear, so what is in it keeps its focus and its text while tabs come and go.
   */
  hideWhenSingle?: boolean;
  /** Opt in: the tabs take the height their parent leaves in a workspace; the tabs stay and the panel scrolls, each tab at its own place. */
  fill?: boolean;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  list: { display: 'flex', columnGap: density.gap.tight, borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat },
  tab: {
    ...textStyle.body,
    minHeight: density.size.control,
    ...pad(density.gap.tight, density.pad.controlH),
    backgroundColor: 'transparent',
    color: brand.bodyText,
    cursor: 'pointer',
    borderTopWidth: 0,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: density.size.rule,
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red },
  },
  current: { fontWeight: tokens.fontWeightSemibold, borderBottomColor: brand.red },
  note: { marginLeft: density.gap.tight, color: brand.slateGray, ...textStyle.small },
  panel: { paddingTop: density.gap.field, minWidth: 0 },
  fillRoot: { [media.workspace]: { flexGrow: 1, minHeight: 0 } },
  // Beside a form there is less width: the count goes under the label, so four tabs keep one row.
  fillTab: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', minWidth: 0, ...pad(density.gap.tight, density.gap.inline) },
  fillNote: { marginLeft: 0 },
  fillList: { columnGap: 0, flexShrink: 0 },
  // Room for the ring of a focused control: the pane cuts what is drawn outside it.
  fillInner: { ...pad(density.gap.tight, density.gap.tight) },
  // In line with what scrolls under it.
  fillTop: { flexShrink: 0, ...pad('0', density.gap.tight) },
  fillPanel: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline, [media.workspace]: { flexGrow: 1, minHeight: 0 } },
});

export function AppTabs({ label, tabs, selected, onSelect, hideWhenSingle = false, fill = false }: AppTabsProps) {
  const styles = useStyles();
  const uid = useId();
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const current = tabs.find((t) => t.id === selected) ?? tabs[0];
  const single = hideWhenSingle && tabs.length === 1;

  const move = (e: KeyboardEvent, at: number): void => {
    const keys: Record<string, number> = { ArrowRight: (at + 1) % tabs.length, ArrowLeft: (at - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 };
    const to = keys[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = tabs[to];
    if (next) {
      onSelect(next.id);
      refs.current.get(next.id)?.focus();
    }
  };

  return (
    <div className={mergeClasses(styles.root, fill && styles.fillRoot)}>
      {single ? null : (
      <div role="tablist" aria-label={label} className={mergeClasses(styles.list, fill && styles.fillList)}>
        {tabs.map((t, i) => (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            type="button"
            role="tab"
            id={`${uid}-tab-${t.id}`}
            aria-selected={t.id === current?.id}
            aria-controls={`${uid}-panel-${t.id}`}
            tabIndex={t.id === current?.id ? 0 : -1}
            className={mergeClasses(styles.tab, t.id === current?.id && styles.current, fill && styles.fillTab)}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => move(e, i)}
          >
            {t.label}
            {t.note ? <span className={mergeClasses(styles.note, fill && styles.fillNote)}>{t.note}</span> : null}
          </button>
        ))}
      </div>
      )}
      {current ? (
        <div
          role={single ? undefined : 'tabpanel'}
          id={single ? undefined : `${uid}-panel-${current.id}`}
          aria-labelledby={single ? undefined : `${uid}-tab-${current.id}`}
          className={single ? undefined : mergeClasses(styles.panel, fill && styles.fillPanel)}
        >
          {fill ? (
            <>
              {current.top ? <div className={styles.fillTop}>{current.top}</div> : null}
              <ScrollPane label={current.label} place={current.place ?? current.id}>
                <div className={styles.fillInner}>{current.panel}</div>
              </ScrollPane>
            </>
          ) : (
            current.panel
          )}
        </div>
      ) : null}
    </div>
  );
}
