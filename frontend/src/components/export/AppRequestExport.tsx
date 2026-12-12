/**
 * "Export to PDF" for one request: what the person's own screen shows. The owner's file is made from their projection
 * (confirmed scores and summary, nothing drafted); staff's from the staff record plus the latest issued document of each
 * produced-document requirement. The server is told first (see `AppExportPdfButton`).
 */
import type { SubmitterView } from '@intake/shared/policy/project';
import type { StaffSubmissionResponse } from '@intake/shared/api/submissions';
import type { RoutingPreview } from '@intake/shared/api/workspace';
import type { DocumentSnapshotView, DoorsOverview } from '@intake/shared/api/doors';
import type { Definition } from '@intake/shared/definitions/types';
import { useMe } from '../../hooks/queries/useMe.ts';
import { doorService } from '../../services/doorService.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { AppExportPdfButton } from './AppExportPdfButton.tsx';
import { exportFileName } from './exportFileName.ts';
import { requestPdfDefinition, staffRequestExport, submitterRequestExport } from './requestExport.ts';

const LABEL = 'Export to PDF';

/** The owner's request page. `definition` may still be loading; the file then names questions by id, so wait for it. */
export function AppSubmitterRequestExport({ view, definition, typeLabel }: { view: SubmitterView; definition: PinnedDefinition | undefined; typeLabel: string }) {
  const me = useMe();
  if (!me.data || !definition) return null;
  const exportedBy = me.data.name;
  return (
    <AppExportPdfButton
      label={LABEL}
      ariaLabel={`${LABEL}: ${view.reference ?? view.title}`}
      scope="request"
      submissionId={view.id}
      fileName={exportFileName({ kind: 'request', reference: view.reference })}
      build={async () => {
        const ex = submitterRequestExport(view, definition, typeLabel);
        return requestPdfDefinition(ex, { reference: view.reference, requestTitle: view.title, sample: ex.sample, exportedBy, exportedOn: new Date().toISOString() });
      }}
    />
  );
}

export interface StaffRequestExportProps {
  submission: StaffSubmissionResponse;
  definition: Definition;
  stageLabel: string;
  assignee?: string | undefined;
  routing: Pick<RoutingPreview, 'rows'>;
  doors?: DoorsOverview | undefined;
  typeLabel: string;
  /** True when the request's data is sample data (a sample rubric). */
  sample: boolean;
}

/** The analyst's workspace. The latest issued snapshot of each produced document is read when the button is used, after the audit call. */
export function AppStaffRequestExport({ submission, definition, stageLabel, assignee, routing, doors, typeLabel, sample }: StaffRequestExportProps) {
  const me = useMe();
  const record = submission.submission;
  if (!me.data) return null;
  const exportedBy = me.data.name;
  return (
    <AppExportPdfButton
      label={LABEL}
      ariaLabel={`${LABEL}: ${record.reference ?? record.title}`}
      scope="request"
      submissionId={record.id}
      fileName={exportFileName({ kind: 'request', reference: record.reference })}
      build={async () => {
        const wanted = (doors?.requirements ?? []).filter((r) => r.kind === 'producedDocument' && r.latestSnapshot !== undefined);
        const snapshots: DocumentSnapshotView[] = await Promise.all(wanted.map(async (r) => (await doorService.snapshot(record.id, r.requirementId, r.latestSnapshot!.seq)).snapshot));
        const ex = staffRequestExport({ record, definition, typeLabel, stageLabel, assignee, routing, doors, snapshots, sample, confirmedOutdated: submission.confirmedOutdated });
        return requestPdfDefinition(ex, { reference: record.reference, requestTitle: record.title, sample, exportedBy, exportedOn: new Date().toISOString() });
      }}
    />
  );
}
