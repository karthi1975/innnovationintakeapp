/**
 * Which groups of the outline are open, and its search. What is open is remembered for the browser session, for each request type. A search shows
 * every group with a match as open and changes nothing that is remembered, so clearing it puts the outline back as it was.
 */
import { useEffect, useState } from 'react';
import { keyOfSelection, type Selection } from './editorModel.ts';
import { holdersOf, QUESTIONS, rowsOf, searchOutline, type OutlineGroup } from './outlineModel.ts';

const place = (typeId: string): string => `intake.outline.${typeId}`;

/** A browser may refuse to keep anything; the outline then only forgets. */
function read(typeId: string): string[] | null {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(place(typeId)) ?? 'null');
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : null;
  } catch {
    return null;
  }
}
function keep(typeId: string, open: ReadonlySet<string>): void {
  try {
    sessionStorage.setItem(place(typeId), JSON.stringify([...open]));
  } catch {
    // Not kept: nothing else depends on it.
  }
}

export interface Outline {
  term: string;
  setTerm: (term: string) => void;
  searching: boolean;
  /** What is listed: everything, or only what the search found. */
  shown: OutlineGroup[];
  results: number;
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  allOpen: boolean;
  toggleAll: () => void;
  /** The groups that hold the selected item. */
  holders: readonly string[];
}

/** `reveal` changes when the selected item must be shown again although the selection is the same ("Go to it" on the open item). */
export function useOutline(typeId: string, groups: readonly OutlineGroup[], selected: Selection | null, reveal: number): Outline {
  const holders = holdersOf(groups, selected);
  const [term, setTermState] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set([...(read(typeId) ?? (selected === null ? [QUESTIONS] : [])), ...holders]));
  // Closed by hand while a search shows everything open. Another search starts afresh.
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const setTerm = (next: string): void => {
    setTermState(next);
    setShut(new Set());
  };

  const searching = term.trim() !== '';
  const shown = searchOutline(groups, term);
  const now = `${selected?.area ?? ''} ${selected?.id ?? ''} ${reveal}`;
  const [seen, setSeen] = useState(now);
  if (seen !== now) {
    setSeen(now);
    if (holders.some((h) => !open.has(h))) setOpen(new Set([...open, ...holders]));
    if (holders.some((h) => shut.has(h))) setShut(new Set([...shut].filter((x) => !holders.includes(x))));
    if (searching && selected !== null && selected.area !== 'newQuestion' && !shown.some((g) => rowsOf(g).some((r) => r.key === keyOfSelection(selected)))) setTerm('');
  }
  useEffect(() => keep(typeId, open), [typeId, open]);

  const isOpen = (id: string): boolean => (searching ? !shut.has(id) : open.has(id));
  const flip = (s: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]);
  const ids = [QUESTIONS, ...shown.map((g) => g.id)];
  const allOpen = ids.every(isOpen);
  return {
    term,
    setTerm,
    searching,
    shown,
    results: shown.reduce((n, g) => n + rowsOf(g).length, 0),
    isOpen,
    toggle: (id) => (searching ? setShut((s) => flip(s, id)) : setOpen((s) => flip(s, id))),
    allOpen,
    // Closing all leaves the names of the sections: they are the outline.
    toggleAll: () => {
      const closed = ids.filter((id) => id !== QUESTIONS);
      if (searching) setShut(new Set(allOpen ? closed : []));
      else setOpen(new Set(allOpen ? [QUESTIONS] : ids));
    },
    holders,
  };
}
