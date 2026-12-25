/**
 * ReviewerOnly: shows its children to a reviewer of at least one IT domain, and the plain "not available" page to everyone else. The server checks the domain on every call.
 */
import { Spinner } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { meUnreadable, useMe } from '../../hooks/queries/useMe.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { NotAvailable } from '../reviewer/NotAvailable.tsx';

export function ReviewerOnly({ children }: { children: ReactNode }) {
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
  return me.data.domains.length > 0 ? <>{children}</> : <NotAvailable />;
}
