/**
 * AppConditionBuilder: a show/hide (or required, or routing) rule built from lists, never typed as code (D-8).
 * Pick a question, pick how to compare (only what fits the question's type), pick a value from its answers;
 * combine rows with "all", "any", "none" or "not all", and nest a group. The rule is read back as a plain sentence.
 * Only earlier questions can be picked (Constraints); a rule is sent only when every row is finished. "Try it" puts
 * sample answers in and says what the rule decides, naming the parts that decided it.
 *
 * HCI: Constraints (only valid operators and answers are offered; a later question is not offered), Feedback (an
 * unfinished row says what is missing; the sentence is the rule in words), Mapping (questions by their wording,
 * never their ids), Tolerance (nothing is sent until the rule is complete, and rows that are not
 * finished are kept for the item: `keptWords.ts`).
 */
import { Field, Input, makeStyles, tokens } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { AnswerValue, Condition, Question } from '@intake/shared/definitions/types';
import { useEffect, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { text } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { ConditionRows } from './ConditionRows.tsx';
import { conditionFromRows, describeCondition, emptyGroup, emptyLeaf, problemsOf, rowsFromCondition, type GroupRow, type RowNode } from './conditionModel.ts';
import { RULE_CHANGED, ruleSig, useKept, type KeptRows } from './keptWords.ts';
import { TryCondition } from './TryCondition.tsx';
import { moment, useTypingApi } from './typing.ts';

export interface AppConditionBuilderProps {
  /** Names the builder for assistive technology ("Show or hide rule"). */
  label: string;
  /** Names the rule among those of its item, where its label is not the same all the time. */
  field?: string | undefined;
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
  /** The server refused the rule. Its rows are kept, for a place that was closed when they were sent. */
  onRefused?: (() => void) | undefined;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  sentence: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  unsupported: {
    ...border(text.muted),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
});



export function AppConditionBuilder({
  label,
  field = label,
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
  onRefused,
  resultWords,
}: AppConditionBuilderProps) {
  const styles = useStyles();
  const byId = new Map(everyQuestion.map((q) => [q.id, q] as const));
  const allowedIds = new Set(allowed.map((q) => q.id));
  const factMap = facts ?? new Map<string, string>();
  const ctx = { questions: byId, facts: factMap };

  // Rows that were not finished come back, on the rule they were begun on.
  const kept = useKept<KeptRows>(`rule ${field}`);
  const { resets, follow } = useTypingApi();
  /** Refused rows, put back once the saved rule is shown again. */
  const [putBack, setPutBack] = useState<(KeptRows & { typedAt: number }) | null>(null);
  const back = kept.first?.saved === ruleSig(condition) ? kept.first : undefined;
  /** Why the server refused these rows. Any change of them is sent again. */
  const [refused, setRefused] = useState<string | null>(back?.said ?? null);
  const [moved, setMoved] = useState(kept.first !== undefined && back === undefined);
  const [rows, setRows] = useState<GroupRow | null>(() => back?.rows ?? rowsFromCondition(condition, byId));
  const [reason, setReason] = useState(back?.reason ?? condition?.label ?? '');
  /** A reason typed before there is a rule to send it with. */
  const [reasonTyped, setReasonTyped] = useState(back !== undefined && back.rows.children.length === 0);
  const [typedAt, setTypedAt] = useState(kept.firstAt);
  const [shownAt, setShownAt] = useState(resets);
  const lastSaved = useRef(ruleSig(condition));
  const [seen, setSeen] = useState(ruleSig(condition));
  if (putBack !== null) {
    setPutBack(null);
    setSeen(ruleSig(condition));
    lastSaved.current = ruleSig(condition);
    if (typedAt <= putBack.typedAt) {
      setRows(putBack.rows);
      setReason(putBack.reason);
      setRefused(putBack.said ?? null);
    }
  } else if (ruleSig(condition) !== seen) {
    // A rule changed from outside (someone else, an undo): show it.
    setSeen(ruleSig(condition));
    if (ruleSig(condition) !== lastSaved.current) {
      lastSaved.current = ruleSig(condition);
      setRows(rowsFromCondition(condition, byId));
      setReason(condition?.label ?? '');
      setRefused(null);
    }
  }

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
  const unfinished = rows !== null && rows.children.length > 0 && (problems.size > 0 || refused !== null);
  useEffect(() => onUnfinished?.(unfinished), [unfinished, onUnfinished]);
  const words = unfinished || (rows !== null && rows.children.length === 0 && reasonTyped && reason.trim() !== '');
  if (shownAt !== resets) {
    // The person replaced what is shown (discard, See theirs, Keep theirs): rows that are not kept give way.
    setShownAt(resets);
    if (words && !kept.stays()) {
      setRows(rowsFromCondition(condition, byId));
      setReason(condition?.label ?? '');
      setReasonTyped(false);
      setRefused(null);
    }
  }
  const saved = ruleSig(condition);
  useEffect(() => {
    if (words && rows) kept.keep({ rows, reason, saved, said: refused ?? undefined }, typedAt);
    else kept.forget();
  }, [words, rows, reason, saved, refused, typedAt, kept]);
  const generated = finished && rows ? describeCondition(conditionFromRows(rows, byId), ctx) : '';
  const built = finished && rows ? conditionFromRows(rows, byId, reason.trim() === '' && withReason ? `${generated}` : reason) : null;

  const send = async (cond: Condition, sent: KeptRows, at: number): Promise<void> => {
    if (!follow) return onChange(cond);
    const why = await follow(() => onChange(cond));
    if (why === null) return;
    const back = { ...sent, said: `Not saved. ${why}` };
    kept.keep(back, at);
    setPutBack({ ...back, typedAt: at });
    onRefused?.();
  };
  const commit = (next: GroupRow, nextReason = reason): void => {
    const at = moment();
    setRows(next);
    setTypedAt(at);
    setRefused(null);
    setMoved(false);
    setReasonTyped(false);
    const p = problemsOf(next, byId, factMap);
    const later = (function find(n: RowNode): boolean {
      return n.kind === 'leaf' ? n.ref !== '' && !n.fact && byId.has(n.ref) && !allowedIds.has(n.ref) : n.children.some(find);
    })(next);
    if (p.size > 0 || later) return;
    if (next.children.length === 0) {
      lastSaved.current = ruleSig(null);
      onChange(null);
      return;
    }
    const sentence = describeCondition(conditionFromRows(next, byId), ctx);
    const cond = conditionFromRows(next, byId, withReason ? (nextReason.trim() === '' ? sentence : nextReason) : undefined);
    lastSaved.current = ruleSig(cond);
    void send(cond, { rows: next, reason: nextReason, saved }, at);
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

  if (rows === null) {
    return (
      <div className={styles.unsupported} role="group" aria-label={label}>
        <p className={styles.sentence}>{condition ? describeCondition(condition, ctx) : ''}</p>
        <p className={styles.note}>This rule has a shape the builder cannot show, so it cannot be edited here. Replace it with a new rule.</p>
        <div className={styles.actions}>
          <AppButton
            variant="secondary"
            onClick={() => {
              lastSaved.current = ruleSig(null);
              setRows({ ...emptyGroup(), children: [emptyLeaf()] });
            }}
          >
            Replace this rule
          </AppButton>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root} role="group" aria-label={label}>
      <ConditionRows {...{ rows, byId, allowed, problems, update, removeRow }} facts={factMap} />
      {moved ? (
        <p className={styles.note} role="status">
          {RULE_CHANGED}
        </p>
      ) : null}
      <p className={styles.note}>{scopeNote}</p>
      {refused !== null ? (
        <p className={styles.note} role="alert">
          {refused}
        </p>
      ) : null}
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
            onChange={(_, d) => {
              setReason(d.value);
              setReasonTyped(true);
              setTypedAt(moment());
            }}
            onBlur={() => {
              if (finished && rows && (refused === null || reasonTyped)) commit(rows, reason);
            }}
          />
        </Field>
      ) : null}
      {removable ? (
        <div className={styles.actions}>
          <AppButton
            variant="secondary"
            onClick={() => {
              lastSaved.current = ruleSig(null);
              setRows({ ...emptyGroup(), children: [] });
              setReason('');
              onChange(null);
            }}
          >
            Remove the rule
          </AppButton>
        </div>
      ) : null}

      <TryCondition rows={rows} built={built} byId={byId} facts={factMap} {...{ answers, onAnswerChange, explainOnServer, sampleFacts, onFactChange, resultWords }} />
    </div>
  );
}
