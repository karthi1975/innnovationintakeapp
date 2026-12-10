/** The start page by role: the intake team lands on the work queue, everyone else on Home. */
import { Spinner } from '@fluentui/react-components';
import { isStaff, useMe } from '../hooks/queries/useMe.ts';
import { Home } from './Home/index.ts';
import { Queue } from './Queue/index.ts';

export function Landing() {
  const me = useMe();
  if (me.isPending) return <Spinner label="Loading…" labelPosition="after" />;
  // If who you are cannot be read, Home is the safe page: it is the submitter's own requests.
  return me.isSuccess && isStaff(me.data.roles) ? <Queue /> : <Home />;
}
