// Merging by rank: reciprocal rank fusion (ARCH-ai-assistance §2.0.1). Pure.

export const RRF_K = 60;

/** Each id scores the sum of 1 / (60 + rank) over the lists it is in (rank starts at 1). Best first, ties by id. */
export function rrf(lists: readonly (readonly string[])[], k: number = RRF_K): { id: string; score: number }[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)));
  }
  return [...scores].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
}
