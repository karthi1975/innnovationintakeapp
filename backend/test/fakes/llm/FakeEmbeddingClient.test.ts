import { describe, expect, it } from 'vitest';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL } from '@intake/shared/ports/index';
import { FakeEmbeddingClient, cosine } from './FakeEmbeddingClient.ts';

describe('FakeEmbeddingClient', () => {
  const fake = new FakeEmbeddingClient();
  const embed = async (t: string): Promise<Float32Array> => (await fake.embed({ texts: [t] })).vectors[0]!;

  it('returns one unit vector of the right size per text, in order', async () => {
    const res = await fake.embed({ texts: ['alpha beta', 'gamma'] });
    expect(res.vectors).toHaveLength(2);
    expect(res.model).toBe(EMBEDDING_MODEL);
    expect(res.dimensions).toBe(EMBEDDING_DIMENSIONS);
    for (const v of res.vectors) {
      expect(v.length).toBe(EMBEDDING_DIMENSIONS);
      expect(cosine(v, v)).toBeCloseTo(1, 5);
    }
  });

  it('is deterministic: the same text gives the same vector, ignoring case and punctuation', async () => {
    expect(await embed('Shift coverage report')).toEqual(await embed('shift, coverage report!'));
  });

  it('texts sharing words are closer than texts sharing none', async () => {
    const a = await embed('automated text reminders for patients about appointments');
    const near = await embed('text reminders for appointments');
    const far = await embed('quarterly parking permit renewal workflow');
    expect(cosine(a, near)).toBeGreaterThan(cosine(a, far));
    expect(cosine(a, near)).toBeGreaterThan(0.5);
    expect(Math.abs(cosine(a, far))).toBeLessThan(0.2);
  });

  it('handles empty text and records requests', async () => {
    const f = new FakeEmbeddingClient();
    const v = (await f.embed({ texts: [''] })).vectors[0]!;
    expect(cosine(v, v)).toBeCloseTo(1, 5);
    expect(f.requests).toHaveLength(1);
  });
});
