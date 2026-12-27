/**
 * Words that cannot be saved yet: a text that fails its check, a contact or a condition that is not finished, and what the server refused. They are not sent until they change. This keeps them
 * in the page's memory (not in storage), per item and field, so another item can be opened and they are there on return. A field forgets its words
 * when they are sent, when the saved value is put back, or when its row is taken away; the page forgets them on discard, when the item is
 * removed, and when the person takes a colleague's version of the item (`useKeptStore`); words typed after that choice stay.
 */
import type { Condition } from '@intake/shared/definitions/types';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { GroupRow } from './conditionModel.ts';
import { moment, useTypingApi } from './typing.ts';

export class KeptStore {
  private readonly words = new Map<string, Map<string, { words: unknown; at: number }>>();
  private readonly listeners = new Set<() => void>();
  /** The items that have words. A new set only when the items change. */
  private items: ReadonlySet<string> = new Set();

  get(item: string, field: string): unknown {
    return this.words.get(item)?.get(field)?.words;
  }
  /** When these words were typed (`moment`); 0 without words. */
  typedAt(item: string, field: string): number {
    return this.words.get(item)?.get(field)?.at ?? 0;
  }
  fieldsOf(item: string): string[] {
    return [...(this.words.get(item)?.keys() ?? [])];
  }
  keep(item: string, field: string, words: unknown, at: number): void {
    const fields = this.words.get(item) ?? new Map<string, { words: unknown; at: number }>();
    this.words.set(item, fields.set(field, { words, at }));
    this.tell();
  }
  /** One field, or without `field` the whole item. */
  forget(item: string, field?: string): void {
    const fields = this.words.get(item);
    if (!fields) return;
    if (field !== undefined) fields.delete(field);
    if (field === undefined || fields.size === 0) this.words.delete(item);
    this.tell();
  }
  /** Forgets, of each item, the words typed before the moment its shown version was replaced. */
  giveWay(replacedAt: (item: string) => number): void {
    for (const [item, fields] of [...this.words]) {
      for (const [field, { at }] of [...fields]) if (at <= replacedAt(item)) fields.delete(field);
      if (fields.size === 0) this.words.delete(item);
    }
    this.tell();
  }
  clear(): void {
    this.words.clear();
    this.tell();
  }
  /** Forgets the items that are not among these. */
  only(items: ReadonlySet<string>): void {
    for (const item of [...this.words.keys()]) if (!items.has(item)) this.words.delete(item);
    this.tell();
  }
  readonly itemsNow = (): ReadonlySet<string> => this.items;
  readonly subscribe = (heard: () => void): (() => void) => {
    this.listeners.add(heard);
    return () => void this.listeners.delete(heard);
  };
  private tell(): void {
    if (this.words.size === this.items.size && [...this.words.keys()].every((k) => this.items.has(k))) return;
    this.items = new Set(this.words.keys());
    this.listeners.forEach((heard) => heard());
  }
}

export interface KeptPlace {
  store: KeptStore;
  /** The entity key of the item on screen. */
  item: string;
  /** False once the item itself has left the screen: its fields then go with it, and their words stay. */
  isHere: () => boolean;
}

export const KeptContext = createContext<KeptPlace | null>(null);

/** The place for the fields of one item. Give the provider's element the item as its key. */
export function useKeptPlace(store: KeptStore, item: string): KeptPlace {
  const here = useRef(true);
  useLayoutEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const isHere = useCallback(() => here.current, []);
  return useMemo(() => ({ store, item, isHere }), [store, item, isHere]);
}

export interface KeptField<T> {
  /** What was kept when this field came on screen. */
  first: T | undefined;
  /** What is kept at this moment. */
  now: () => T | undefined;
  /** When the words that were kept then had been typed. */
  firstAt: number;
  /** Whether words are kept now, and were typed after what is shown was last replaced. */
  stays: () => boolean;
  /** `at`: when they were typed; without it, now. */
  keep: (words: T, at?: number) => void;
  forget: () => void;
}

/** The words of one field of the item on screen. Without a place (a test, another page) nothing is kept. */
export function useKept<T>(field: string): KeptField<T> {
  const place = useContext(KeptContext);
  const [first] = useState(() => place?.store.get(place.item, field) as T | undefined);
  const now = useCallback((): T | undefined => place?.store.get(place.item, field) as T | undefined, [place, field]);
  const [firstAt] = useState(() => place?.store.typedAt(place.item, field) ?? 0);
  const { resets } = useTypingApi();
  const stays = useCallback((): boolean => place !== null && place.store.typedAt(place.item, field) > resets, [place, field, resets]);
  const keep = useCallback((words: T, at = moment()): void => place?.store.keep(place.item, field, words, at), [place, field]);
  const forget = useCallback((): void => place?.store.forget(place.item, field), [place, field]);
  // Its row was taken away while the item stays: there is no place left to show the words.
  const store = place?.store;
  const item = place?.item;
  const isHere = place?.isHere;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      queueMicrotask(() => {
        if (!mounted.current && isHere?.() === true && item !== undefined) store?.forget(item, field);
      });
    };
  }, [store, item, isHere, field]);
  return useMemo(() => ({ first, now, firstAt, stays, keep, forget }), [first, now, firstAt, stays, keep, forget]);
}

/** For a part that is opened only when needed: whether a field inside it had words when this came on screen. */
export function useHadKept(field: string): boolean {
  const place = useContext(KeptContext);
  const [had] = useState(() => place?.store.get(place.item, field) !== undefined);
  return had;
}

/** For the page: the store, and the items that have words now. `items` are all that exist, or null while that is not certain (a save is on its way). `replacedAt`: when what is shown of an item was last replaced. */
export function useKeptStore(items: ReadonlySet<string> | null, replacedAt: (item: string) => number): { store: KeptStore; kept: ReadonlySet<string> } {
  const [store] = useState(() => new KeptStore());
  const kept = useSyncExternalStore(store.subscribe, store.itemsNow);
  useEffect(() => {
    if (items) store.only(items);
  }, [store, items]);
  useEffect(() => {
    store.giveWay(replacedAt);
  }, [store, replacedAt]);
  return { store, kept };
}

/** Said when a condition that was not finished cannot come back, because its rule is another one now. */
export const RULE_CHANGED = 'The rule changed while you were typing, so the condition that was not finished was cleared.';
/** What the rule builder keeps: its rows, and the rule they were begun on (`ruleSig`). */
export interface KeptRows {
  rows: GroupRow;
  reason: string;
  saved: string;
  /** Why the server refused them. */
  said?: string | undefined;
}
/** Tells one rule from another. */
export const ruleSig = (c: Condition | null | undefined): string => JSON.stringify(c ?? null);
