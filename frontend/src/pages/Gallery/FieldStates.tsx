/** Gallery section: every shared field state on one question each (DESIGN-intake-ux 7.5). */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { SponsorListDto } from '@intake/shared/api/sponsors';
import type { AnswerValue, Question } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { density } from '../../theme/density.ts';
import { AppQuestion } from '../../components/renderer/AppQuestion.tsx';
import type { QuestionMeta } from '../../components/renderer/types.ts';
import { DEMO_QUESTIONS } from '../../components/renderer/demo.fixture.ts';
import { SponsorProvider } from '../../components/fields/SponsorContext.tsx';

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

/** The approved-sponsor field with a made-up list (example.org addresses), so the Gallery needs no server. */
const SAMPLE_SPONSORS: SponsorListDto = {
  items: [
    { id: 'sample-1', name: 'Ada Example', email: 'ada@example.org', department: 'Surgery', title: 'Chief of Surgery' },
    { id: 'sample-2', name: 'Ben Sample', email: 'ben@example.org', department: 'Pharmacy', title: 'Director' },
    { id: 'sample-3', name: 'Cy Testcase', email: 'cy@example.org', department: 'Surgery', title: 'Nurse Manager' },
  ],
  contact: { name: 'Sample intake team', email: 'intake@example.org' },
};
const SAMPLE_SOURCE = { list: () => Promise.resolve(SAMPLE_SPONSORS) };

export function SponsorSample() {
  return (
    <SponsorProvider value={{ source: SAMPLE_SOURCE, directoryForTesting: false }}>
      <SampleQuestion sample={{ title: 'Approved sponsor', questionId: 'q.approved' }} />
    </SponsorProvider>
  );
}
