/**
 * StepWords: the ONE place the words typed in the page's steps live (QA G3, G4, G5). It sits above the page, so it outlives "Reload" (which
 * starts the page again) and dies with the request. A step's box always shows what is stored under its key and every key press writes there:
 * there is no second copy in the step. Only Cancel, a send that went through, and leaving the page delete words.
 *
 * Which steps are open is told by the steps themselves (`setOpen`), so "is something open and typed?" is one question (`hasTyped`).
 * After a Reload (`markReload`) the page asks where it was (`resume`) and, once it has drawn, which words belong to a step that did not
 * come back (`takeOrphans`): those are shown to be copied.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';

export class StepWords<Place = unknown> {
  private where: Place | undefined;
  /** The words shown to be copied, in order. `owner` is the panel that held them (held words only): only that panel's own saved answer takes them out. */
  private parts: { text: string; owner?: object }[] = [];
  private words = new Map<string, string>();
  private open = new Set<string>();
  private answers: Record<string, unknown> = {};
  private pending: string[] = [];
  private left: readonly string[] = [];
  private listeners = new Set<() => void>();

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  /** Where the page is (its open step), told by the page; read back after a Reload. */
  remember(place: Place): void {
    this.where = place;
    this.pending = [];
  }
  private tell(): void {
    const next = [...this.words].filter(([k, t]) => t.trim() !== '' && !this.open.has(k)).map(([k]) => k);
    if (next.join('\n') !== this.left.join('\n')) this.left = next;
    this.listeners.forEach((l) => l());
  }
  /** Keys with words whose step is not open (left behind). The same array while nothing changed. */
  held = (): readonly string[] => this.left;
  /** An OPEN step has words in it (words left behind do not count). */
  openTyped(): boolean {
    return [...this.open].some((k) => this.get(k).trim() !== '');
  }
  /** The words under one key are shown to be copied, and deleted. */
  showToCopy(key: string): void {
    const text = this.get(key);
    this.words.delete(key);
    this.addPart(text);
    this.tell();
  }
  private addPart(text: string, owner?: object): void {
    if (text !== '') this.parts.push({ text, ...(owner ? { owner } : {}) });
  }
  get(key: string): string {
    return this.words.get(key) ?? '';
  }
  set(key: string, text: string): void {
    if (this.get(key) === text) return;
    this.words.set(key, text);
    this.tell();
  }
  delete(key: string): void {
    if (this.words.delete(key)) this.tell();
  }
  setOpen(key: string, on: boolean): void {
    if (on === this.open.has(key)) return;
    if (on) {
      this.open.add(key);
      this.pending = this.pending.filter((k) => k !== key);
    } else this.open.delete(key);
    this.tell();
  }
  /**
   * Some step has words in it, open or not. Words left under another key (the first domain of an add was taken out) count too: they are
   * not lost unseen, nothing is sent and the leave warning speaks while they stand. Cancel, or choosing that domain again, clears them.
   */
  hasTyped(): boolean {
    return [...this.words.values()].some((t) => t.trim() !== '');
  }
  /** The page is about to start again: remember which steps were open with words. */
  markReload(): void {
    this.pending = [...this.open].filter((k) => this.get(k).trim() !== '');
  }
  /** Where to open again after a Reload, when words were typed. */
  resume(): Place | undefined {
    return this.pending.length > 0 ? this.where : undefined;
  }
  /**
   * Once the page has drawn: words of a step that did not come back AND that the page does not offer any more (`offered`) are moved to
   * `toCopy`, to be shown, and then deleted. A step that is offered but whose box is not there yet (Details opens a moment later) keeps its
   * words and its place, so a second start of the page finds them again; the place is let go when the box is really there (`setOpen`) or the
   * person chooses another place (`remember`).
   */
  takeOrphans(offered: (key: string) => boolean = () => false): void {
    const gone = this.pending.filter((k) => !this.open.has(k) && !offered(k));
    if (gone.length === 0) return;
    this.pending = this.pending.filter((k) => !gone.includes(k));
    gone.forEach((k) => this.addPart(this.get(k)));
    gone.forEach((k) => this.words.delete(k));
    this.tell();
  }
  /** The answers typed in the stage's form and not saved, when the page is rebuilt: the new page takes them back (or shows them to copy). */
  keepAnswers(unsaved: Record<string, unknown>): void {
    this.answers = { ...this.answers, ...unsaved };
  }
  takeAnswers(): Record<string, unknown> {
    const out = this.answers;
    this.answers = {};
    return out;
  }
  private holding = new Map<string, { text: string; owner: object }>();
  private asideHeld: { text: string; owner: object }[] = [];
  /**
   * Words in the box of a panel that has not sent them (a door answer, a follow-up message, an edit), told by the panel (`owner`) as it draws.
   * An empty text only takes the panel's own entry out of this list; it never touches what is shown to be copied. Not shown while the panel is there.
   */
  hold(key: string, text: string, owner: object): void {
    if (text.trim() !== '') this.holding.set(key, { text, owner });
    else if (this.holding.get(key)?.owner === owner) this.holding.delete(key);
  }
  /**
   * A save of this panel SUCCEEDED and nothing of it is left unsaved: its words are not held, and are taken out of the box to be copied if the page
   * was built again meanwhile. Nothing else takes copied words out (a panel that only draws or closes does not, and a failed save does not).
   */
  saved(key: string, owner: object): void {
    if (this.holding.get(key)?.owner === owner) this.holding.delete(key);
    const kept = this.parts.filter((p) => p.owner !== owner);
    if (kept.length === this.parts.length) return;
    this.parts = kept;
    this.tell();
  }
  /** The page is rebuilt: what the panels still held is put aside, for the new page to show to be copied. */
  setAsideHeld(): void {
    this.asideHeld = [...this.holding.values()];
    this.holding.clear();
  }
  /** The words put aside are shown to be copied, each with the panel that held it. */
  showHeld(): void {
    for (const h of this.asideHeld) this.addPart(h.text, h.owner);
    this.asideHeld = [];
    this.tell();
  }
  /** Words that could not come back to a place are shown, once, to be copied. */
  addToCopy(text: string): void {
    this.addPart(text);
    this.tell();
  }
  /** The words to be copied, or null. */
  toCopy = (): string | null => (this.parts.length === 0 ? null : this.parts.map((p) => p.text).join('\n\n'));
  doneCopying(): void {
    this.parts = [];
    this.tell();
  }
}

export const StepWordsContext = createContext<StepWords | null>(null);
export const useStepWords = (): StepWords | null => useContext(StepWordsContext);

/** What is stored under a key, kept up to date. Empty when there is no store. */
export function useWordsOf(store: StepWords | null, key: string | undefined): string {
  return useSyncExternalStore(
    store?.subscribe ?? NO_SUBSCRIBE,
    () => (store && key !== undefined ? store.get(key) : ''),
    () => '',
  );
}
const NO_SUBSCRIBE = (): (() => void) => () => undefined;
