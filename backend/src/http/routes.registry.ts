// Route objects by manifest id. The local server and the sweep read this; Lambda entries import their own route.
// Each backend task appends one import and one entry.
import { route as adminListTypes } from '../functions/admin/listTypes.ts';
import { route as adminCreateType } from '../functions/admin/createType.ts';
import { route as adminUpdateType } from '../functions/admin/updateType.ts';
import { route as adminGetDraft } from '../functions/admin/getDraft.ts';
import { route as adminOpenDraft } from '../functions/admin/openDraft.ts';
import { route as adminEdit } from '../functions/admin/edit.ts';
import { route as adminLint } from '../functions/admin/lint.ts';
import { route as adminDiff } from '../functions/admin/diff.ts';
import { route as adminExplain } from '../functions/admin/explain.ts';
import { route as adminPublish } from '../functions/admin/publish.ts';
import { route as adminDiscard } from '../functions/admin/discard.ts';
import { route as adminImportLibrary } from '../functions/admin/importLibrary.ts';
import { route as adminListVersions } from '../functions/admin/listVersions.ts';
import { route as adminGetVersion } from '../functions/admin/getVersion.ts';
import { route as adminUpgradeSubmission } from '../functions/admin/upgradeSubmission.ts';
import { route as aiDecideSuggestion } from '../functions/ai/decideSuggestion.ts';
import { route as aiDecideSuggestionsBatch } from '../functions/ai/decideSuggestionsBatch.ts';
import { route as aiGetJob } from '../functions/ai/getJob.ts';
import { route as aiListSuggestions } from '../functions/ai/listSuggestions.ts';
import { route as aiRequestJob } from '../functions/ai/requestJob.ts';
import { route as meGet } from '../functions/me/get.ts';
import { route as typesGetDefinition } from '../functions/types/getDefinition.ts';
import { route as typesList } from '../functions/types/list.ts';
import { route as submissionsByReference } from '../functions/submissions/byReference.ts';
import { route as submissionsCreate } from '../functions/submissions/create.ts';
import { route as submissionsGet } from '../functions/submissions/get.ts';
import { route as submissionsHistory } from '../functions/submissions/history.ts';
import { route as submissionsListMine } from '../functions/submissions/listMine.ts';
import { route as submissionsSaveAnswers } from '../functions/submissions/saveAnswers.ts';
import { route as submissionsSeen } from '../functions/submissions/seen.ts';
import { route as submissionsTransition } from '../functions/submissions/transition.ts';
import { route as workspaceAssign } from '../functions/workspace/assign.ts';
import { route as workspaceConfirmCarried } from '../functions/workspace/confirmCarried.ts';
import { route as workspaceResolveFlag } from '../functions/workspace/resolveFlag.ts';
import { route as workspaceRoutingClear } from '../functions/workspace/routingClear.ts';
import { route as workspaceRoutingConfirm } from '../functions/workspace/routingConfirm.ts';
import { route as workspaceRoutingDecide } from '../functions/workspace/routingDecide.ts';
import { route as workspaceRoutingPreview } from '../functions/workspace/routingPreview.ts';
import { route as workspaceUndo } from '../functions/workspace/undo.ts';
import { route as workspaceView } from '../functions/workspace/view.ts';
import { route as workspaceQueue } from '../functions/workspace/queue.ts';
import { route as reviewAssign } from '../functions/review/assign.ts';
import { route as reviewFlag } from '../functions/review/flag.ts';
import { route as reviewGet } from '../functions/review/get.ts';
import { route as reviewQueue } from '../functions/review/queue.ts';
import { route as reviewSignOff } from '../functions/review/signOff.ts';
import { route as reviewWithdraw } from '../functions/review/withdraw.ts';
import { route as doorsGet } from '../functions/doors/get.ts';
import { route as doorsSaveAnswers } from '../functions/doors/saveAnswers.ts';
import { route as doorsExternalForm } from '../functions/doors/externalForm.ts';
import { route as doorsWaive } from '../functions/doors/waive.ts';
import { route as doorsUnwaive } from '../functions/doors/unwaive.ts';
import { route as doorsRecordedElsewhere } from '../functions/doors/recordedElsewhere.ts';
import { route as doorsIssue } from '../functions/doors/issue.ts';
import { route as doorsSnapshots } from '../functions/doors/snapshots.ts';
import { route as doorsSnapshot } from '../functions/doors/snapshot.ts';
import { route as doorsAiDraft } from '../functions/ai/doorDraft.ts';
import { route as doorsAiDecide } from '../functions/ai/decideDoorSuggestion.ts';
import type { Route } from './types.ts';

export const ROUTES: readonly Route[] = [
  meGet,
  typesList,
  typesGetDefinition,
  submissionsCreate,
  submissionsListMine,
  submissionsByReference,
  submissionsGet,
  submissionsHistory,
  submissionsSeen,
  submissionsSaveAnswers,
  submissionsTransition,
  aiRequestJob,
  aiGetJob,
  aiListSuggestions,
  aiDecideSuggestion,
  aiDecideSuggestionsBatch,
  workspaceQueue,
  workspaceAssign,
  workspaceView,
  workspaceConfirmCarried,
  workspaceRoutingPreview,
  workspaceRoutingConfirm,
  workspaceRoutingDecide,
  workspaceRoutingClear,
  workspaceUndo,
  workspaceResolveFlag,
  reviewQueue,
  reviewGet,
  reviewAssign,
  reviewSignOff,
  reviewWithdraw,
  reviewFlag,
  adminListTypes,
  adminCreateType,
  adminUpdateType,
  adminGetDraft,
  adminOpenDraft,
  adminEdit,
  adminLint,
  adminDiff,
  adminExplain,
  adminPublish,
  adminDiscard,
  adminImportLibrary,
  adminListVersions,
  adminGetVersion,
  adminUpgradeSubmission,
  doorsGet,
  doorsSaveAnswers,
  doorsExternalForm,
  doorsWaive,
  doorsUnwaive,
  doorsRecordedElsewhere,
  doorsIssue,
  doorsSnapshots,
  doorsSnapshot,
  doorsAiDraft,
  doorsAiDecide,
];
