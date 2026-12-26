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
import { route as adminRoutingTrial } from '../functions/admin/routingTrial.ts';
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
import { route as similarList } from '../functions/retrieval/list.ts';
import { route as similarListForDomain } from '../functions/retrieval/listForDomain.ts';
import { route as similarNotSimilar } from '../functions/retrieval/notSimilar.ts';
import { route as similarUndoNotSimilar } from '../functions/retrieval/undoNotSimilar.ts';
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
import { route as workspaceDismissKeptCheck } from '../functions/workspace/dismissKeptCheck.ts';
import { route as workspaceResolveFlag } from '../functions/workspace/resolveFlag.ts';
import { route as workspaceRoutingAdd } from '../functions/workspace/routingAdd.ts';
import { route as workspaceRoutingClear } from '../functions/workspace/routingClear.ts';
import { route as workspaceRoutingConfirm } from '../functions/workspace/routingConfirm.ts';
import { route as workspaceRoutingDecide } from '../functions/workspace/routingDecide.ts';
import { route as workspaceRoutingPreview } from '../functions/workspace/routingPreview.ts';
import { route as workspaceUndo } from '../functions/workspace/undo.ts';
import { route as workspaceView } from '../functions/workspace/view.ts';
import { route as workspaceQueue } from '../functions/workspace/queue.ts';
import { route as workspaceWorkList } from '../functions/workspace/workList.ts';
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
import { route as attachmentsList } from '../functions/attachments/list.ts';
import { route as attachmentsStart } from '../functions/attachments/start.ts';
import { route as attachmentsComplete } from '../functions/attachments/complete.ts';
import { route as attachmentsDownload } from '../functions/attachments/download.ts';
import { route as attachmentsRemove } from '../functions/attachments/remove.ts';
import { route as attachmentsRetag } from '../functions/attachments/retag.ts';
import { route as scoresGet } from '../functions/review/scoreGet.ts';
import { route as scoresDecide } from '../functions/review/scoreDecide.ts';
import { route as summaryGet } from '../functions/review/summaryGet.ts';
import { route as summaryDecide } from '../functions/review/summaryDecide.ts';
import { route as followUpsList } from '../functions/followUps/list.ts';
import { route as followUpsDecide } from '../functions/followUps/decide.ts';
import { route as followUpsEdit } from '../functions/followUps/edit.ts';
import { route as followUpsWithdraw } from '../functions/followUps/withdraw.ts';
import { route as auditExports } from '../functions/audit/exports.ts';
import { route as sponsorsList } from '../functions/sponsors/list.ts';
import { route as adminSponsorsList } from '../functions/admin/sponsorsList.ts';
import { route as adminSponsorsCreate } from '../functions/admin/sponsorsCreate.ts';
import { route as adminSponsorsUpdate } from '../functions/admin/sponsorsUpdate.ts';
import { route as adminSponsorsHistory } from '../functions/admin/sponsorsHistory.ts';
import { route as adminIntakeContact } from '../functions/admin/sponsorsIntakeContact.ts';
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
  similarList,
  similarListForDomain,
  similarNotSimilar,
  similarUndoNotSimilar,
  workspaceQueue,
  workspaceWorkList,
  workspaceAssign,
  workspaceView,
  workspaceConfirmCarried,
  workspaceRoutingPreview,
  workspaceRoutingConfirm,
  workspaceRoutingDecide,
  workspaceRoutingAdd,
  workspaceRoutingClear,
  workspaceUndo,
  workspaceDismissKeptCheck,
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
  adminRoutingTrial,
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
  attachmentsList,
  attachmentsStart,
  attachmentsComplete,
  attachmentsDownload,
  attachmentsRemove,
  attachmentsRetag,
  scoresGet,
  scoresDecide,
  summaryGet,
  summaryDecide,
  followUpsList,
  followUpsDecide,
  followUpsEdit,
  followUpsWithdraw,
  auditExports,
  sponsorsList,
  adminSponsorsList,
  adminSponsorsCreate,
  adminSponsorsUpdate,
  adminSponsorsHistory,
  adminIntakeContact,
];
