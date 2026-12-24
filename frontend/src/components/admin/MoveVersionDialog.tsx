/**
 * MoveVersionDialog: an administrator moves one request to another published version of its type (D-28 exception).
 * Pick a version, give the reason (required), and the screen says what the server refused (422/409) in the dialog, or,
 * on success, which answers were set aside because the other version has no such question.
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Textarea } from '@fluentui/react-components';
import type { DefinitionUpgradeResponse } from '@intake/shared/api/admin';
import type { Definition } from '@intake/shared/definitions/types';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useVersions } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { SelectField } from './controls.tsx';

export interface MoveVersionDialogProps {
  submissionId: string;
  typeId: string;
  requestName: string;
  currentVersion: number;
  /** The request's own version, sent as expectedVersion. */
  expectedVersion: number;
  definition: Definition;
  /** Called when the dialog closes; `moved` is true after a successful move. */
  onClose: (moved: boolean) => void;
}

export function MoveVersionDialog({ submissionId, typeId, requestName, currentVersion, expectedVersion, definition, onClose }: MoveVersionDialogProps) {
  const versions = useVersions(typeId);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [asked, setAsked] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [done, setDone] = useState<DefinitionUpgradeResponse | null>(null);
  const move = useMutation({ mutationFn: () => adminService.moveToVersion(submissionId, { toVersion: Number(target), reason: reason.trim(), expectedVersion }) });
  const choices = (versions.data?.items ?? []).filter((v) => v.version !== currentVersion).map((v) => ({ value: String(v.version), label: `Version ${v.version}${v.isLatest ? ' (latest)' : ''}` }));
  const label = (id: string): string => definition.questions.find((q) => q.id === id)?.label ?? id;

  const submit = (): void => {
    setAsked(true);
    setProblems([]);
    if (target === '' || reason.trim() === '') return;
    move.mutate(undefined, {
      onSuccess: (res) => setDone(res),
      onError: (e) => {
        const f = toApiFailure(e);
        setProblems(f.error?.blockedBy?.length ? f.error.blockedBy : f.code === 'CONFLICT' ? ['This request changed since you opened it. Close this, reload, and try again.'] : [f.message]);
      },
    });
  };

  return (
    <AppDialog open modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{`Move ${requestName} to another version`}</DialogTitle>
          <DialogContent>
            {done ? (
              <div role="status">
                <p>{`Moved from version ${done.fromVersion} to version ${done.toVersion}.`}</p>
                {done.retiredQuestionIds.length > 0 ? (
                  <>
                    <p>These answers were set aside because that version has no such question. They are kept, not deleted.</p>
                    <ul>
                      {done.retiredQuestionIds.map((id) => (
                        <li key={id}>{label(id)}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>Every answer carried over.</p>
                )}
              </div>
            ) : (
              <>
                <p>{`This request is on version ${currentVersion}. Moving it is an exception: other requests stay where they are. The move is recorded with your reason.`}</p>
                {versions.isError ? <p>We could not load the published versions.</p> : null}
                <SelectField label="Move to" value={target} choices={choices} placeholder="Choose a version" onChange={setTarget} {...(asked && target === '' ? { hint: 'Choose a version.' } : {})} />
                <Field label="Reason" required {...(asked && reason.trim() === '' ? { validationMessage: 'Give a reason.', validationState: 'error' as const } : {})}>
                  <Textarea value={reason} onChange={(_, d) => setReason(d.value)} rows={3} />
                </Field>
                {problems.length > 0 ? (
                  <div role="alert">
                    <AppMessageBar intent="error" title="It was not moved.">
                      <ul>
                        {problems.map((p) => (
                          <li key={p}>{p}</li>
                        ))}
                      </ul>
                    </AppMessageBar>
                  </div>
                ) : null}
              </>
            )}
          </DialogContent>
          <DialogActions>
            {done ? (
              <AppButton variant="primary" onClick={() => onClose(true)}>
                Close
              </AppButton>
            ) : (
              <>
                <AppButton variant="secondary" onClick={() => onClose(false)}>
                  Cancel
                </AppButton>
                <AppButton variant="primary" disabledFocusable={move.isPending} onClick={move.isPending ? undefined : submit}>
                  Move request
                </AppButton>
              </>
            )}
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </AppDialog>
  );
}
