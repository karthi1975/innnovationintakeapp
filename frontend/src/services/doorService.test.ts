// The door draft suggestions as the page receives them: the id of the answer each quote was found in must survive the mapping
// (ARCH-evidence-desk ADR-E3, T12). It is optional, because drafts made before it was stored do not have one.
import { afterEach, describe, expect, it } from 'vitest';
import { answerSuggestion, briefSuggestion, comparisonSuggestion, FakeDoorsApi } from '../test/fakeDoorsApi.ts';
import { doorService } from './doorService.ts';

let doors: FakeDoorsApi | undefined;
afterEach(() => doors?.uninstall());

async function read(...items: Parameters<FakeDoorsApi['suggestions']['push']>) {
  doors = new FakeDoorsApi([]);
  doors.suggestions = items;
  doors.install();
  return doorService.draftSuggestions('r1');
}

describe('doorService.draftSuggestions keeps the id of the answer a quote was found in', () => {
  it('on a brief point', async () => {
    const [point] = await read(briefSuggestion('b1', 'data.intake', 'A point.', 'the words', 'Which tables?', 'dq.a'));
    expect(point).toMatchObject({ kind: 'brief', quote: 'the words', quoteLabel: 'Which tables?', quoteQuestionId: 'dq.a' });
  });

  it('on the words from this request in a comparison, and not on the past request side', async () => {
    const [c] = await read(
      comparisonSuggestion('c1', 'data.intake', { requestId: 'p1', point: 'Alike.', quoteHere: 'here words', quoteThere: 'there words', quoteHereQuestionId: 'dq.b' }),
    );
    expect(c).toMatchObject({ kind: 'comparison', quoteHere: 'here words', quoteHereQuestionId: 'dq.b' });
    expect(Object.keys(c ?? {})).not.toContain('quoteThereQuestionId');
    expect(Object.keys(c ?? {})).not.toContain('quoteQuestionId');
  });

  it('on a drafted answer', async () => {
    const [a] = await read(answerSuggestion('s1', 'data.intake', 'dq.a', 'Admissions tables', 'admissions data', 'strat.problem'));
    expect(a).toMatchObject({ questionId: 'dq.a', value: 'Admissions tables', quote: 'admissions data', quoteQuestionId: 'strat.problem' });
  });

  it('leaves the field out when the server did not send it (a draft made before it existed)', async () => {
    const [b, c, a] = await read(
      briefSuggestion('b1', 'data.intake', 'A point.', 'the words'),
      comparisonSuggestion('c1', 'data.intake', { requestId: 'p1', point: 'Alike.', quoteHere: 'here', quoteThere: 'there' }),
      answerSuggestion('s1', 'data.intake', 'dq.a', 'x', 'y'),
    );
    for (const item of [b, c, a]) {
      expect(Object.keys(item ?? {})).not.toContain('quoteQuestionId');
      expect(Object.keys(item ?? {})).not.toContain('quoteHereQuestionId');
    }
  });

  it('does not invent an id for a comparison with no words from this request', async () => {
    const [c] = await read(comparisonSuggestion('c1', 'data.intake', { requestId: 'p1', point: 'Alike.', quoteThere: 'there', quoteHereQuestionId: 'dq.b' }));
    expect(Object.keys(c ?? {})).not.toContain('quoteHereQuestionId');
  });
});
