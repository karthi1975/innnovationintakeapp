/** Two things the editor page does besides editing: reading the draft again, and taking a phone's person to the editor after a choice in the outline. */
import { type RefObject } from 'react';
import type { DraftEditor } from '../../components/admin/useDraftEditor.ts';
import { adminService } from '../../services/adminService.ts';

export function useEditorReads(typeId: string, editor: DraftEditor, unsaved: boolean, regionRef: RefObject<HTMLDivElement | null>) {
  // Reading the draft again never drops an edit of mine that is not saved yet; when it cannot be read, it says so (the caller shows it) and can be asked again.
  const readAgain = async (): Promise<boolean> => {
    if (unsaved) return false;
    try {
      const r = await adminService.getDraft(typeId);
      if (!r.draft) return false;
      editor.adopt(r.draft);
      return true;
    } catch {
      return false;
    }
  };
  // On a phone an item chosen in the outline brings its editor into view, with the cursor on its heading.
  // The chosen item draws a frame or two later; wait for its heading (a few frames at most), then bring it into view and put the cursor there.
  const focusEditor = (): void => {
    let frames = 0;
    const step = (): void => {
      frames += 1;
      const region = regionRef.current;
      const heading = region?.querySelector<HTMLElement>('h1, h2, h3');
      if (!heading && frames < 20) {
        requestAnimationFrame(step);
        return;
      }
      // Scroll to the folded outline line just above the editor, so the one line and the heading are both in view.
      const above = region?.parentElement?.querySelector('nav');
      if (typeof above?.scrollIntoView === 'function') above.scrollIntoView({ block: 'start' });
      if (heading) {
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      } else region?.focus({ preventScroll: true });
    };
    requestAnimationFrame(() => requestAnimationFrame(step));
  };
  return { readAgain, focusEditor };
}
