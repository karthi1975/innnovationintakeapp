/** After "Assign to me" the button is gone: the cursor goes to the line that now says "Assigned to you", not to the top of the page (QA G10). */
import { useCallback, useEffect, useRef } from 'react';

export function useAssignFocus(assignedToMe: boolean, assign: () => Promise<void>) {
  const line = useRef<HTMLSpanElement>(null);
  const wanted = useRef(false);
  useEffect(() => {
    if (assignedToMe && wanted.current) {
      wanted.current = false;
      line.current?.focus();
    }
  }, [assignedToMe]);
  const press = useCallback(() => {
    wanted.current = true;
    void assign();
  }, [assign]);
  return [line, press] as const;
}
