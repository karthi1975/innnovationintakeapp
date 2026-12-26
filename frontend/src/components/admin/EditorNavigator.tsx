/**
 * EditorNavigator: the outline of a request type. Its head stays: the search, "Questions (n)", "Add a question", and one control that opens or closes
 * everything. Under it scroll the sections of the questions and the other areas, each a heading that opens and closes (`useOutline`), each heading
 * staying at the top while its own rows scroll. In one column (a small window or a high zoom) it folds to one line once an item is chosen.
 *
 * HCI: Recognition over recall (every section and its count is in view), Progressive disclosure (the rows on demand), Visibility (a closed section
 * says that the open item is inside).
 */
import { Field, Input, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronRight16Regular } from '@fluentui/react-icons';
import type { Definition } from '@intake/shared/definitions/types';
import { useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.ts';
import { brand } from '../../theme/colors.ts';
import { density, media, mediaQuery, textStyle } from '../../theme/density.ts';
import { AppButton, ScrollPane } from '../common/index.ts';
import { border, pad } from '../common/styles.ts';
import { keyOfSelection, type Selection } from './editorModel.ts';
import { OutlineHeading } from './OutlineHeading.tsx';
import { nameOfSelection, outlineOf, QUESTIONS, rowsOf, type OutlineGroup, type OutlineRow } from './outlineModel.ts';
import { useOutline } from './useOutline.ts';

export interface EditorNavigatorProps {
  typeId: string;
  definition: Definition;
  selected: Selection | null;
  onSelect: (s: Selection) => void;
  /** Entity keys ("question:q.name") that differ from the published version. */
  changed: ReadonlySet<string>;
  /** Entity keys of the items with words that are kept and cannot be saved yet. */
  notSaved: ReadonlySet<string>;
  /** The words saying where a question just added went. Cleared by the parent. */
  added?: string | undefined;
  /** Changes when the selected item must be brought into view again. */
  reveal: number;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    minWidth: 0,
    [media.workspace]: { minHeight: 0 },
  },
  head: { flexShrink: 0, '& > :not(:first-child):not(:empty)': { marginTop: density.gap.inline } },
  controls: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  shut: { display: 'none' },
  group: { paddingBottom: density.gap.tight },
  // The first area after the sections of the questions starts something else.
  apart: {
    marginTop: density.gap.inline,
    paddingTop: density.gap.inline,
    borderTopWidth: tokens.strokeWidthThin,
    borderTopStyle: 'solid',
    borderTopColor: brand.saltFlat,
  },
  small: {
    ...textStyle.small,
    color: brand.slateGray,
    fontWeight: tokens.fontWeightSemibold,
    margin: 0,
    paddingTop: density.gap.tight,
    paddingLeft: `calc(${density.gap.page} + ${density.gap.field})`,
  },
  list: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
  },
  item: {
    ...textStyle.body,
    display: 'flex',
    width: '100%',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: density.gap.inline,
    minHeight: density.size.control,
    // In from its heading, under the words after the arrow.
    ...pad(density.gap.tight, density.gap.inline),
    paddingLeft: `calc(${density.gap.page} + ${density.gap.field})`,
    textAlign: 'left',
    backgroundColor: 'transparent',
    color: brand.bodyText,
    cursor: 'pointer',
    borderTopWidth: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderLeftWidth: density.size.rule,
    borderLeftStyle: 'solid',
    borderLeftColor: 'transparent',
    ':hover': { backgroundColor: brand.saltFlat },
    ':focus-visible': {
      outlineWidth: tokens.strokeWidthThicker,
      outlineStyle: 'solid',
      outlineColor: brand.red,
      outlineOffset: `calc(-1 * ${tokens.strokeWidthThicker})`,
    },
  },
  current: {
    fontWeight: tokens.fontWeightSemibold,
    borderLeftColor: brand.red,
    backgroundColor: brand.saltFlat,
  },
  // Several marks go under the words: beside them they would leave them no width.
  over: { flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center' },
  text: { minWidth: 0, overflowWrap: 'anywhere' },
  note: { ...textStyle.small, margin: 0, color: brand.bodyText },
  mark: { ...textStyle.small, color: brand.slateGray, flexShrink: 0 },
  folded: {
    ...border(brand.saltFlat),
    ...pad(density.gap.tight, density.pad.controlH),
    paddingLeft: density.pad.controlH,
    justifyContent: 'flex-start',
    backgroundColor: brand.white,
  },
  arrow: { flexShrink: 0 },
});

export function EditorNavigator({ typeId, definition: def, selected, onSelect, changed, notSaved, added, reveal }: EditorNavigatorProps) {
  const styles = useStyles();
  const oneColumn = useMediaQuery(mediaQuery.oneColumn);
  const [unfolded, setUnfolded] = useState(selected === null);
  const current = selected ? keyOfSelection(selected) : '';
  const groups = outlineOf(def);
  const o = useOutline(typeId, groups, selected, reveal);

  // The item is brought into view when something else chose it (a link, Back, "Go to it"). A press in the outline moves nothing: it is in view.
  const root = useRef<HTMLElement>(null);
  const pressed = useRef<string | null>(null);
  useEffect(() => {
    const mine = pressed.current === current;
    pressed.current = null;
    if (mine || oneColumn || current === '') return;
    const el = root.current?.querySelector(`[data-key="${CSS.escape(current)}"]`);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [current, reveal, oneColumn]);

  const choose = (key: string, sel: Selection): void => {
    if (key !== current) pressed.current = key;
    onSelect(sel);
    setUnfolded(false);
  };
  const adding = selected?.area === 'newQuestion';
  const holds = (id: string): boolean => o.holders.includes(id);
  const notSavedIn = (g: OutlineGroup): number => rowsOf(g).filter((r) => notSaved.has(r.key)).length;
  const changedIn = (g: OutlineGroup): number => rowsOf(g).filter((r) => changed.has(r.key)).length;

  const row = (r: OutlineRow) => {
    const marks = [notSaved.has(r.key) ? 'Not saved' : '', changed.has(r.key) ? 'Changed' : '', r.extra ?? ''].filter(Boolean);
    return (
      <li key={r.key}>
        <button
          type="button"
          data-key={r.key}
          className={mergeClasses(styles.item, marks.length > 1 && styles.over, current === r.key && styles.current)}
          aria-current={current === r.key ? 'true' : undefined}
          onClick={() => choose(r.key, r.sel)}
        >
          <span className={styles.text}>{r.text}</span>
          <span className={styles.mark}>{marks.join(' · ')}</span>
        </button>
      </li>
    );
  };
  const group = (g: OutlineGroup, apart: boolean) => (
    <section key={g.id} className={mergeClasses(styles.group, apart && styles.apart)} aria-labelledby={`nav-${g.id}`}>
      <OutlineHeading
        id={g.id}
        title={g.title}
        level={g.section ? 3 : 2}
        open={o.isOpen(g.id)}
        holds={holds(g.id)}
        notSaved={notSavedIn(g)}
        changed={changedIn(g)}
        onToggle={() => o.toggle(g.id)}
      />
      <div id={`nav-${g.id}-body`} className={mergeClasses(!o.isOpen(g.id) && styles.shut)}>
        {g.lists.map((l, i) => (
          <div key={l.label ?? l.heading ?? i}>
            {l.heading ? <h3 className={styles.small}>{l.heading}</h3> : null}
            <ul className={styles.list} {...(l.label ? { 'aria-label': l.label } : {})}>
              {l.rows.map(row)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );

  if (oneColumn && selected && !unfolded) {
    return (
      <nav aria-label="Areas of the definition" className={styles.root} ref={root}>
        <button type="button" className={mergeClasses(styles.item, styles.folded)} aria-expanded={false} onClick={() => setUnfolded(true)}>
          <ChevronRight16Regular aria-hidden className={styles.arrow} />
          <span className={styles.text}>{`Outline: ${nameOfSelection(selected, def)}`}</span>
        </button>
      </nav>
    );
  }
  const sections = o.shown.filter((g) => g.section);
  const areas = o.shown.filter((g) => !g.section);
  const found = o.results === 0 ? `Nothing matches “${o.term.trim()}”.` : `${o.results} ${o.results === 1 ? 'result' : 'results'}`;
  return (
    <nav aria-label="Areas of the definition" className={styles.root} ref={root}>
      <div className={styles.head}>
        <Field label="Search the definition">
          <Input type="search" value={o.term} onChange={(_, d) => o.setTerm(d.value)} />
        </Field>
        <OutlineHeading
          id={QUESTIONS}
          title={`Questions (${def.questions.length})`}
          level={2}
          open={o.isOpen(QUESTIONS)}
          holds={holds(QUESTIONS)}
          notSaved={groups.filter((g) => g.section).reduce((n, g) => n + notSavedIn(g), 0)}
          changed={groups.filter((g) => g.section).reduce((n, g) => n + changedIn(g), 0)}
          onToggle={() => o.toggle(QUESTIONS)}
          stays={false}
        />
        <div className={styles.controls}>
          <AppButton variant="secondary" aria-current={adding ? 'true' : undefined} onClick={() => choose('', { area: 'newQuestion' })}>
            Add a question
          </AppButton>
          <AppButton variant="ghost" onClick={o.toggleAll}>
            {o.allOpen ? 'Collapse all' : 'Expand all'}
          </AppButton>
        </div>
        <div role="status">{o.searching ? <p className={styles.note}>{found}</p> : added !== undefined ? <p className={styles.note}>{added}</p> : null}</div>
      </div>
      <ScrollPane label="List of areas">
        <div id={`nav-${QUESTIONS}-body`} className={mergeClasses(!o.isOpen(QUESTIONS) && styles.shut)}>
          {sections.map((g) => group(g, false))}
        </div>
        {areas.map((g, i) => group(g, i === 0 && sections.length > 0))}
      </ScrollPane>
    </nav>
  );
}
