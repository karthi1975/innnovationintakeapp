/**
 * RoutingEditor: one domain's routing rule in plain language. A computed rule's condition is edited with the same
 * rule builder as a show/hide rule (it may read any closed question, and the number of other domains routed for a
 * second-pass rule). Its two reasons are the words the analyst and submitter read. A rule decided by hand shows what
 * the analyst is told and which answers they see; how a domain is decided is not changed here.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { ExplainResponse } from '@intake/shared/api/admin';
import type { DefinitionEdit } from '@intake/shared/definitions/edits';
import type { AnswerValue, Condition, Definition, DomainRouting } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { RuleConditions } from './RuleConditions.tsx';
import { CommitTextarea } from './controls.tsx';
import { describeCondition, isClosedForRouting } from './conditionModel.ts';

/** A rule of one condition reads as one line under its heading; a rule of several is its sentences. */
const isOneCondition = (when: Condition): boolean => !Array.isArray((when as { any?: unknown }).any) || (when as { any: unknown[] }).any.length < 2;

export interface RoutingEditorProps {
  rule: DomainRouting;
  definition: Definition;
  send: (edit: DefinitionEdit) => Promise<boolean>;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  explainOnServer: (condition: Condition, answers: Record<string, AnswerValue>) => Promise<ExplainResponse>;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  heading: { ...textStyle.heading },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

export function RoutingEditor({ rule, definition, send, answers, onAnswerChange, explainOnServer }: RoutingEditorProps) {
  const styles = useStyles();
  const [facts, setFacts] = useState<Record<string, number>>({});
  const domain = definition.domains.find((d) => d.id === rule.domain)?.label ?? rule.domain;
  const byId = new Map(definition.questions.map((q) => [q.id, q] as const));
  const update = (set: Record<string, unknown>): void => void send({ op: 'update', collection: 'routingRule', id: rule.domain, set } as DefinitionEdit);

  if (rule.mode === 'manual') {
    return (
      <div className={styles.root}>
        <p className={styles.note}>
          The business analyst decides {domain} by hand, with a reason. The app does not decide it. The analyst sees the answers listed here, and the notice below.
        </p>
        <CommitTextarea
          label={`What the analyst is told about ${domain}`}
          value={rule.notice}
          check={(t) => (t === '' ? 'The notice cannot be empty.' : null)}
          onCommit={(t) => update({ notice: t })}
        />
        <div className={styles.group}>
          <Text as="h3" className={styles.heading}>
            Answers the analyst looks at
          </Text>
          <ul>
            {rule.factIds.map((id) => (
              <li key={id}>{byId.get(id)?.label ?? `A question that no longer exists (${id})`}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  const closed = definition.questions.filter(isClosedForRouting);
  const factLabels = new Map(rule.pass === 2 ? definition.routing.derivedFacts.map((f) => [f.id, 'The number of other domains routed'] as const) : []);
  return (
    <div className={styles.root}>
      <p className={styles.note}>
        The app decides {domain} from the answers. {rule.pass === 2 ? 'This rule is worked out after the others, so it can use how many other domains were routed.' : ''}
      </p>
      <div className={styles.group} role="group" aria-label={`When ${domain} is routed`}>
        <Text as="h3" className={styles.heading}>
          Route to {domain} when
        </Text>
        {isOneCondition(rule.when) ? <p className={styles.note}>Now: {describeCondition(rule.when, { questions: byId, facts: factLabels })}.</p> : null}
        <RuleConditions
          key={rule.domain}
          when={rule.when}
          questions={byId}
          onChange={(c) => update({ when: c })}
          builder={{
            allowed: closed,
            everyQuestion: definition.questions,
            facts: factLabels,
            scopeNote: 'Routing can read only questions with a fixed set of answers: numbers, money, choices and Yes or No. Free text is not offered.',
            resultWords: { yes: 'The domain would be routed.', no: 'The domain would not be routed.' },
            answers,
            onAnswerChange,
            sampleFacts: facts,
            onFactChange: (id, v) => setFacts((f) => ({ ...f, ...(v === undefined ? {} : { [id]: v }) })),
            explainOnServer,
          }}
        />
      </div>
      <CommitTextarea label="Reason shown when it is routed" value={rule.reason} check={(t) => (t === '' ? 'A reason is needed.' : null)} onCommit={(t) => update({ reason: t })} />
      <CommitTextarea
        label="Reason shown when it is not routed"
        value={rule.reasonNotRouted}
        check={(t) => (t === '' ? 'A reason is needed.' : null)}
        onCommit={(t) => update({ reasonNotRouted: t })}
      />
    </div>
  );
}
