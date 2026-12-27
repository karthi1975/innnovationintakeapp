/** The edits of each item that are sent, or stand in line to be sent, with what the person saw of the item when making them. */
export class OnWay {
  private readonly items = new Map<string, number[]>();

  has(item: string): boolean {
    return this.items.has(item);
  }
  /** What a further edit of the item is judged from: never from more than the one before it, which may still be refused for a change the person was not told of. */
  lowest(item: string, seen: number): number {
    return Math.min(seen, ...(this.items.get(item) ?? []));
  }
  /** Until `work` is done, the item has an edit on its way. */
  track<T>(item: string, seen: number, work: Promise<T>): Promise<T> {
    this.items.set(item, [...(this.items.get(item) ?? []), seen]);
    return work.finally(() => {
      const left = [...(this.items.get(item) ?? [])];
      left.splice(left.indexOf(seen), 1);
      if (left.length > 0) this.items.set(item, left);
      else this.items.delete(item);
    });
  }
}
