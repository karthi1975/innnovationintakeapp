/**
 * The start page by role, decided from the person's role data (never a persona id): the intake team lands on the
 * work queue; a person who reviews for at least one IT domain, and is not intake staff, lands on the Domain queue
 * (their work, audit A5); everyone else on Home. Only "/" is decided here: a link to any other page opens that page.
 * Home stays one click away for a reviewer (the menu's Home goes to /home).
 */
import { Spinner, makeStyles } from '@fluentui/react-components';
import { useEffect } from 'react';
import { Navigate } from 'react-router';
import { isStaff, useMe } from '../hooks/queries/useMe.ts';
import { Home } from './Home/index.ts';
import { Queue } from './Queue/index.ts';

/** Where the person lands, from `/api/me`. Staff: the work queue; domain reviewer: the Domain queue; else Home. */
export const landingFor = (me: { roles: readonly string[]; domains: readonly string[] }): 'queue' | 'domains' | 'home' =>
  isStaff(me.roles) ? 'queue' : me.domains.length > 0 ? 'domains' : 'home';

/**
 * After a redirect nothing has focus: put it on the new page's heading so a keyboard or screen reader user starts there.
 * This component unmounts with the redirect, so the wait is not cancelled on unmount; it stops by itself.
 */
const useStyles = makeStyles({ noRing: { outlineStyle: 'none' } });

function RedirectTo({ to }: { to: string }) {
  const styles = useStyles();
  useEffect(() => {
    let tries = 0;
    const attempt = (): void => {
      const h1 = document.querySelector('h1');
      if (h1) {
        h1.setAttribute('tabindex', '-1');
        // Focus put here by the page, not by a key: no ring, as on every other page's heading.
        h1.classList.add(...styles.noRing.split(' '));
        h1.focus();
      } else if (tries < 40) {
        tries += 1;
        setTimeout(attempt, 25);
      }
    };
    setTimeout(attempt, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, on the redirect
  }, []);
  return <Navigate to={to} replace />;
}

export function Landing() {
  const me = useMe();
  if (me.isPending) return <Spinner label="Loading…" labelPosition="after" />;
  // If who you are cannot be read, Home is the safe page: it is the submitter's own requests.
  const where = me.isSuccess ? landingFor(me.data) : 'home';
  if (where === 'queue') return <Queue />;
  if (where === 'domains') return <RedirectTo to="/domains" />;
  return <Home />;
}
