/**
 * AdminOnly: shows its children to administrators and the plain "not available to you" page to everyone else, without
 * reading anything else first. The server checks the admin role again on every admin call.
 */
import { Spinner } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { isAdmin, meUnreadable, useMe } from '../../hooks/queries/useMe.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { NotAvailable } from './NotAvailable.tsx';

export function AdminOnly({ children }: { children: ReactNode }) {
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
  return isAdmin(me.data.roles) ? <>{children}</> : <NotAvailable />;
}
