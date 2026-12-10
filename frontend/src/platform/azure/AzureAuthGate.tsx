import { AppMessageBar } from '../../components/common/index.ts';

/** Stub until T32: says plainly that sign-in is not set up, rather than failing silently. */
export function AzureAuthGate() {
  return (
    <AppMessageBar intent="warning" title="Sign-in is not set up in this build yet.">
      Azure sign-in arrives in a later release. Nothing you do here is saved.
    </AppMessageBar>
  );
}
