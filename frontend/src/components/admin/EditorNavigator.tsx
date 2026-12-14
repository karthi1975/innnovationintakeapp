/**
 * EditorNavigator: the left part of the editor. Areas of the definition with counts (Questions by section, Pages,
 * Routing rules, Workflow, Rubric) and a search box. The selected item is marked with `aria-current` and words.
 * Items changed since the published version say "Changed" (never colour alone).
 *
 * HCI: Discoverability (every area and its size is always visible), Structure (questions under their section),
 * Perceptibility (where you are, what changed), Flexibility (search).
 */
import { Field, Input, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { Definition } from '@intake/shared/definitions/types';
import { useEffect, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { pad } from '../common/styles.ts';
import { keyOfSelection, type Selection } from './editorModel.ts';

export interface EditorNavigatorProps {
  definition: Definition;
  selected: Selection | null;
  onSelect: (s: Selection) => void;
  /** Entity keys changed since the published version. */
  changed: ReadonlySet<string>;
  /** A question just added: its id (to scroll to) and the words saying where it went. Cleared by the parent. */
  added?: { id: string; message: string } | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, minWidth: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  heading: { ...textStyle.heading },
  section: { ...textStyle.small, color: brand.slateGray, fontWeight: tokens.fontWeightSemibold, margin: 0, paddingTop: density.gap.tight },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' },
  item: {
    ...textStyle.body,
    display: 'flex',
    width: '100%',
    justifyContent: 'space-between',
    alignItems: 'center',
    columnGap: density.gap.inline,
    minHeight: density.size.control,
    ...pad(density.gap.tight, density.pad.controlH),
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
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red },
  },
  current: { fontWeight: tokens.fontWeightSemibold, borderLeftColor: brand.red, backgroundColor: brand.saltFlat },
  text: { minWidth: 0, overflowWrap: 'anywhere' },
  note: { ...textStyle.small, margin: 0, color: brand.bodyText },
  mark: { ...textStyle.small, color: brand.slateGray, flexShrink: 0 },
});

const matches = (text: string, term: string): boolean => text.toLowerCase().includes(term.trim().toLowerCase());

export function EditorNavigator({ definition: def, selected, onSelect, changed, added }: EditorNavigatorProps) {
  const styles = useStyles();
  const [term, setTerm] = useState('');
  const rootRef = useRef<HTMLElement>(null);
  const addedId = added?.id;
  useEffect(() => {
    if (addedId === undefined) return;
    const el = rootRef.current?.querySelector(`[data-key="${CSS.escape(`question:${addedId}`)}"]`);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
  }, [addedId]);
  const current = selected ? keyOfSelection(selected) : '';
  const labelOf = (domain: string): string => def.domains.find((d) => d.id === domain)?.label ?? domain;

  const row = (key: string, text: string, sel: Selection, extra?: string) => (
    <li key={key}>
      <button type="button" data-key={key} className={mergeClasses(styles.item, current === key && styles.current)} aria-current={current === key ? 'true' : undefined} onClick={() => onSelect(sel)}>
        <span className={styles.text}>{text}</span>
        <span className={styles.mark}>{[changed.has(key) ? 'Changed' : '', extra ?? ''].filter(Boolean).join(' · ')}</span>
      </button>
    </li>
  );

  const questions = def.questions.filter((q) => term.trim() === '' || matches(q.label, term));
  const views = def.views.filter((v) => term.trim() === '' || matches(v.title, term));
  const rules = def.routing.rules.filter((r) => term.trim() === '' || matches(labelOf(r.domain), term));
  const bySection = def.sections.map((s) => ({ section: s, items: questions.filter((q) => q.sectionId === s.id) })).filter((g) => g.items.length > 0);
  const none = term.trim() !== '' && questions.length + views.length + rules.length === 0;

  return (
    <nav aria-label="Areas of the definition" className={styles.root} ref={rootRef}>
      <Field label="Search the definition">
        <Input type="search" value={term} onChange={(_, d) => setTerm(d.value)} />
      </Field>
      {none ? <p role="status">Nothing matches “{term.trim()}”.</p> : null}

      <section className={styles.group} aria-labelledby="nav-questions">
        <Text as="h2" id="nav-questions" className={styles.heading}>
          Questions ({def.questions.length})
        </Text>
        <div>
          <AppButton variant="secondary" aria-current={current === '' && selected?.area === 'newQuestion' ? 'true' : undefined} onClick={() => onSelect({ area: 'newQuestion' })}>
            Add a question
          </AppButton>
        </div>
        <div role="status">{added ? <p className={styles.note}>{added.message}</p> : null}</div>
        {bySection.map(({ section, items }) => (
          <div key={section.id}>
            <p className={styles.section}>
              {section.title} ({items.length})
            </p>
            <ul className={styles.list}>{items.map((q) => row(`question:${q.id}`, q.label, { area: 'question', id: q.id }, q.visibleWhen ? 'Conditional' : undefined))}</ul>
          </div>
        ))}
      </section>

      <section className={styles.group} aria-labelledby="nav-views">
        <Text as="h2" id="nav-views" className={styles.heading}>
          Pages ({def.views.length})
        </Text>
        <ul className={styles.list}>{views.map((v) => row(`view:${v.id}`, v.title, { area: 'view', id: v.id }, `${v.questionIds.length} questions`))}</ul>
      </section>

      <section className={styles.group} aria-labelledby="nav-routing">
        <Text as="h2" id="nav-routing" className={styles.heading}>
          Routing rules ({def.routing.rules.length})
        </Text>
        <ul className={styles.list}>{rules.map((r) => row(`routingRule:${r.domain}`, labelOf(r.domain), { area: 'routingRule', id: r.domain }, r.mode === 'manual' ? 'By hand' : undefined))}</ul>
      </section>

      <section className={styles.group} aria-labelledby="nav-doors">
        <Text as="h2" id="nav-doors" className={styles.heading}>
          IT domains ({def.domains.length})
        </Text>
        {def.domains
          .filter((d) => term.trim() === '' || matches(d.label, term) || (def.doorRequirements ?? []).some((r) => r.domain === d.id && matches(r.label, term)))
          .map((d) => {
            const reqs = (def.doorRequirements ?? []).filter((r) => r.domain === d.id && (term.trim() === '' || matches(r.label, term) || matches(d.label, term)));
            return (
              <div key={d.id}>
                <ul className={styles.list} aria-label={d.label}>
                  {row(`doorProfile:${d.id}`, `What ${d.label} needs`, { area: 'door', id: d.id }, `${(def.doorRequirements ?? []).filter((r) => r.domain === d.id).length} requirements`)}
                  {reqs.map((r) => row(`doorRequirement:${r.id}`, r.label, { area: 'doorRequirement', id: r.id }, r.status === 'active' ? 'On' : 'Off'))}
                </ul>
              </div>
            );
          })}
        <Text as="h3" className={styles.section}>
          Document kinds ({(def.documentKinds ?? []).length})
        </Text>
        <ul className={styles.list}>
          {row('documentKinds', 'All document kinds', { area: 'documentKinds' })}
          {(def.documentKinds ?? []).filter((k) => term.trim() === '' || matches(k.label, term)).map((k) => row(`documentKind:${k.id}`, k.label, { area: 'documentKind', id: k.id }))}
        </ul>
        <ul className={styles.list}>{row('library', 'Import from library', { area: 'library' })}</ul>
      </section>

      <section className={styles.group} aria-labelledby="nav-workflow">
        <Text as="h2" id="nav-workflow" className={styles.heading}>
          Workflow and rubric
        </Text>
        <ul className={styles.list}>
          {row('workflow', `Workflow (${def.workflow.stages.length} stages)`, { area: 'workflow' }, 'Read only')}
          {row('rubric:', `Rubric (${def.rubrics.length})`, { area: 'rubric' }, 'Read only')}
        </ul>
      </section>
    </nav>
  );
}
