/**
 * RuleConditions: a routing rule as sentences. "Ask this domain when one of these is true": each condition is one sentence on a button, and
 * pressing it opens only that condition. A condition made only of ticked answers opens as those ticks; any other opens in the full rule
 * builder (today's), for that condition alone. A rule with one condition is open at once. Nothing is sent by opening or closing; an edit
 * sends the whole rule with only that condition changed (`ruleSentences.ts`).
 */
import { Checkbox, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ChevronDown16Regular, ChevronRight16Regular } from '@fluentui/react-icons';
import type { Condition, Question } from '@intake/shared/definitions/types';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { action } from '../../theme/semantic.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppConditionBuilder, type AppConditionBuilderProps } from './AppConditionBuilder.tsx';
import { KeptContext, RULE_CHANGED, ruleSig, type KeptRows } from './keptWords.ts';
import { joinRule, sentenceOf, splitRule, toggleAnswer, type RulePart } from './ruleSentences.ts';

export type BuilderShare = Omit<AppConditionBuilderProps, 'onRefused' | 'label' | 'field' | 'condition' | 'onChange' | 'withReason' | 'removable'>;

export interface RuleConditionsProps {
  when: Condition;
  questions: ReadonlyMap<string, Question>;
  /** Everything the full builder needs except the condition itself. */
  builder: BuilderShare;
  /** The whole rule with one condition changed. Called only for a finished, valid rule. */
  onChange: (when: Condition) => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white, display: 'flex', flexDirection: 'column' },
  head: {
    boxSizing: 'border-box',
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    columnGap: density.gap.inline,
    textAlign: 'left',
    cursor: 'pointer',
    backgroundColor: 'transparent',
    color: brand.bodyText,
    ...textStyle.body,
    ...border('transparent'),
    ...pad(density.pad.rowV, density.pad.rowH),
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: action.main, outlineOffset: tokens.strokeWidthThick },
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...pad(density.pad.rowV, density.pad.rowH),
    borderTop: `${tokens.strokeWidthThin} solid ${brand.saltFlat}`,
  },
  // `hidden` alone loses to the display of `body`: a closed condition that is kept for its unfinished rows must really be gone from the screen.
  shut: { display: 'none' },
  arrow: { flexShrink: 0 },
  ticks: { display: 'flex', flexDirection: 'column' },
  question: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
});

/** The key of the builder for a new condition, among the ones kept for the conditions that are there. */
const NEW = -1;
/** The name its rows are kept under (`keptWords.ts`). */
const fieldOf = (k: number): string => `when ${k}`;

export function RuleConditions({ when, questions, builder, onChange }: RuleConditionsProps) {
  const styles = useStyles();
  const sayId = useId();
  const parts = splitRule(when, questions);
  // Conditions left unfinished when another item was opened are open again. One whose rule is another one now cannot come back.
  const place = useContext(KeptContext);
  const keptAt = (k: number): KeptRows | undefined => place?.store.get(place.item, `rule ${fieldOf(k)}`) as KeptRows | undefined;
  const comesBack = (k: number): boolean => parts[k]?.kind !== 'sentence' && keptAt(k)?.saved === ruleSig(parts[k]?.condition);
  const [begun] = useState(() => (place?.store.fieldsOf(place.item) ?? []).filter((f) => f.startsWith('rule when ')).map((f) => Number(f.slice('rule when '.length))));
  const [back] = useState(() => begun.filter((k) => k !== NEW && comesBack(k)));
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set([...(parts.length === 1 ? [0] : []), ...back]));
  const [adding, setAdding] = useState(begun.includes(NEW));
  const [refused, setRefused] = useState<string | null>(null);
  /** Conditions whose rows are being typed and are not a rule yet. Their builders stay (hidden when closed), so nothing typed is lost by closing. */
  const [unfinished, setUnfinished] = useState<ReadonlySet<number>>(new Set(back));
  const [lost, setLost] = useState(begun.some((k) => k !== NEW && !back.includes(k)));
  useEffect(() => {
    for (const k of begun) if (k !== NEW && !back.includes(k)) place?.store.forget(place.item, `rule ${fieldOf(k)}`);
  }, [begun, back, place]);
  const heads = useRef<(HTMLButtonElement | null)[]>([]);
  const addButton = useRef<HTMLDivElement | null>(null);
  const pending = useRef<{ head: number } | 'add' | null>(null);
  const ctx = { questions, ...(builder.facts ? { facts: builder.facts } : {}) };

  const mark = (k: number, on: boolean): void => setUnfinished((s) => (s.has(k) === on ? s : new Set(on ? [...s, k] : [...s].filter((x) => x !== k))));
  // The rule changed under a condition being typed (an undo, someone else): that builder shows the new rule, and it is said in words that the rows were cleared.
  const sig = parts.map((p) => JSON.stringify(p.condition)).join('\n');
  const [seen, setSeen] = useState({ sig, list: parts.map((p) => JSON.stringify(p.condition)) });
  if (sig !== seen.sig) {
    const now = parts.map((p) => JSON.stringify(p.condition));
    const gone = [...unfinished].filter((k) => k >= 0 && (now.length !== seen.list.length || now[k] !== seen.list[k]));
    setSeen({ sig, list: now });
    if (gone.length > 0) {
      setUnfinished(new Set([...unfinished].filter((k) => !gone.includes(k))));
      setLost(true);
    }
  }
  useEffect(() => {
    const p = pending.current;
    const el = p === 'add' ? addButton.current?.querySelector('button') : p ? heads.current[p.head] : null;
    if (el) {
      pending.current = null;
      el.focus();
    }
  });

  const toggle = (i: number): void => {
    pending.current = null;
    setLost(false);
    setOpen((o) => new Set(o.has(i) ? [...o].filter((x) => x !== i) : [...o, i]));
  };
  const replace = (i: number, c: Condition): void =>
    onChange(
      joinRule(
        when,
        parts.map((p, j) => (j === i ? c : p.condition)),
      ),
    );
  const remove = (i: number): void => {
    setOpen(new Set());
    setUnfinished(new Set());
    pending.current = { head: Math.max(0, i - 1) };
    onChange(
      joinRule(
        when,
        parts.filter((_, j) => j !== i).map((p) => p.condition),
      ),
    );
  };
  const stopAdding = (): void => {
    setAdding(false);
    mark(NEW, false);
  };

  const ticks = (p: RulePart, i: number) =>
    p.ticks.map((t) => {
      const q = questions.get(t.questionId);
      const key = `${i}:${t.leaf}`;
      return (
        <div key={key} role="group" aria-label={`Answers for ${q?.label ?? t.questionId}`} aria-describedby={refused === key ? sayId : undefined} className={styles.ticks}>
          <p className={styles.question}>{q?.label}</p>
          {(q?.options ?? []).map((o) => (
            <Checkbox
              key={o.id}
              label={o.label}
              checked={t.answers.includes(o.id)}
              onChange={(_, d) => {
                if (!d.checked && t.answers.length === 1 && t.answers[0] === o.id) return setRefused(key);
                setRefused(null);
                replace(i, toggleAnswer(p.condition, t.leaf, o.id, d.checked === true));
              }}
            />
          ))}
          {refused === key ? (
            <p id={sayId} role="alert" className={styles.note}>
              Choose at least one answer.
            </p>
          ) : null}
        </div>
      );
    });

  return (
    <div className={styles.root}>
      {lost ? (
        <p role="status" className={styles.note}>
          {RULE_CHANGED}
        </p>
      ) : null}
      {parts.map((p, i) => {
        const isOpen = open.has(i);
        const typing = unfinished.has(i);
        return (
          <div key={i} className={styles.item}>
            <button
              type="button"
              ref={(el) => {
                heads.current[i] = el;
              }}
              className={styles.head}
              aria-expanded={isOpen}
              onClick={() => toggle(i)}
            >
              {isOpen ? <ChevronDown16Regular aria-hidden className={styles.arrow} /> : <ChevronRight16Regular aria-hidden className={styles.arrow} />}
              <span>{sentenceOf(p.condition, ctx)}</span>
              {typing ? <span className={styles.note}>(not finished)</span> : null}
            </button>
            {isOpen || typing ? (
              <div className={mergeClasses(styles.body, !isOpen && styles.shut)} hidden={!isOpen}>
                {p.kind === 'sentence' ? (
                  ticks(p, i)
                ) : (
                  <AppConditionBuilder
                    {...builder}
                    key={i}
                    field={fieldOf(i)}
                    label={parts.length === 1 ? 'Routing rule' : `Condition ${i + 1}`}
                    condition={p.condition}
                    onChange={(c) => c && replace(i, c)}
                    onUnfinished={(on) => mark(i, on)}
                  />
                )}
                {parts.length > 1 ? (
                  <div className={styles.actions}>
                    <AppButton variant="ghost" onClick={() => remove(i)}>
                      Remove this condition from the rule
                    </AppButton>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      {adding ? (
        <div className={styles.item}>
          <div className={styles.body}>
            <AppConditionBuilder
              {...builder}
              field={fieldOf(NEW)}
              label="New condition"
              condition={null}
              onUnfinished={(on) => mark(NEW, on)}
              onRefused={() => setAdding(true)}
              onChange={(c) => {
                if (!c) return;
                stopAdding();
                setOpen((o) => new Set([...o, parts.length]));
                pending.current = { head: parts.length };
                onChange(joinRule(when, [...parts.map((p) => p.condition), c]));
              }}
            />
            <div className={styles.actions}>
              <AppButton
                variant="ghost"
                onClick={() => {
                  pending.current = 'add';
                  stopAdding();
                }}
              >
                {unfinished.has(NEW) ? 'Discard this condition' : 'Cancel'}
              </AppButton>
            </div>
          </div>
        </div>
      ) : (
        <div className={styles.actions} ref={addButton}>
          <AppButton
            variant="secondary"
            onClick={() => {
              setLost(false);
              setAdding(true);
            }}
          >
            Add another condition
          </AppButton>
        </div>
      )}
    </div>
  );
}
