/** Gallery section: every shared field state on one question each (DESIGN-intake-ux 7.5). */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { density } from '../../theme/density.ts';
import { AppQuestion } from '../../components/renderer/AppQuestion.tsx';
import type { QuestionMeta } from '../../components/renderer/types.ts';
import { DEMO_QUESTIONS } from '../../components/renderer/demo.fixture.ts';

const useStyles = makeStyles({
  grid: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  caption: { margin: 0, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground2 },
});

const find = (id: string): Question => {
  const q = DEMO_QUESTIONS.find((x) => x.id === id);
  if (!q) throw new Error(`gallery fixture has no ${id}`);
  return q;
};

interface Sample {
  title: string;
  questionId: string;
  initial?: AnswerValue;
  required?: boolean;
  error?: string;
  meta?: QuestionMeta;
  revealedReason?: string;
}

const SAMPLES: readonly Sample[] = [
  { title: 'Empty (required)', questionId: 'q.title', required: true },
  { title: 'Empty (optional)', questionId: 'q.nick' },
  { title: 'Suggested by AI (not saved, never fills the box)', questionId: 'q.story', meta: { suggestion: { text: 'Nurses re-enter the same discharge steps in three systems.' } } },
  { title: 'Edited from an AI suggestion', questionId: 'q.story', initial: 'Nurses re-enter discharge steps.', meta: { origin: 'aiEdited' } },
  { title: 'Error', questionId: 'q.cost', initial: { amount: -5, currency: 'USD' }, error: 'The amount cannot be negative. Enter 0 or more.' },
  { title: 'Read-only', questionId: 'q.title', initial: 'Bedside discharge checklist', meta: { readOnly: { reason: 'A business analyst wrote this in round 2.' } } },
  {
    title: 'Carried forward, to confirm',
    questionId: 'q.phi',
    meta: { carried: { status: 'suggested', note: 'Carried from your earlier answer. Confirm it or change it.', suggested: { value: true } } },
  },
  {
    title: 'Carried forward, confirmed',
    questionId: 'q.phi',
    initial: { value: true },
    meta: { carried: { status: 'confirmed', note: 'Confirmed.' } },
  },
  {
    title: 'Carried forward, source changed',
    questionId: 'q.phi',
    initial: { value: true },
    meta: { carried: { status: 'sourceChanged', note: 'The earlier answer changed since you confirmed this. Check this answer again.' } },
  },
  { title: 'Newly revealed by an answer', questionId: 'q.aiDetail', revealedReason: 'Shown because: you said the idea uses AI.' },
];

function SampleQuestion({ sample }: { sample: Sample }) {
  const [value, setValue] = useState<AnswerValue | undefined>(sample.initial);
  return (
    <AppQuestion
      question={find(sample.questionId)}
      value={value}
      required={sample.required ?? false}
      error={sample.error}
      meta={sample.meta}
      revealedReason={sample.revealedReason}
      phiWarning
      onChange={setValue}
      onConfirmCarried={setValue}
    />
  );
}

export function FieldStates() {
  const styles = useStyles();
  return (
    <div className={styles.grid}>
      {SAMPLES.map((s) => (
        <div key={s.title}>
          <p className={styles.caption}>{s.title}</p>
          <SampleQuestion sample={s} />
        </div>
      ))}
    </div>
  );
}

/** The person field on its own, for the directory demo. */
export function PersonSample() {
  return <SampleQuestion sample={{ title: 'Person', questionId: 'q.owner' }} />;
}
