/**
 * AppButtonLink: a link that is drawn as an `AppButton` (a link goes somewhere, a button does something; this one goes, and is the main
 * action of the place, such as "Record decision" which opens the page where the decision is recorded). It is the same Fluent button with
 * `as="a"`, so its look is `AppButton`'s own, and a press goes through the router. A press with a modifier key, or a middle press, is the
 * browser's (a new tab).
 */
import { useHref, useLinkClickHandler, type To } from 'react-router';
import type { MouseEvent } from 'react';
import { AppButton, type AppButtonProps } from './AppButton.tsx';

export interface AppButtonLinkProps extends Omit<AppButtonProps, 'onClick' | 'href'> {
  to: To;
}

export function AppButtonLink({ to, ...rest }: AppButtonLinkProps) {
  const href = useHref(to);
  const go = useLinkClickHandler<HTMLAnchorElement>(to);
  // `AppButton` leaves `as` out of its type so that a button is always a button; the one place that is a link is this part.
  const asLink = { as: 'a', href, onClick: (e: MouseEvent<HTMLAnchorElement>) => go(e) } as object;
  return <AppButton {...rest} {...asLink} />;
}
