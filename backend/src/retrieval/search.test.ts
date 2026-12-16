import { describe, expect, it } from 'vitest';
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL, type RequestIndexEntry } from '@intake/shared/ports/index';
import { IT_REQUEST_DEFINITION } from '@intake/shared/definitions/seed/index';
import type { Definition } from '@intake/shared/definitions/types';
import { indexText, termCounts } from './indexText.ts';
import { search, filterEntries, type LiveText, type SearchSubject } from './search.ts';
import { THRESHOLDS, type Thresholds } from './thresholds.ts';

// Test vectors have 2 dimensions; the threshold set names that size so they are comparable (the shipped pair is -large, 3,072).
const TAU: Thresholds = { tauWords: 0.05, tauMeaning: 0.8, meaningDims: 2 };
const v = (...n: number[]) => new Float32Array(n);

interface Fx { id: string; text: string; vector?: Float32Array; domains?: string[] }
const entry = (f: Fx): RequestIndexEntry => ({
  id: f.id, reference: `ITR-${f.id}`, ...termCounts({ text: f.text, title: '' }), fieldsHash: 'h', indexedAt: '2026-01-01T00:00:00Z' as never,
  access: { domains: (f.domains ?? []) as never }, stage: 'decided', submittedAt: '2026-01-01T00:00:00Z' as never, submissionVersion: 1,
  ...(f.vector ? { vector: f.vector, vectorModel: EMBEDDING_MODEL, vectorDims: f.vector.length } : {}),
});
const subjectOf = (f: Fx): SearchSubject => {
  const e = entry(f);
  return { id: e.id, terms: e.terms, length: e.length, vector: e.vector, vectorModel: e.vectorModel, vectorDims: e.vectorDims };
};
const texts = (fx: Fx[]) => new Map(fx.map((f) => [f.id, f.text]));
const run = async (subject: Fx, others: Fx[], extra: Partial<Parameters<typeof search>[0]> = {}) => {
  const t = texts([subject, ...others]);
  const live = (id: string): LiveText | undefined => (t.has(id) ? { text: t.get(id)! } : undefined);
  return search({
    subject: subjectOf(subject), subjectLive: live(subject.id)!, entries: others.map(entry), scope: { kind: 'staff' },
    thresholds: TAU, resolve: live, ...extra,
  });
};

const SUBJECT = { id: 's', text: 'Text reminders before a visit for patients' };
const PARAPHRASE = { id: 'para', text: 'SMS notifications ahead of appointments' };
const UNRELATED = { id: 'unrel', text: 'Lighting sensors for a parking garage' };

describe('search: words and meaning', () => {
  it('words only: an exact-name pair is found, a paraphrase is not', async () => {
    const subject = { id: 's', text: 'Upgrade the Zorbex scheduling platform' };
    const exact = { id: 'exact', text: 'Zorbex scheduling platform replacement' };
    const r = await run(subject, [exact, { ...PARAPHRASE, text: 'SMS notifications ahead of appointments' }, UNRELATED]);
    expect(r.rankedBy).toBe('words');
    expect(r.matches.map((m) => m.id)).toEqual(['exact']);
    expect(r.matches[0]).toMatchObject({ matchedBy: 'words', explanation: { kind: 'phrases' } });
    const para = await run(SUBJECT, [PARAPHRASE, UNRELATED]);
    expect(para.matches).toEqual([]);
  });

  it('hybrid: a paraphrase only vectors catch is returned, explained by excerpts labelled similar in meaning', async () => {
    const t = new Map([['s', 'Reminders: text reminders before a visit. Patients forget.'], ['para', 'Notes: SMS notifications ahead of appointments. Fewer no-shows.']]);
    const subject = { ...SUBJECT, vector: v(1, 0, 0) };
    const others = [{ ...PARAPHRASE, vector: v(0.95, 0.3, 0) }, { ...UNRELATED, vector: v(0, 0, 1) }];
    const r = await search({
      subject: subjectOf(subject), subjectLive: { text: t.get('s')! }, entries: others.map(entry), scope: { kind: 'staff' }, thresholds: { ...TAU, meaningDims: 3 },
      resolve: (id) => (t.has(id) ? { text: t.get(id)! } : { text: 'Lighting sensors for a parking garage' }),
    });
    expect(r.rankedBy).toBe('wordsAndMeaning');
    expect(r.matches.map((m) => m.id)).toEqual(['para']);
    expect(r.matches[0]).toMatchObject({ matchedBy: 'meaning', explanation: { kind: 'meaning', label: 'Similar in meaning; no shared words' } });
  });

  it('hybrid: an exact-name pair only words catch is kept even when the vectors disagree', async () => {
    const subject = { id: 's', text: 'Upgrade the Zorbex scheduling platform', vector: v(1, 0) };
    const exact = { id: 'exact', text: 'Zorbex scheduling platform replacement', vector: v(0, 1) };
    const r = await run(subject, [exact, { ...UNRELATED, vector: v(0, 1) }]);
    expect(r.matches.map((m) => m.id)).toEqual(['exact']);
    expect(r.matches[0]!.matchedBy).toBe('words');
    expect(r.matches[0]!.explanation.kind).toBe('phrases');
  });

  it('a match by both is labelled so, and ranks above one by words alone', async () => {
    const subject = { id: 's', text: 'badge printers for the front desk', vector: v(1, 0) };
    const both = { id: 'both', text: 'badge printers at front desk', vector: v(1, 0.1) };
    const wordsOnly = { id: 'wo', text: 'badge printers', vector: v(0, 1) };
    const r = await run(subject, [wordsOnly, both, UNRELATED]);
    expect(r.matches.map((m) => [m.id, m.matchedBy])).toEqual([['both', 'wordsAndMeaning'], ['wo', 'words']]);
    expect(r.matches.map((m) => m.rank)).toEqual([1, 2]);
  });

  it('ignores vectors from another model', async () => {
    const subject = { ...SUBJECT, vector: v(1, 0) };
    const other = { ...entry({ ...PARAPHRASE, vector: v(1, 0) }), vectorModel: 'old-model' };
    const t = texts([subject, PARAPHRASE]);
    const r = await search({ subject: subjectOf(subject), subjectLive: { text: SUBJECT.text }, entries: [other], scope: { kind: 'staff' }, thresholds: TAU, resolve: (id) => ({ text: t.get(id)! }) });
    expect(r.rankedBy).toBe('words');
    expect(r.matches).toEqual([]);
  });

  it('every result carries an explanation, and takes only the top k', async () => {
    const others = Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, text: `badge printers variant${i} desk` }));
    const r = await run({ id: 's', text: 'badge printers desk' }, [...others, UNRELATED]);
    expect(r.matches).toHaveLength(5);
    for (const m of r.matches) expect(m.explanation.kind).toBeDefined();
    const d = await run({ id: 's', text: 'badge printers desk' }, others.map((o) => ({ ...o, domains: ['security'] })), { scope: { kind: 'domain', domain: 'security' } });
    expect(d.matches).toHaveLength(3);
  });
});

describe('search: thresholds', () => {
  const subject = { id: 's', text: 'Upgrade the Zorbex scheduling platform', vector: v(1, 0) };
  const exact = { id: 'exact', text: 'Zorbex scheduling platform replacement', vector: v(1, 0) };

  it('the shipped thresholds: words 0.48 (IR-A11) and meaning 0.58 for text-embedding-3-large, 3,072 dimensions (IR-A12)', async () => {
    expect(THRESHOLDS.tauWords).toBe(0.48);
    expect(THRESHOLDS.tauMeaning).toBe(0.58);
    expect(EMBEDDING_MODEL).toBe('text-embedding-3-large');
    expect(EMBEDDING_DIMENSIONS).toBe(3072);
    const big = (...head: number[]) => { const a = new Float32Array(EMBEDDING_DIMENSIONS); head.forEach((x, i) => { a[i] = x; }); return a; };
    const paraphrase = { id: 'para', text: 'SMS notifications ahead of appointments', vector: big(1, 0) };
    const s = { id: 's', text: 'Upgrade the Zorbex scheduling platform', vector: big(1, 0) };
    const r = await run(s, [paraphrase], { thresholds: THRESHOLDS });
    expect(r.rankedBy).toBe('wordsAndMeaning');
    expect(r.matches.map((m) => [m.id, m.matchedBy])).toEqual([['para', 'meaning']]);
    expect((await run(s, [paraphrase], { thresholds: undefined as never })).matches.map((m) => m.id)).toEqual(['para']);
  });

  it('the threshold is tied to its model: a vector of another model or size is never compared, even when both sides match each other', async () => {
    const mk = (n: number) => Object.assign(new Float32Array(n), { 0: 1 });
    const s = { id: 's', text: 'Upgrade the Zorbex scheduling platform' };
    const subj = (n: number) => ({ ...s, vector: mk(n) });
    const other = (n: number, model: string) => ({ ...entry({ id: 'para', text: 'SMS notifications ahead of appointments', vector: mk(n) }), vectorModel: model, vectorDims: n });
    const t = texts([s, { id: 'para', text: 'SMS notifications ahead of appointments' }]);
    const call = (subject: ReturnType<typeof subj>, e: RequestIndexEntry, subjectModel: string) => search({
      subject: { ...subjectOf(subject), vectorModel: subjectModel, vectorDims: subject.vector.length }, subjectLive: { text: s.text },
      entries: [e], scope: { kind: 'staff' }, thresholds: THRESHOLDS, resolve: (id) => ({ text: t.get(id)! }),
    });
    // Both made by -small (1,536): same model, same size, identical vectors, yet not compared: words only, and no word is shared.
    const small = await call(subj(1536), other(1536, 'text-embedding-3-small'), 'text-embedding-3-small');
    expect(small.rankedBy).toBe('words');
    expect(small.matches).toEqual([]);
    // Right model name, wrong size.
    const wrongSize = await call(subj(EMBEDDING_DIMENSIONS), other(1536, EMBEDDING_MODEL), EMBEDDING_MODEL);
    expect(wrongSize.rankedBy).toBe('words');
    // The shipped pair is compared.
    const right = await call(subj(EMBEDDING_DIMENSIONS), other(EMBEDDING_DIMENSIONS, EMBEDDING_MODEL), EMBEDDING_MODEL);
    expect(right.rankedBy).toBe('wordsAndMeaning');
    expect(right.matches.map((m) => m.matchedBy)).toEqual(['meaning']);
  });

  it('tauWords unset leaves the meaning path; tauMeaning unset leaves the words path', async () => {
    expect((await run(subject, [exact], { thresholds: { tauWords: null, tauMeaning: 0.8, meaningDims: 2 } })).matches[0]!.matchedBy).toBe('wordsAndMeaning'); // shared phrases are shown, so not "meaning" alone
    expect((await run(subject, [exact], { thresholds: { tauWords: 0.05, tauMeaning: null } })).matches[0]!.matchedBy).toBe('words');
  });

  it('the label follows what is shown, and labelling changes neither which items are shown nor their order', async () => {
    const both = { id: 'both', text: 'Zorbex scheduling platform replacement', vector: v(1, 0) };
    const wordsOnly = { id: 'wordsOnly', text: 'Zorbex scheduling platform audit', vector: v(0, 1) };
    const meaningOnly = { id: 'meaningOnly', text: 'SMS notifications ahead of appointments', vector: v(1, 0) };
    const t = { ...TAU, meaningDims: 2 };
    const r = await run(subject, [both, wordsOnly, meaningOnly, UNRELATED], { thresholds: t });
    expect(r.matches.map((m) => [m.id, m.matchedBy, m.explanation.kind])).toEqual([
      ['both', 'wordsAndMeaning', 'phrases'],
      ['wordsOnly', 'words', 'phrases'],
      ['meaningOnly', 'meaning', 'meaning'],
    ]);
    // Never "meaning" while shared phrases are on display.
    expect(r.matches.filter((m) => m.explanation.kind === 'phrases').every((m) => m.matchedBy !== 'meaning')).toBe(true);
  });

  it('rankedBy says whether the meaning layer was used, not how many items came back', async () => {
    const withVector = await run(subject, [{ ...UNRELATED, vector: v(0, 1) }], { thresholds: TAU });
    expect(withVector.matches).toEqual([]);
    expect(withVector.rankedBy).toBe('wordsAndMeaning'); // an unrelated entry was compared; nothing matched
    const none = await run(subject, [{ ...exact, domains: ['legal'] }], { scope: { kind: 'domain', domain: 'security' }, thresholds: TAU });
    expect(none.matches).toEqual([]);
    expect(none.rankedBy).toBe('wordsAndMeaning'); // an empty domain list, embeddings on
    const noVector = await run({ id: subject.id, text: subject.text }, [], { thresholds: TAU });
    expect(noVector.rankedBy).toBe('words');
  });

  it('a high tauWords drops a weak word match', async () => {
    const weak = { id: 'weak', text: 'Zorbex scheduling and many other unrelated words about gardening and weather and music and food' };
    const r = await run({ id: 's', text: 'Zorbex scheduling platform upgrade' }, [weak, { id: 'x', text: 'misc' }], { thresholds: { tauWords: 0.99, tauMeaning: null } });
    expect(r.matches).toEqual([]);
  });
});

describe('search: access filter before scoring', () => {
  const subject = { id: 's', text: 'Automated dispensing cabinets on inpatient units', domains: ['security'] };
  const seen = [
    { id: 'a', text: 'Automated dispensing cabinets for two units', domains: ['security'] },
    { id: 'b', text: 'Dispensing cabinets, inpatient floor', domains: ['security', 'legal'] },
    { id: 'c', text: 'Inpatient units equipment', domains: ['security'] },
  ];
  const hidden = { id: 'h', text: 'Automated dispensing cabinets on inpatient units', domains: ['legal'] };
  const scope = { kind: 'domain', domain: 'security' } as const;

  it('an entry the caller may not see does not change scores, ranks or order of the others', async () => {
    const without = await run(subject, seen, { scope });
    const withHidden = await run(subject, [hidden, ...seen], { scope });
    expect(without.matches.length).toBeGreaterThan(0);
    expect(withHidden).toEqual(without);
  });

  it('the subject itself and other domains are filtered out before anything is computed', () => {
    const all = [subject, hidden, ...seen].map(entry);
    expect(filterEntries('s', all, scope).map((e) => e.id)).toEqual(['a', 'b', 'c']);
    expect(filterEntries('s', all, { kind: 'staff' }).map((e) => e.id)).toEqual(['h', 'a', 'b', 'c']);
  });

  it('exposes no count of hidden or total entries, and never calls resolve for a filtered entry', async () => {
    const asked: string[] = [];
    const t = texts([subject, hidden, ...seen]);
    const r = await run(subject, [hidden, ...seen], { scope, resolve: (id) => (asked.push(id), { text: t.get(id)! }) });
    expect(Object.keys(r).sort()).toEqual(['matches', 'rankedBy']);
    expect(asked).not.toContain('h');
  });

  it('drops a candidate whose live re-check fails, silently, and still fills the list', async () => {
    const t = texts([subject, ...seen]);
    const r = await run(subject, seen, { scope, resolve: (id) => (id === 'a' ? undefined : { text: t.get(id)! }) });
    expect(r.matches.map((m) => m.id)).not.toContain('a');
    expect(r.matches.length).toBeGreaterThan(0);
  });
});

// Question labels are the same in every request, so they must not make two unrelated requests look alike (words only, loose gate).
describe('search: answers only, never question labels', () => {
  const IDS = ['basics.title', 'strat.problem', 'basics.beneficiaries', 'basics.expectedOutcome'];
  const def: Definition = { ...IT_REQUEST_DEFINITION, retrieval: { corpora: [{ id: 'requests', kind: 'requests', questionIds: IDS, audience: 'staff' }] } };
  const corpus = def.retrieval!.corpora[0]!;
  const fx = (id: string, a: [string, string, string, string]) => {
    const answers = Object.fromEntries(IDS.map((q, i) => [q, a[i]!]));
    const indexed = indexText(def, corpus, answers);
    return { id, indexed, entry: { ...entry({ id, text: '' }), ...termCounts(indexed) } as RequestIndexEntry };
  };
  const A = fx('a', ['Badge printers', 'Visitors wait in line for a badge.', 'Front desk staff', 'Shorter lines at the entrance']);
  const B = fx('b', ['Freezer monitoring', 'Samples spoil when a freezer fails overnight.', 'Laboratory technicians', 'No lost specimens']);
  const C = fx('c', ['Badge printer upgrade', 'Visitors wait in line for a badge at the entrance.', 'Front desk staff', 'Shorter lines']);
  const go = (subject: typeof A, others: (typeof A)[]) =>
    search({
      subject: { id: subject.id, terms: subject.entry.terms, length: subject.entry.length }, subjectLive: { text: subject.indexed.text },
      entries: others.map((o) => o.entry), scope: { kind: 'staff' }, thresholds: { tauWords: 0.01, tauMeaning: null },
      resolve: (id) => ({ text: others.find((o) => o.id === id)!.indexed.text }),
    });

  it('two unrelated requests that share no answer words: no phrase, no match', async () => {
    expect(await go(A, [B])).toMatchObject({ matches: [] });
    expect(await go(B, [A])).toMatchObject({ matches: [] });
  });

  it('a related request is still found, and its phrases come from the answers', async () => {
    const r = await go(A, [B, C]);
    expect(r.matches.map((m) => m.id)).toEqual(['c']);
    const e = r.matches[0]!.explanation;
    expect(e.kind).toBe('phrases');
    const labels = IDS.map((q) => def.questions.find((x) => x.id === q)!.label.toLowerCase());
    if (e.kind === 'phrases') for (const p of e.phrases) for (const l of labels) expect(l.includes(p.toLowerCase())).toBe(false);
  });
});

describe('search: what the explanation shows', () => {
  it('a words match shows the subject own words, not stemmed or stopword-stripped ones', async () => {
    const subject = { id: 's', text: 'The people team need to use the survey tool we already have.' };
    const other = { id: 'o', text: 'People team need use survey tool already set today. Something else.' };
    const r = await run(subject, [other, UNRELATED]);
    expect(r.matches).toHaveLength(1);
    expect(r.matches[0]!.explanation).toEqual({ kind: 'phrases', phrases: ['people team need to use the survey tool…'] });
  });

  it('a meaning-only match of two short common words shows the meaning excerpts, not the words', async () => {
    const t = new Map([['s', 'Add an ai page. Staff cannot find things.'], ['o', 'The page about ai. People cannot locate items.']]);
    const subject = { id: 's', text: t.get('s')!, vector: v(1, 0, 0) };
    const other = { id: 'o', text: t.get('o')!, vector: v(0.95, 0.3, 0) };
    const r = await search({
      subject: subjectOf(subject), subjectLive: { text: t.get('s')! }, entries: [entry(other), entry({ ...UNRELATED, vector: v(0, 0, 1) })], scope: { kind: 'staff' },
      thresholds: { tauWords: 0.99, tauMeaning: 0.8, meaningDims: 3 }, resolve: (id) => ({ text: t.get(id) ?? UNRELATED.text }),
    });
    expect(r.matches.map((m) => [m.id, m.matchedBy, m.explanation.kind])).toEqual([['o', 'meaning', 'meaning']]);
  });

  it('the explanation never changes which requests are shown or their order', async () => {
    const subject = { id: 's', text: 'badge printers for the front desk', vector: v(1, 0) };
    const others = [{ id: 'wo', text: 'badge printers', vector: v(0, 1) }, { id: 'both', text: 'badge printers at front desk', vector: v(1, 0.1) }, { ...UNRELATED, vector: v(0, 1) }];
    const r = await run(subject, others);
    expect(r.matches.map((m) => m.id)).toEqual(['both', 'wo']);
  });
});
