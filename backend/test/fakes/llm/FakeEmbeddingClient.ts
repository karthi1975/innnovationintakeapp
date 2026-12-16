// Test-only embedding client (ARCH-ai-assistance §4.4): hashed bag-of-words vectors, so the same text always gives the same vector
// and texts that share words give closer vectors. Nothing outside backend/test imports this.
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type EmbeddingClient, type EmbeddingRequest, type EmbeddingResponse } from '@intake/shared/ports/index';

/** FNV-1a, 32 bit. */
function fnv(s: string, seed: number): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** A unit vector: each word adds weight to two hashed slots (one signed), then the whole is normalised. */
export function fakeVector(text: string, dimensions = EMBEDDING_DIMENSIONS): Float32Array {
  const v = new Float32Array(dimensions);
  const words = text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '');
  for (const w of words) {
    v[fnv(w, 1) % dimensions]! += 1;
    v[fnv(w, 2) % dimensions]! += fnv(w, 3) % 2 === 0 ? 0.5 : -0.5;
  }
  let norm = 0;
  for (const x of v) norm += x * x;
  if (norm === 0) {
    v[0] = 1; // empty text: a fixed unit vector
    return v;
  }
  norm = Math.sqrt(norm);
  for (let i = 0; i < v.length; i += 1) v[i]! /= norm;
  return v;
}

export function cosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i]! * b[i]!;
  return dot;
}

export class FakeEmbeddingClient implements EmbeddingClient {
  readonly requests: EmbeddingRequest[] = [];
  /** Resolve this to hold a call open. */
  gate: Promise<void> | undefined;
  constructor(private readonly dimensions = EMBEDDING_DIMENSIONS) {}
  async embed(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    this.requests.push(request);
    if (this.gate) await this.gate;
    return {
      vectors: request.texts.map((t) => fakeVector(t, this.dimensions)),
      model: EMBEDDING_MODEL,
      dimensions: this.dimensions,
      usage: { inputTokens: request.texts.reduce((n, t) => n + t.split(/\s+/).filter(Boolean).length, 0) },
      latencyMs: 1,
    };
  }
}
