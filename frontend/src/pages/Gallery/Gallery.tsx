/**
 * Design gallery: every App* wrapper in every state, one page, for review and for the axe test.
 * T10 adds the field types, the shared field states, the person field with a "directory down"
 * switch, the conflict dialog and the two layouts.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import { INNOVATION_DEFINITION } from '@intake/shared/definitions/seed/index';
import { useDirectorySimulation } from '@platform';
import { useState } from 'react';
import { AppBadge, AppButton, AppCard, AppMessageBar, AppPagination, AppRadioGroup } from '../../components/common/index.ts';
import type { AppBadgeVariant, AppButtonVariant } from '../../components/common/index.ts';
import { AppRequestTypePicker, AppSaveStatus, AppStageStrip, AppStepBar, type SaveStatus, type StepBarStep } from '../../components/layout/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppConflictDialog, FormPreview } from '../../components/renderer/index.ts';
import { DEMO_DEFINITION } from '../../components/renderer/demo.fixture.ts';
import { FieldStates, PersonSample, SponsorSample } from './FieldStates.tsx';
import { REQUEST_TYPE_FIXTURE } from '../Home/requestTypes.fixture.ts';
import { STAGE_FIXTURE } from './stages.fixture.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.pageTitle, margin: 0 },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: density.gap.field, rowGap: density.gap.inline },
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
});

const BUTTONS: readonly AppButtonVariant[] = ['primary', 'secondary', 'danger', 'ghost'];
const BADGES: readonly [AppBadgeVariant, string][] = [
  ['success', 'Approved'],
  ['warning', 'Needs attention'],
  ['danger', 'Rejected'],
  ['info', 'In review'],
  ['neutral', 'Draft'],
];
const SAVE_STATES: readonly SaveStatus[] = [
  { kind: 'saving' },
  { kind: 'saved', at: '10:42' },
  { kind: 'retrying', attempt: 2, of: 5 },
  { kind: 'failed' },
];

const STEP_SAMPLE: readonly StepBarStep[] = [
  { id: 's1', name: 'Title', state: 'done' },
  { id: 's2', name: 'The problem', state: 'done' },
  { id: 's3', name: 'Who benefits', state: 'current' },
  { id: 's4', name: 'Sponsor', state: 'attention' },
  { id: 's5', name: 'Check and send', state: 'todo' },
];

export function Gallery() {
  const styles = useStyles();
  const [choice, setChoice] = useState<string | undefined>(undefined);
  const [stepNote, setStepNote] = useState('No step chosen yet.');
  const [page, setPage] = useState(0);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [conflictResult, setConflictResult] = useState('No choice made yet.');
  const directory = useDirectorySimulation();
  usePageTitle('Design gallery');
  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        Design gallery
      </Text>

      <AppCard title="Buttons">
        <div className={styles.row}>
          {BUTTONS.map((v) => (
            <AppButton key={v} variant={v}>{`${v[0]?.toUpperCase()}${v.slice(1)}`}</AppButton>
          ))}
          <AppButton variant="primary" disabledFocusable>
            Send (disabled)
          </AppButton>
        </div>
        <Text>A disabled action always says why next to it: Send is unavailable until every answer is saved.</Text>
      </AppCard>

      <AppCard title="Status badges">
        <div className={styles.row}>
          {BADGES.map(([variant, label]) => (
            <AppBadge key={variant} variant={variant}>
              {label}
            </AppBadge>
          ))}
        </div>
        <Text>Every status carries a word; colour only reinforces it.</Text>
      </AppCard>

      <AppCard title="Messages">
        <div className={styles.stack}>
          <AppMessageBar intent="info" title="For your information.">
            Your answers are saved as you go.
          </AppMessageBar>
          <AppMessageBar intent="warning" title="Check this before you continue.">
            One answer is missing.
          </AppMessageBar>
          <AppMessageBar intent="error" title="There is a problem.">
            Short description is required. Type a sentence about your idea.
          </AppMessageBar>
          <AppMessageBar intent="success" title="All answers are saved." />
        </div>
      </AppCard>

      <AppCard title="Save status">
        <div className={styles.stack}>
          {SAVE_STATES.map((s) => (
            <AppSaveStatus key={s.kind} status={s} onRetry={() => {}} />
          ))}
        </div>
      </AppCard>

      <AppCard title="Stage strip">
        <AppStageStrip stages={STAGE_FIXTURE} />
      </AppCard>

      <AppCard title="Step bar and pagination">
        <Text>The form's steps are numbered buttons you can jump between. A long list is shown a page at a time.</Text>
        <AppStepBar steps={STEP_SAMPLE} label="Sample form: steps" onSelect={(i) => setStepNote(`You chose step ${i + 1}.`)} />
        <Text>{stepNote}</Text>
        <AppPagination label="Sample list pages" noun="requests" pageIndex={page} pageSize={10} count={page === 2 ? 3 : 10} total={23} hasNext={page < 2} onPrevious={() => setPage(page - 1)} onNext={() => setPage(page + 1)} />
      </AppCard>

      <AppCard title="Choice question">
        <AppRadioGroup
          label="Does this idea rely on AI?"
          value={choice}
          onChange={setChoice}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ]}
        />
        <Text>{choice ? `You chose ${choice === 'yes' ? 'Yes' : 'No'}.` : 'Not answered yet. Unanswered is not the same as No.'}</Text>
      </AppCard>

      <AppCard title="Request types">
        <AppRequestTypePicker types={REQUEST_TYPE_FIXTURE} onStart={() => {}} />
      </AppCard>

      <AppCard title="Field types">
        <Text>One fixed control per field type, the same in every layout. Help is under each label.</Text>
        <FormPreview definition={DEMO_DEFINITION} viewId="optionalSectioned" />
      </AppCard>

      <AppCard title="Field states">
        <FieldStates />
      </AppCard>

      <AppCard title="Person field and the directory">
        <Text>
          Type two or more letters of a name, such as "mar". When the directory is down, or has no match, the person types a name and email, shown as "Not checked against the
          directory".
        </Text>
        {directory.available ? (
          <div className={styles.row}>
            <AppButton aria-pressed={directory.down} onClick={() => directory.setDown(!directory.down)}>
              {directory.down ? 'Directory is down (click to bring it back)' : 'Simulate the directory being down'}
            </AppButton>
            <Text>{directory.down ? 'The sample directory is switched off.' : 'The sample directory is working.'}</Text>
          </div>
        ) : null}
        <PersonSample />
      </AppCard>

      <AppCard title="Approved sponsor field">
        <Text>
          The person picks only from the approved list: type a name, title or department, or open the whole list. If their sponsor is not listed, the message under the box says who to
          contact.
        </Text>
        <SponsorSample />
      </AppCard>

      <AppCard title="Conflict dialog">
        <div className={styles.row}>
          <AppButton onClick={() => setConflictOpen(true)}>Show the conflict dialog</AppButton>
          <Text>{conflictResult}</Text>
        </div>
        <AppConflictDialog
          open={conflictOpen}
          label="What is a short title for your idea?"
          theirs="Bedside discharge checklist"
          mine="Discharge checklist app"
          onKeepTheirs={() => {
            setConflictOpen(false);
            setConflictResult('You kept theirs.');
          }}
          onKeepMine={() => {
            setConflictOpen(false);
            setConflictResult('You kept yours.');
          }}
        />
      </AppCard>

      <AppCard title="Layout: paged (submitter, round 1 from the real question bank)">
        <FormPreview definition={INNOVATION_DEFINITION} viewId="round1" onSubmit={() => {}} submitLabel="Send to the intake team" onSaveForLater={() => {}} />
      </AppCard>

      <AppCard title="Layout: sectioned (staff, round 2 from the real question bank)">
        <FormPreview definition={INNOVATION_DEFINITION} viewId="round2" onSubmit={() => {}} submitLabel="Save and continue" />
      </AppCard>
    </div>
  );
}
