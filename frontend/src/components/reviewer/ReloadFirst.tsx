/**
 * ReloadFirst: the short reason beside a button that waits because it is not known whether an earlier step was taken. It leads to the notice
 * that has Reload, which may be at the other end of the page.
 */
import { AppInlineButton } from '../common/index.ts';

function toNotice(): void {
  const notice = document.querySelector<HTMLElement>('[data-lost-notice]');
  notice?.focus({ preventScroll: true });
  notice?.scrollIntoView?.({ block: 'center' });
}

export function ReloadFirst() {
  return <AppInlineButton onClick={toNotice}>First, press Reload.</AppInlineButton>;
}
