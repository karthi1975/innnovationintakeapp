/**
 * "Show them." and "The list has changed. Show it." are buttons that disappear when pressed, so focus would fall to the page. After the list
 * is drawn, focus goes to the first of the new or changed requests that is on the list (its link), or else to the heading of the first group.
 */
export function focusAfterShow(ids: readonly string[]): void {
  setTimeout(() => {
    const links = Array.from(document.querySelectorAll<HTMLElement>('a[data-request-id]'));
    for (const id of ids) {
      const link = links.find((l) => l.getAttribute('data-request-id') === id);
      if (link) {
        link.focus();
        return;
      }
    }
    document.querySelector<HTMLElement>('h2[data-list-heading]')?.focus();
  }, 0);
}
