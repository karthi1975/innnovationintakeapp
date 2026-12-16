// Meaning ranking: cosine over stored vectors, brute force (ARCH-ai-assistance §2.0.4, §2.0.6). Pure; no AI call.

export interface VectorLike {
  vector?: Float32Array | undefined;
  vectorModel?: string | undefined;
  vectorDims?: number | undefined;
}

/** Cosine similarity; 0 for a zero vector; undefined when the lengths differ. */
export function cosine(a: Float32Array, b: Float32Array): number | undefined {
  if (a.length !== b.length) return undefined;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Both have a vector from the same model and size; a vector from another model is ignored (ARCH §2.0.2). */
export function comparable(a: VectorLike, b: VectorLike): boolean {
  return (
    a.vector !== undefined && b.vector !== undefined &&
    a.vectorModel !== undefined && a.vectorModel === b.vectorModel &&
    a.vector.length === b.vector.length &&
    (a.vectorDims === undefined || a.vectorDims === a.vector.length) &&
    (b.vectorDims === undefined || b.vectorDims === b.vector.length)
  );
}

/** Entries comparable with the subject, by cosine, best first (ties by id). */
export function rankByMeaning<E extends VectorLike & { id: string }>(subject: VectorLike, entries: readonly E[]): { id: string; cosine: number }[] {
  const out: { id: string; cosine: number }[] = [];
  for (const e of entries) {
    if (!comparable(subject, e)) continue;
    const c = cosine(subject.vector!, e.vector!);
    if (c !== undefined) out.push({ id: e.id, cosine: c });
  }
  return out.sort((a, b) => b.cosine - a.cosine || (a.id < b.id ? -1 : 1));
}
