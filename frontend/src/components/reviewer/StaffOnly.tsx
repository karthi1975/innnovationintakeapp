/**
 * StaffOnly: shows its children to the intake team and the plain "not available" page to everyone else. It
 * waits for the signed-in person's roles before drawing anything, so a submitter never causes a staff read.
 * The server checks the role again on every call; this only keeps a screen from being drawn for no reason.
 */
import { Spinner } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { isStaff, meUnreadable, useMe } from '../../hooks/queries/useMe.ts';
import { NotAvailable } from './NotAvailable.tsx';
import { AppButton, AppMessageBar } from '../common/index.ts';

export function StaffOnly({ children }: { children: ReactNode }) {
  const me = useMe();
  if (me.isPending) return <Spinner label="Loading…" labelPosition="after" />;
  if (meUnreadable(me) || me.data === undefined) {
    return (
      <div role="alert">
        <AppMessageBar intent="error" title="We could not check who you are.">
          <AppButton variant="secondary" onClick={() => void me.refetch()}>
            Try again
          </AppButton>
        </AppMessageBar>
      </div>
    );
  }
  return isStaff(me.data.roles) ? <>{children}</> : <NotAvailable />;
}
