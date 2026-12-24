/**
 * AppTabs: a row of tabs and the panel of the selected one. Written by hand (roving focus, Left and Right move,
 * Home and End jump) because the Fluent TabList installs Tabster, which stalls Tab in jsdom (as Card does), and the
 * keyboard walks need real Tab. Every tab is a button; the panel is labelled by its tab.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { pad } from './styles.ts';

export interface AppTab {
  id: string;
  label: string;
  /** A count or state shown after the label, in text ("2", "1 error"). */
  note?: string | undefined;
  panel: ReactNode;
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
});

export function AppTabs({ label, tabs, selected, onSelect, hideWhenSingle = false }: AppTabsProps) {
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
    <div className={styles.root}>
      {single ? null : (
      <div role="tablist" aria-label={label} className={styles.list}>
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
            className={mergeClasses(styles.tab, t.id === current?.id && styles.current)}
            onClick={() => onSelect(t.id)}
            onKeyDown={(e) => move(e, i)}
          >
            {t.label}
            {t.note ? <span className={styles.note}>{t.note}</span> : null}
          </button>
        ))}
      </div>
      )}
      {current ? (
        <div
          role={single ? undefined : 'tabpanel'}
          id={single ? undefined : `${uid}-panel-${current.id}`}
          aria-labelledby={single ? undefined : `${uid}-tab-${current.id}`}
          className={single ? undefined : styles.panel}
        >
          {current.panel}
        </div>
      ) : null}
    </div>
  );
}
