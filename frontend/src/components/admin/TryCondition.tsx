/** TryCondition: "Try it" under a rule: sample answers go in, and it says what the rule decides and which parts decided it. */
import { Field, Input, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { AnswerValue, Condition, Question } from '@intake/shared/definitions/types';
import { explain } from '@intake/shared/engine/condition/index';
import { useId, useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDisclosure } from '../common/index.ts';
import { FIELD_REGISTRY } from '../fields/registry.ts';
import type { AppConditionBuilderProps } from './AppConditionBuilder.tsx';
import { explainLeafText, truthWords, type GroupRow, type RowNode } from './conditionModel.ts';

const useStyles = makeStyles({
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  result: { ...textStyle.body, margin: 0, fontWeight: tokens.fontWeightSemibold },
  leaves: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
  tryRow: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

export interface TryConditionProps extends Pick<AppConditionBuilderProps, 'answers' | 'onAnswerChange' | 'explainOnServer' | 'sampleFacts' | 'onFactChange' | 'resultWords'> {
  rows: GroupRow;
  /** The rule the rows make, or null while they are not finished. */
  built: Condition | null;
  byId: ReadonlyMap<string, Question>;
  facts: ReadonlyMap<string, string>;
}

export function TryCondition({ rows, built, byId, facts: factMap, answers, onAnswerChange, explainOnServer, sampleFacts, onFactChange, resultWords }: TryConditionProps) {
  const styles = useStyles();
  const uid = useId();
  const ctx = { questions: byId, facts: factMap };
  const [serverResult, setServerResult] = useState<ExplainResponse | null>(null);
  const [serverProblem, setServerProblem] = useState<string | null>(null);
  // What the server said was about the rows of then.
  const [asked, setAsked] = useState(rows);
  if (asked !== rows) {
    setAsked(rows);
    setServerResult(null);
  }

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
                  explainOnServer(built, sendableAnswers).then(
                    (found) => setServerResult(found),
                    () => setServerProblem('The saved draft could not be asked right now.'),
                  );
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
  );
}
