// Truth table for the IT request's routing rules (ARCH-intelligent-routing §3.9 a and b, task IR-4).
// Every expected domain set, trigger kind and trigger answer below is written out by hand from the questionnaire
// ("Intake Tool Routing Requirements.docx", section B) and ARCH §3.5. Nothing is derived from the rule code.
import { describe, expect, it } from 'vitest';
import type { AnswerValue } from '../../definitions/types.ts';
import { IT_REQUEST_DEFINITION } from '../../definitions/seed/itRequest.ts';
import { computeRouting } from './route.ts';
import { triggerKind, type TriggerKind } from './index.ts';

// Question wording, copied from the questionnaire.
const L = {
  q1: 'Can this request be completed entirely through an existing, approved IT service without changing the service?',
  q2: 'Will the solution be hosted or operated by the University or University of Utah Health?',
  q3: 'Will this request require a new or changed agreement?',
  q3a: 'Is the request outside the scope of an existing, approved IT service?',
  q4: 'Does this request require a new solution or a new technical design?',
  q5: 'Will the solution read, create, change, transfer, or store nonpublic data in a new way?',
  q6: 'Does this request involve an application?',
  q6a: 'Which type of application work is involved? Select all that apply.',
  q7: 'Is this request intended to create a new product, service, or invention?',
  q7a: 'Could it provide value to the health system?',
  q7b: 'Could it be used both inside and outside the health system or introduced into the market?',
  q8: 'Will the solution use artificial intelligence or machine learning?',
  pd: 'Will it use patient health information or other personal information about people?',
  op: 'Will anyone outside the University hold, host, process or receive this information?',
  sf: 'Could it affect the safety of patients or staff?',
  q9: 'How much total IT work do you expect this request to require?',
} as const;
type Q = keyof typeof L;

const ID: Record<Q, string> = {
  q1: 'route.existingService', q2: 'route.universityHosted', q3: 'route.agreement', q3a: 'route.agreementOutsideScope',
  q4: 'route.newDesign', q5: 'route.nonPublicData', q6: 'route.application', q6a: 'route.applicationKinds',
  q7: 'route.newProduct', q7a: 'route.healthSystemValue', q7b: 'route.insideOutsideOrMarket', q8: 'route.usesAI', q9: 'route.effort',
  pd: 'basics.involvesPHI', op: 'route.outsideParty', sf: 'route.safety',
};

type Dom = 'security' | 'compliance' | 'legal' | 'architecture' | 'data' | 'applications' | 'innovation' | 'ai' | 'projectManagement';
type Ans = 'yes' | 'no' | 'unsure';
const ANS_LABEL: Record<string, string> = {
  yes: 'Yes', no: 'No', unsure: 'Unsure', le80: '80 hours or less', gt80: 'More than 80 hours',
  newApp: 'New application', changeOrFeature: 'Change or new feature', integration: 'Integration between systems',
  universityApp: 'University or University of Utah Health application', other: 'Other',
};

/** A triggering answer: the question and the answer label(s) the reason must name. `count` is for Project Management by count. */
type Trigger = { q: Q; labels: string[] } | { count: number };
interface Expect { kind: TriggerKind; via: Trigger[] }
type Expected = Partial<Record<Dom, Expect>>;

// Baseline: every routing answer is a firm No (or Yes to an existing service). Routes nothing.
const BASE: Record<string, AnswerValue> = {
  [ID.q1]: 'yes', [ID.q3]: 'no', [ID.q4]: 'no', [ID.q5]: 'no', [ID.q6]: 'no', [ID.q7]: 'no', [ID.q8]: 'no', [ID.q9]: 'le80', [ID.sf]: 'no',
};
const kinds = (...selected: string[]): AnswerValue => ({ selected });

interface Row { name: string; set: Partial<Record<Q, AnswerValue>>; expected: Expected }
const rows: Row[] = [];
const add = (name: string, set: Row['set'], expected: Expected): void => { rows.push({ name, set, expected }); };
const t = (q: Q, ...a: string[]): Trigger => ({ q, labels: a.map((x) => ANS_LABEL[x] ?? x) });
const needed = (...via: Trigger[]): Expect => ({ kind: 'needed', via });
const check = (...via: Trigger[]): Expect => ({ kind: 'toCheck', via });
const also = (n: number): Expect => ({ kind: 'alsoNeeded', via: [{ count: n }] });

// ── Patient or personal information (PD), outside party (OP), agreement and safety (D-80, D-81; ARCH-ai-routing-adds §2A.3) ──
// Written by hand: PD Yes or Unsure routes Data, Security and Compliance (and Project Management by count); Legal as well when
// OP or an agreement is Yes or Unsure; safety Yes or Unsure routes Compliance and Legal, never Security alone.
// The patient question is shown only under nonpublic data, so its rule also reads that answer: the trigger is "to check" only
// when every answer behind it is Unsure, and "needed" as soon as one is firm (here, nonpublic Yes).
const pdRoutes = (q5: 'yes' | 'unsure', pd: 'yes' | 'unsure'): Expected => {
  const k = q5 === 'unsure' && pd === 'unsure' ? check : needed;
  const d = q5 === 'yes' ? needed(t('q5', 'yes')) : check(t('q5', 'unsure'));
  return { data: d, security: k(t('pd', pd)), compliance: k(t('pd', pd)), projectManagement: also(2) };
};
for (const pd of ['yes', 'unsure'] as const) {
  add(`Personal information: nonpublic Yes, PD ${ANS_LABEL[pd]}, OP No, no agreement`, { q5: 'yes', pd, op: 'no' }, pdRoutes('yes', pd));
  add(`Personal information: nonpublic Unsure, PD ${ANS_LABEL[pd]}, OP No, no agreement`, { q5: 'unsure', pd, op: 'no' }, pdRoutes('unsure', pd));
  for (const op of ['yes', 'unsure'] as const) {
    add(`Personal information: PD ${ANS_LABEL[pd]}, OP ${ANS_LABEL[op]} adds Legal`, { q5: 'yes', pd, op }, {
      ...pdRoutes('yes', pd), legal: needed(t('op', op)),
    });
  }
  add(`Personal information: PD ${ANS_LABEL[pd]}, OP No, agreement Yes inside scope adds Legal`, { q5: 'yes', pd, op: 'no', q3: 'yes', q3a: 'no' }, {
    ...pdRoutes('yes', pd), legal: needed(t('q3', 'yes')),
  });
  add(`Personal information: PD ${ANS_LABEL[pd]}, OP No, agreement Unsure, scope No adds Legal`, { q5: 'yes', pd, op: 'no', q3: 'unsure', q3a: 'no' }, {
    ...pdRoutes('yes', pd), legal: needed(t('q3', 'unsure')),
  });
}
add('Personal information: PD No routes only Data', { q5: 'yes', pd: 'no' }, { data: needed(t('q5', 'yes')) });
add('Personal information: PD Yes, OP No, agreement No does not route Legal', { q5: 'yes', pd: 'yes', op: 'no', q3: 'no' }, pdRoutes('yes', 'yes'));
add('Personal information: nonpublic No hides PD, so a stale Yes (and OP Yes) routes nothing', { q5: 'no', pd: 'yes', op: 'yes' }, {});
add('Personal information: PD No hides OP, so a stale OP Yes routes nothing', { q5: 'yes', pd: 'no', op: 'yes' }, { data: needed(t('q5', 'yes')) });
for (const sf of ['yes', 'unsure'] as const) {
  const k = sf === 'yes' ? needed : check;
  add(`Safety: ${ANS_LABEL[sf]} routes Compliance and Legal, never Security alone`, { sf }, {
    compliance: k(t('sf', sf)), legal: k(t('sf', sf)), projectManagement: also(2),
  });
}
add('Safety: No routes nothing', { sf: 'no' }, {});
add('Safety and personal information: each domain once', { q5: 'yes', pd: 'yes', op: 'no', sf: 'yes' }, {
  data: needed(t('q5', 'yes')), security: needed(t('pd', 'yes')), compliance: needed(t('pd', 'yes')), legal: needed(t('sf', 'yes')), projectManagement: also(4),
});

// ── Security (3) ──
add('Security: Q1 Yes (Q2 hidden) routes nothing', { q1: 'yes' }, {});
add('Security: Q1 No', { q1: 'no', q2: 'no' }, { security: needed(t('q1', 'no')) });
add('Security: Q1 Unsure', { q1: 'unsure', q2: 'no' }, { security: check(t('q1', 'unsure')) });

// ── Compliance (7) ──
add('Compliance: Q1 Yes hides Q2, so a stale Q2 Yes routes nothing', { q1: 'yes', q2: 'yes' }, {});
add('Compliance: Q1 No, Q2 Yes', { q1: 'no', q2: 'yes' }, {
  security: needed(t('q1', 'no')), compliance: needed(t('q1', 'no'), t('q2', 'yes')), projectManagement: also(2),
});
add('Compliance: Q1 No, Q2 No', { q1: 'no', q2: 'no' }, { security: needed(t('q1', 'no')) });
add('Compliance: Q1 No, Q2 Unsure', { q1: 'no', q2: 'unsure' }, {
  security: needed(t('q1', 'no')), compliance: needed(t('q1', 'no'), t('q2', 'unsure')), projectManagement: also(2),
});
add('Compliance: Q1 Unsure, Q2 Yes', { q1: 'unsure', q2: 'yes' }, {
  security: check(t('q1', 'unsure')), compliance: needed(t('q1', 'unsure'), t('q2', 'yes')), projectManagement: also(2),
});
add('Compliance: Q1 Unsure, Q2 No', { q1: 'unsure', q2: 'no' }, { security: check(t('q1', 'unsure')) });
add('Compliance: Q1 Unsure, Q2 Unsure', { q1: 'unsure', q2: 'unsure' }, {
  security: check(t('q1', 'unsure')), compliance: check(t('q1', 'unsure'), t('q2', 'unsure')), projectManagement: also(2),
});

// ── Legal (7) ──
add('Legal: Q3 No hides Q3a, so a stale Q3a Yes routes nothing', { q3: 'no', q3a: 'yes' }, {});
add('Legal: Q3 Yes, Q3a Yes', { q3: 'yes', q3a: 'yes' }, { legal: needed(t('q3', 'yes'), t('q3a', 'yes')) });
add('Legal: Q3 Yes, Q3a No', { q3: 'yes', q3a: 'no' }, {});
add('Legal: Q3 Yes, Q3a Unsure', { q3: 'yes', q3a: 'unsure' }, { legal: needed(t('q3', 'yes'), t('q3a', 'unsure')) });
add('Legal: Q3 Unsure, Q3a Yes', { q3: 'unsure', q3a: 'yes' }, { legal: needed(t('q3', 'unsure'), t('q3a', 'yes')) });
add('Legal: Q3 Unsure, Q3a No', { q3: 'unsure', q3a: 'no' }, {});
add('Legal: Q3 Unsure, Q3a Unsure', { q3: 'unsure', q3a: 'unsure' }, { legal: check(t('q3', 'unsure'), t('q3a', 'unsure')) });

// ── Architecture (3), Data (3), AI (3) ──
add('Architecture: Q4 Yes', { q4: 'yes' }, { architecture: needed(t('q4', 'yes')) });
add('Architecture: Q4 No', { q4: 'no' }, {});
add('Architecture: Q4 Unsure', { q4: 'unsure' }, { architecture: check(t('q4', 'unsure')) });
add('Data: Q5 Yes', { q5: 'yes', pd: 'no' }, { data: needed(t('q5', 'yes')) });
add('Data: Q5 No', { q5: 'no' }, {});
add('Data: Q5 Unsure', { q5: 'unsure', pd: 'no' }, { data: check(t('q5', 'unsure')) });
add('AI: Q8 Yes', { q8: 'yes' }, { ai: needed(t('q8', 'yes')) });
add('AI: Q8 No', { q8: 'no' }, {});
add('AI: Q8 Unsure', { q8: 'unsure' }, { ai: check(t('q8', 'unsure')) });

// ── Applications (17) ──
add('Applications: Q6 No hides Q6a, so a stale selection routes nothing', { q6: 'no', q6a: kinds('newApp') }, {});
const KIND_IDS = ['newApp', 'changeOrFeature', 'integration', 'universityApp', 'other', 'unsure'] as const;
for (const q6 of ['yes', 'unsure'] as const) {
  for (const k of KIND_IDS) {
    // Firm when either answer is firm; only Q6 Unsure together with the Unsure option is "to check".
    const unsureBoth = q6 === 'unsure' && k === 'unsure';
    add(`Applications: Q6 ${ANS_LABEL[q6]}, option ${ANS_LABEL[k] ?? 'Unsure'}`, { q6, q6a: kinds(k) }, {
      applications: (unsureBoth ? check : needed)(t('q6', q6), t('q6a', k)),
    });
  }
}
add('Applications: Q6 Yes, New application + Integration between systems', { q6: 'yes', q6a: kinds('newApp', 'integration') }, {
  applications: needed(t('q6', 'yes'), t('q6a', 'newApp', 'integration')),
});
add('Applications: Q6 Unsure, Change or new feature + University application + Other', { q6: 'unsure', q6a: kinds('changeOrFeature', 'universityApp', 'other') }, {
  applications: needed(t('q6', 'unsure'), t('q6a', 'changeOrFeature', 'universityApp', 'other')),
});
add('Applications: Q6 Yes, Change or new feature + Unsure', { q6: 'yes', q6a: kinds('changeOrFeature', 'unsure') }, {
  applications: needed(t('q6', 'yes'), t('q6a', 'changeOrFeature', 'unsure')),
});
add('Applications: Q6 Unsure, Integration + Unsure', { q6: 'unsure', q6a: kinds('integration', 'unsure') }, {
  applications: needed(t('q6', 'unsure'), t('q6a', 'integration', 'unsure')),
});

// ── Innovation (19) ──
add('Innovation: Q7 No hides Q7a and Q7b, so stale Yes answers route nothing', { q7: 'no', q7a: 'yes', q7b: 'yes' }, {});
const A3: Ans[] = ['yes', 'no', 'unsure'];
const innov = (q7: 'yes' | 'unsure', q7a: Ans, q7b: Ans, expected: Expected): void =>
  add(`Innovation: Q7 ${ANS_LABEL[q7]}, Q7a ${ANS_LABEL[q7a]}, Q7b ${ANS_LABEL[q7b]}`, { q7, q7a, q7b }, expected);
const innovVia = [t('q7', 'yes'), t('q7a', 'yes'), t('q7b', 'yes')];
void innovVia; void A3;
// Q7 Yes
innov('yes', 'yes', 'yes', { innovation: needed(t('q7', 'yes'), t('q7a', 'yes'), t('q7b', 'yes')) });
innov('yes', 'yes', 'no', {});
innov('yes', 'yes', 'unsure', { innovation: needed(t('q7', 'yes'), t('q7a', 'yes'), t('q7b', 'unsure')) });
innov('yes', 'no', 'yes', {});
innov('yes', 'no', 'no', {});
innov('yes', 'no', 'unsure', {});
innov('yes', 'unsure', 'yes', { innovation: needed(t('q7', 'yes'), t('q7a', 'unsure'), t('q7b', 'yes')) });
innov('yes', 'unsure', 'no', {});
innov('yes', 'unsure', 'unsure', { innovation: needed(t('q7', 'yes'), t('q7a', 'unsure'), t('q7b', 'unsure')) });
// Q7 Unsure
innov('unsure', 'yes', 'yes', { innovation: needed(t('q7', 'unsure'), t('q7a', 'yes'), t('q7b', 'yes')) });
innov('unsure', 'yes', 'no', {});
innov('unsure', 'yes', 'unsure', { innovation: needed(t('q7', 'unsure'), t('q7a', 'yes'), t('q7b', 'unsure')) });
innov('unsure', 'no', 'yes', {});
innov('unsure', 'no', 'no', {});
innov('unsure', 'no', 'unsure', {});
innov('unsure', 'unsure', 'yes', { innovation: needed(t('q7', 'unsure'), t('q7a', 'unsure'), t('q7b', 'yes')) });
innov('unsure', 'unsure', 'no', {});
innov('unsure', 'unsure', 'unsure', { innovation: check(t('q7', 'unsure'), t('q7a', 'unsure'), t('q7b', 'unsure')) });

// ── Project Management, second pass (13) ──
// "Other domains" are made from Data (Q5), AI (Q8) and Architecture (Q4), each firm Yes, so the count is exact.
const OTHERS: Record<number, { set: Row['set']; domains: Dom[] }> = {
  0: { set: {}, domains: [] },
  1: { set: { q5: 'yes', pd: 'no' }, domains: ['data'] },
  2: { set: { q5: 'yes', pd: 'no', q8: 'yes' }, domains: ['data', 'ai'] },
  3: { set: { q5: 'yes', pd: 'no', q8: 'yes', q4: 'yes' }, domains: ['data', 'ai', 'architecture'] },
};
const OTHER_EXPECT: Record<number, Expected> = {
  0: {},
  1: { data: needed(t('q5', 'yes')) },
  2: { data: needed(t('q5', 'yes')), ai: needed(t('q8', 'yes')) },
  3: { data: needed(t('q5', 'yes')), ai: needed(t('q8', 'yes')), architecture: needed(t('q4', 'yes')) },
};
void OTHERS;
const pm = (q9: 'le80' | 'gt80' | 'unsure', n: 0 | 1 | 2 | 3, pmExpect: Expect | undefined): void => {
  const set = { ...OTHERS[n]!.set, q9 };
  add(`Project Management: effort ${ANS_LABEL[q9] ?? 'Unsure'}, ${n} other domain(s)`, set,
    { ...OTHER_EXPECT[n]!, ...(pmExpect ? { projectManagement: pmExpect } : {}) });
};
pm('le80', 0, undefined);
pm('le80', 1, undefined);
pm('le80', 2, also(2));
pm('le80', 3, also(3));
pm('gt80', 0, needed(t('q9', 'gt80')));
pm('gt80', 1, needed(t('q9', 'gt80')));
pm('gt80', 2, needed(t('q9', 'gt80'), { count: 2 }));
pm('gt80', 3, needed(t('q9', 'gt80'), { count: 3 }));
pm('unsure', 0, check(t('q9', 'unsure')));
pm('unsure', 1, check(t('q9', 'unsure')));
pm('unsure', 2, check(t('q9', 'unsure'), { count: 2 }));
pm('unsure', 3, check(t('q9', 'unsure'), { count: 3 }));
add('Project Management: Innovation is one of the two other domains', { q5: 'yes', pd: 'no', q7: 'yes', q7a: 'yes', q7b: 'yes' }, {
  data: needed(t('q5', 'yes')),
  innovation: needed(t('q7', 'yes'), t('q7a', 'yes'), t('q7b', 'yes')),
  projectManagement: also(2),
});

// ── Nothing routed (1) and everything Unsure (1) ──
add('Nothing routed: every non-routing answer', {}, {});
add('Everything Unsure', { q1: 'unsure', q2: 'unsure', q3: 'unsure', q3a: 'unsure', q4: 'unsure', q5: 'unsure', q6: 'unsure', q6a: kinds('unsure'), q7: 'unsure', q7a: 'unsure', q7b: 'unsure', q8: 'unsure', q9: 'unsure', pd: 'unsure', op: 'unsure', sf: 'unsure' }, {
  security: check(t('q1', 'unsure')),
  compliance: check(t('q1', 'unsure'), t('q2', 'unsure')),
  legal: check(t('q3', 'unsure'), t('q3a', 'unsure')),
  architecture: check(t('q4', 'unsure')),
  data: check(t('q5', 'unsure')),
  applications: check(t('q6', 'unsure'), t('q6a', 'unsure')),
  innovation: check(t('q7', 'unsure'), t('q7a', 'unsure'), t('q7b', 'unsure')),
  ai: check(t('q8', 'unsure')),
  projectManagement: check(t('q9', 'unsure'), { count: 8 }),
});

const ORDER: Dom[] = ['security', 'compliance', 'legal', 'architecture', 'data', 'applications', 'innovation', 'ai', 'projectManagement'];

describe('IT request routing truth table', () => {
  it('has exactly 97 rows (77 of ARCH §3.9 a, 20 for patient and personal information and safety)', () => {
    expect(rows).toHaveLength(97);
  });

  it.each(rows.map((r) => [r.name, r] as const))('%s', (_name, row) => {
    const answers: Record<string, AnswerValue> = { ...BASE };
    for (const [q, v] of Object.entries(row.set) as [Q, AnswerValue][]) answers[ID[q]] = v;
    const res = computeRouting(IT_REQUEST_DEFINITION, { answers });

    // The routed set is exactly the expected set.
    const expectedSet = ORDER.filter((d) => row.expected[d] !== undefined);
    expect([...res.routedDomains].sort()).toEqual([...expectedSet].sort());

    for (const d of ORDER) {
      const r = res.results.find((x) => x.domain === d)!;
      const exp = row.expected[d];
      if (!exp) {
        expect(r.final, `${d} must not be routed`).toBe(false);
        expect(triggerKind(r), `${d} has no trigger kind when not routed`).toBeUndefined();
        continue;
      }
      expect(r.final, `${d} must be routed`).toBe(true);
      expect(triggerKind(r), `${d} trigger kind`).toBe(exp.kind);
      for (const v of exp.via) {
        if ('count' in v) {
          expect(r.reason, `${d} reason names the count`).toMatch(new RegExp(`\\b${v.count}\\b`));
        } else {
          expect(r.reason, `${d} reason names the question`).toContain(`"${L[v.q]}"`);
          for (const a of v.labels) expect(r.reason, `${d} reason names the answer "${a}" of ${v.q}`).toContain(a);
          // For a single-choice question the reason reads: "<question>" was answered <answer label>.
          if (v.q !== 'q6a') expect(r.reason).toContain(`"${L[v.q]}" was answered ${v.labels[0]}`);
          // People-facing words: no rule syntax (QA C-2).
          expect(r.reason, `${d} reason has no rule syntax`).not.toMatch(/\(rule:|routing\.otherDomainsRouted/);
        }
      }
    }
  });
});
