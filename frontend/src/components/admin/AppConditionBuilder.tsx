/**
 * AppConditionBuilder: a show/hide (or required, or routing) rule built from lists, never typed as code (D-8).
 * Pick a question, pick how to compare (only what fits the question's type), pick a value from its answers;
 * combine rows with "all", "any", "none" or "not all", and nest a group. The rule is read back as a plain sentence.
 * Only earlier questions can be picked (Constraints); a rule is sent only when every row is finished. "Try it" puts
 * sample answers in and says what the rule decides, naming the parts that decided it.
 *
 * HCI: Constraints (only valid operators and answers are offered; a later question is not offered), Feedback (an
 * unfinished row says what is missing; the sentence is the rule in words), Mapping (questions by their wording,
 * never their ids), Tolerance (nothing is sent until the rule is complete).
 */
import { Checkbox, Field, Input, Text, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { AnswerValue, Condition, Question } from '@intake/shared/definitions/types';
import { explain } from '@intake/shared/engine/condition/index';
import { useEffect, useId, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { text } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { FIELD_REGISTRY } from '../fields/registry.ts';
import { SelectField } from './controls.tsx';
import {
  GROUP_MODE_TEXT,
  conditionFromRows,
  describeCondition,
  emptyGroup,
  emptyLeaf,
  explainLeafText,
  leafProblem,
  operatorsFor,
  problemsOf,
  rowsFromCondition,
  truthWords,
  type GroupMode,
  type GroupRow,
  type LeafRow,
  type RowNode,
} from './conditionModel.ts';

export interface AppConditionBuilderProps {
  /** Names the builder for assistive technology ("Show or hide rule"). */
  label: string;
  /** The saved rule, or null for none. */
  condition: Condition | null;
  /** The questions a row may read. For a show/hide rule: the ones before the question. */
  allowed: readonly Question[];
  /** Every question, to read a saved rule back in words. */
  everyQuestion: readonly Question[];
  /** Derived facts a routing rule may read (id to words). */
  facts?: ReadonlyMap<string, string> | undefined;
  /** Why only these questions are offered, said once under the rows. */
  scopeNote: string;
  /** Called with a finished rule, or null when the last row was removed. Never called with an unfinished rule. */
  onChange: (condition: Condition | null) => void;
  /** Sample answers, shared with the preview. */
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  /** "Check with the saved draft": the server's own reading of the saved rule. */
  explainOnServer?: ((condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>) | undefined;
  /** Show the "reason shown to people" box (a show/hide rule: "Shown because: ..."). */
  withReason?: boolean | undefined;
  /** A rule is optional: show "Remove the rule". */
  removable?: boolean | undefined;
  /** What a true and a false result mean here ("The question would be shown." / "...hidden."). */
  resultWords: { yes: string; no: string };
  /** Sample values of derived facts, for Try it. */
  sampleFacts?: Readonly<Record<string, number>> | undefined;
  onFactChange?: ((id: string, value: number | undefined) => void) | undefined;
  /** Told when rows are being typed that are not a finished rule (and when that stops), so the page can keep them and say so. */
  onUnfinished?: ((unfinished: boolean) => void) | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  group: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    backgroundColor: brand.white,
  },
  nested: { backgroundColor: brand.background },
  row: { display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1.6fr) auto', columnGap: density.gap.inline, alignItems: 'start' },
  rowProblem: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  sentence: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  options: { display: 'flex', flexDirection: 'column' },
  result: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  leaves: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
  tryRow: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  unsupported: {
    ...border(text.muted),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
});

const MODES = Object.entries(GROUP_MODE_TEXT).map(([value, label]) => ({ value, label }));

/** The key that tells whether the saved rule is the one the rows already say, so a save does not rebuild the rows. */
const sig = (c: Condition | null | undefined): string => JSON.stringify(c ?? null);

export function AppConditionBuilder({
  label,
  condition,
  allowed,
  everyQuestion,
  facts,
  scopeNote,
  onChange,
  answers,
  onAnswerChange,
  explainOnServer,
  withReason,
  removable,
  sampleFacts,
  onFactChange,
  onUnfinished,
  resultWords,
}: AppConditionBuilderProps) {
  const styles = useStyles();
  const uid = useId();
  const byId = new Map(everyQuestion.map((q) => [q.id, q] as const));
  const allowedIds = new Set(allowed.map((q) => q.id));
  const factMap = facts ?? new Map<string, string>();
  const ctx = { questions: byId, facts: factMap };

  const [rows, setRows] = useState<GroupRow | null>(() => rowsFromCondition(condition, byId));
  const [reason, setReason] = useState(condition?.label ?? '');
  const lastSaved = useRef(sig(condition));
  const [seen, setSeen] = useState(sig(condition));
  // A rule changed from outside (someone else, an undo): show it.
  if (sig(condition) !== seen) {
    setSeen(sig(condition));
    if (sig(condition) !== lastSaved.current) {
      lastSaved.current = sig(condition);
      setRows(rowsFromCondition(condition, byId));
      setReason(condition?.label ?? '');
    }
  }

  const [serverResult, setServerResult] = useState<ExplainResponse | null>(null);
  const [serverProblem, setServerProblem] = useState<string | null>(null);

  const problems = rows ? problemsOf(rows, byId, factMap) : new Map<string, string>();
  if (rows) {
    const visit = (n: RowNode): void => {
      if (n.kind === 'leaf') {
        if (n.ref !== '' && !n.fact && byId.has(n.ref) && !allowedIds.has(n.ref)) problems.set(n.key, 'That question comes later than this one. Choose an earlier question.');
      } else n.children.forEach(visit);
    };
    visit(rows);
  }
  const finished = rows !== null && problems.size === 0 && rows.children.length > 0;
  const unfinished = rows !== null && rows.children.length > 0 && problems.size > 0;
  useEffect(() => onUnfinished?.(unfinished), [unfinished, onUnfinished]);
  const generated = finished && rows ? describeCondition(conditionFromRows(rows, byId), ctx) : '';
  const built = finished && rows ? conditionFromRows(rows, byId, reason.trim() === '' && withReason ? `${generated}` : reason) : null;

  const commit = (next: GroupRow, nextReason = reason): void => {
    setRows(next);
    setServerResult(null);
    const p = problemsOf(next, byId, factMap);
    const later = (function find(n: RowNode): boolean {
      return n.kind === 'leaf' ? n.ref !== '' && !n.fact && byId.has(n.ref) && !allowedIds.has(n.ref) : n.children.some(find);
    })(next);
    if (p.size > 0 || later) return;
    if (next.children.length === 0) {
      lastSaved.current = sig(null);
      onChange(null);
      return;
    }
    const sentence = describeCondition(conditionFromRows(next, byId), ctx);
    const cond = conditionFromRows(next, byId, withReason ? (nextReason.trim() === '' ? sentence : nextReason) : undefined);
    lastSaved.current = sig(cond);
    onChange(cond);
  };

  const update = (key: string, change: (n: RowNode) => RowNode): void => {
    if (!rows) return;
    const walk = (n: RowNode): RowNode => (n.key === key ? change(n) : n.kind === 'group' ? { ...n, children: n.children.map(walk) } : n);
    commit(walk(rows) as GroupRow);
  };
  const removeRow = (key: string): void => {
    if (!rows) return;
    const walk = (n: GroupRow): GroupRow => ({ ...n, children: n.children.filter((c) => c.key !== key).map((c) => (c.kind === 'group' ? walk(c) : c)) });
    commit(walk(rows));
  };
  const addTo = (key: string, node: RowNode): void => update(key, (n) => (n.kind === 'group' ? { ...n, children: [...n.children, node] } : n));

  if (rows === null) {
    return (
      <div className={styles.unsupported} role="group" aria-label={label}>
        <p className={styles.sentence}>{condition ? describeCondition(condition, ctx) : ''}</p>
        <p className={styles.note}>This rule has a shape the builder cannot show, so it cannot be edited here. Replace it with a new rule.</p>
        <div className={styles.actions}>
          <AppButton
            variant="secondary"
            onClick={() => {
              lastSaved.current = sig(null);
              setRows({ ...emptyGroup(), children: [emptyLeaf()] });
            }}
          >
            Replace this rule
          </AppButton>
        </div>
      </div>
    );
  }

  const leafControls = (row: LeafRow) => {
    const q = row.fact ? undefined : byId.get(row.ref);
    const ops = q ? operatorsFor(q) : [];
    const op = ops.find((o) => o.id === row.op);
    const kind = row.fact ? 'number' : op?.value;
    const numberOps = [
      { id: 'gt', label: 'is more than' },
      { id: 'gte', label: 'is at least' },
      { id: 'lt', label: 'is less than' },
      { id: 'lte', label: 'is at most' },
      { id: 'eq', label: 'is exactly' },
    ];
    const choices = [...allowed.map((x) => ({ value: x.id, label: x.label })), ...[...factMap].map(([id, text]) => ({ value: `fact:${id}`, label: text }))];
    const selectedValue = row.ref === '' ? '' : row.fact ? `fact:${row.ref}` : row.ref;
    // A question already in the rule that is no longer offered stays visible so it can be changed.
    const withCurrent = row.ref !== '' && !row.fact && !allowedIds.has(row.ref) && byId.has(row.ref) ? [{ value: row.ref, label: byId.get(row.ref)!.label }, ...choices] : choices;
    return (
      <div className={styles.row}>
        <SelectField
          label="Question"
          hideLabel
          value={selectedValue}
          placeholder="Choose a question"
          choices={withCurrent}
          onChange={(v) =>
            update(row.key, () => (v.startsWith('fact:') ? { ...row, ref: v.slice(5), fact: true, op: 'gt', value: '' } : { ...row, ref: v, fact: false, op: '', value: '' }))
          }
        />
        <SelectField
          label="How to compare"
          hideLabel
          value={row.op}
          placeholder="Choose how"
          choices={row.fact ? numberOps.map((o) => ({ value: o.id, label: o.label })) : ops.map((o) => ({ value: o.id, label: o.label }))}
          onChange={(v) => update(row.key, () => ({ ...row, op: v, value: '' }))}
          disabled={row.ref === ''}
        />
        {kind === 'option' && q?.options ? (
          <SelectField
            label="Answer"
            hideLabel
            value={row.value}
            placeholder="Choose an answer"
            choices={q.options.map((o) => ({ value: o.id, label: o.label }))}
            onChange={(v) => update(row.key, () => ({ ...row, value: v }))}
          />
        ) : kind === 'options' && q?.options ? (
          <div role="group" aria-label="Answers" className={styles.options}>
            {q.options.map((o) => (
              <Checkbox
                key={o.id}
                label={o.label}
                checked={row.value.split('\n').includes(o.id)}
                onChange={(_, d) =>
                  update(row.key, () => ({
                    ...row,
                    value: (d.checked ? [...row.value.split('\n').filter(Boolean), o.id] : row.value.split('\n').filter((x) => x && x !== o.id)).join('\n'),
                  }))
                }
              />
            ))}
          </div>
        ) : kind === 'number' || kind === 'text' || kind === 'date' ? (
          <Input
            aria-label="Value"
            type={kind === 'number' ? 'number' : kind === 'date' ? 'date' : 'text'}
            value={row.value}
            onChange={(_, d) => update(row.key, () => ({ ...row, value: d.value }))}
          />
        ) : (
          <span />
        )}
        <AppButton variant="ghost" aria-label={`Remove this condition`} onClick={() => removeRow(row.key)}>
          Remove
        </AppButton>
      </div>
    );
  };

  const renderGroup = (g: GroupRow, depth: number) => (
    <div key={g.key} className={mergeClasses(styles.group, depth > 0 && styles.nested)} role="group" aria-label={depth === 0 ? 'Conditions' : 'Group of conditions'}>
      <SelectField label="Combine with" value={g.mode} choices={MODES} onChange={(v) => update(g.key, (n) => (n.kind === 'group' ? { ...n, mode: v as GroupMode } : n))} />
      {g.children.map((c) => (
        <div key={c.key}>
          {c.kind === 'leaf' ? leafControls(c) : renderGroup(c, depth + 1)}
          {c.kind === 'leaf' && problems.has(c.key) ? <p className={styles.rowProblem}>Not finished: {problems.get(c.key)}</p> : null}
          {c.kind === 'group' && depth + 1 > 0 ? (
            <AppButton variant="ghost" aria-label="Remove this group" onClick={() => removeRow(c.key)}>
              Remove group
            </AppButton>
          ) : null}
        </div>
      ))}
      {g.children.length === 0 ? <p className={styles.rowProblem}>No conditions yet.</p> : null}
      <div className={styles.actions}>
        <AppButton variant="secondary" onClick={() => addTo(g.key, emptyLeaf())}>
          Add a condition
        </AppButton>
        {depth === 0 ? (
          <AppButton variant="secondary" onClick={() => addTo(g.key, emptyGroup('any'))}>
            Add a group
          </AppButton>
        ) : null}
      </div>
    </div>
  );

  // Try it
  const referenced = new Set<string>();
  const collect = (n: RowNode): void => {
    if (n.kind === 'group') n.children.forEach(collect);
    else if (n.ref !== '' && !n.fact) referenced.add(n.ref);
  };
  collect(rows);
  const referencedQuestions = [...referenced].map((id) => byId.get(id)).filter((q): q is Question => q !== undefined);
  const factIds = new Set<string>();
  const collectFacts = (n: RowNode): void => {
    if (n.kind === 'group') n.children.forEach(collectFacts);
    else if (n.fact) factIds.add(n.ref);
  };
  collectFacts(rows);
  const factSample = Object.fromEntries(Object.entries(sampleFacts ?? {}));
  const explained = built ? explain(built, { answers, facts: factSample }) : null;
  const sendableAnswers = Object.fromEntries(Object.entries(answers).filter((e): e is [string, AnswerValue] => e[1] !== undefined));

  return (
    <div className={styles.root} role="group" aria-label={label}>
      {renderGroup(rows, 0)}
      <p className={styles.note}>{scopeNote}</p>
      {finished ? (
        <p className={styles.sentence} aria-live="polite">
          In words: {generated}.
        </p>
      ) : rows.children.length > 0 ? (
        <p className={styles.note} role="status">
          Finish every row to save this rule. Nothing is saved until then.
        </p>
      ) : null}
      {withReason ? (
        <Field label="Reason shown to the person" hint={`Shown after “Shown because:”. Leave it empty to use the sentence above.`}>
          <Input
            value={reason}
            onChange={(_, d) => setReason(d.value)}
            onBlur={() => {
              if (finished && rows) commit(rows, reason);
            }}
          />
        </Field>
      ) : null}
      {removable ? (
        <div className={styles.actions}>
          <AppButton
            variant="secondary"
            onClick={() => {
              lastSaved.current = sig(null);
              setRows({ ...emptyGroup(), children: [] });
              setReason('');
              onChange(null);
            }}
          >
            Remove the rule
          </AppButton>
        </div>
      ) : null}

      <AppDisclosure title="Try it">
        {referencedQuestions.length === 0 && factIds.size === 0 ? (
          <p className={styles.note}>Pick a question above, then put sample answers here to see what the rule decides.</p>
        ) : (
          <div className={styles.tryRow}>
            {referencedQuestions.map((q) => {
              const { Control } = FIELD_REGISTRY[q.type];
              return <Control key={q.id} question={q} value={answers[q.id]} onChange={(v) => onAnswerChange(q.id, v)} required={false} phiWarning={false} />;
            })}
            {[...factIds].map((id) => (
              <Field key={id} label={factMap.get(id) ?? id} hint="A sample value for this fact.">
                <Input type="number" value={String(sampleFacts?.[id] ?? '')} onChange={(_, d) => onFactChange?.(id, d.value === '' ? undefined : Number(d.value))} />
              </Field>
            ))}
            {explained && built ? (
              <div role="status" aria-live="polite">
                <p className={styles.result}>{truthWords(explained.result, resultWords.yes, resultWords.no, `${resultWords.no} Some answers are not given yet.`)}</p>
                <ul className={styles.leaves}>
                  {explained.leaves.map((l, i) => (
                    <li key={i}>{explainLeafText(l, ctx)}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className={styles.note}>Finish the rule to try it.</p>
            )}
            {explainOnServer && built ? (
              <div className={styles.actions}>
                <AppButton
                  variant="secondary"
                  onClick={() => {
                    setServerProblem(null);
                    explainOnServer(built, sendableAnswers).then(setServerResult, () => setServerProblem('The saved draft could not be asked right now.'));
                  }}
                >
                  Check with the saved draft
                </AppButton>
              </div>
            ) : null}
            {serverResult ? (
              <div role="status" aria-label="The saved draft's reading">
                <Text className={styles.result}>The saved draft says: {serverResult.summary}</Text>
                <ul className={styles.leaves}>
                  {serverResult.leaves.map((l, i) => (
                    <li key={`${uid}-${i}`}>{l.text}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {serverProblem ? <p className={styles.note}>{serverProblem}</p> : null}
          </div>
        )}
      </AppDisclosure>
    </div>
  );
}

export { leafProblem };
