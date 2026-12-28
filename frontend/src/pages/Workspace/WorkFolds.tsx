/**
 * WorkFolds: the three folds at the end of the work pane (ARCH-all-screens "Functions the mock-up does not show"): "What the IT domains
 * need (n)" (only when the request has door requirements), "Summary" and "Follow-ups" (only in the stages where the definition turns that
 * AI help on). Each is closed, and what is inside is built and asks the server for nothing until it is opened.
 */
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { WorkspaceView } from '@intake/shared/api/workspace';
import type { Definition } from '@intake/shared/definitions/types';
import { followUpLabel } from '@intake/shared/policy/project';
import { useState, type ReactNode } from 'react';
import { AppFollowUps } from '../../components/ai/followUps/AppFollowUps.tsx';
import { AppCommitteeSummary } from '../../components/ai/summary/AppCommitteeSummary.tsx';
import { AppDisclosure } from '../../components/common/index.ts';
import { DoorWork } from '../../components/doors/index.ts';
import { useDoorsOverview } from '../../hooks/queries/useDoors.ts';
import { useMe } from '../../hooks/queries/useMe.ts';

function Lazy({ title, count, children }: { title: string; count?: number | undefined; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return (
    <AppDisclosure title={title} count={count} onToggle={(open) => open && setOpened(true)}>
      {opened ? children : null}
    </AppDisclosure>
  );
}

export interface WorkFoldsProps {
  submission: StaffSubmissionResponse;
  view: WorkspaceView;
  definition: Definition;
  requestName: string;
  /** Sends the approved follow-ups as "Request more information". */
  onSendFollowUps: (followUpIds: string[], message: string) => Promise<void>;
}

export function WorkFolds({ submission, view, definition, requestName, onSendFollowUps }: WorkFoldsProps) {
  const record = submission.submission;
  const id = record.id;
  const me = useMe();
  const doors = useDoorsOverview(id);
  const aiOn = (kind: 'committeeSummary' | 'followUps'): boolean => definition.aiTasks.some((t) => t.kind === kind && t.stages.includes(view.stage.id));
  const sample = definition.rubrics.some((r) => r.status === 'sample');
  const needed = doors.data?.requirements.filter((r) => r.applicable).length ?? 0;
  return (
    <>
      {doors.data && needed > 0 ? (
        <Lazy title="What the IT domains need" count={needed}>
          <DoorWork
            submissionId={id}
            requestName={requestName}
            overview={doors.data}
            definition={definition}
            requestAnswers={record.answers}
            extras={{ title: record.title, ...(record.reference ? { reference: record.reference } : {}) }}
            reference={record.reference}
            requestTitle={record.title}
            sample={sample}
            facts={view.routing.facts}
            phiWarning={me.data?.capabilities.phiWarning ?? true}
          />
        </Lazy>
      ) : null}
      {aiOn('committeeSummary') ? (
        <Lazy title="Summary">
          <AppCommitteeSummary submissionId={id} requestName={requestName} />
        </Lazy>
      ) : null}
      {aiOn('followUps') ? (
        <Lazy title="Follow-ups">
          <AppFollowUps submissionId={id} requestName={requestName} onSend={onSendFollowUps} markedAs={followUpLabel(definition)} />
        </Lazy>
      ) : null}
    </>
  );
}
