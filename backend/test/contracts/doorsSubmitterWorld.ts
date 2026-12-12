// A request type with every kind of IT domain requirement at every `submitterSees` value, with and without the owner responsible.
import type { DoorRequirement, RequiredDocumentRequirement } from '@intake/shared/definitions/doors';
import type { Definition, Question, View } from '@intake/shared/definitions/types';
import { def as workflowBase } from '@intake/shared/engine/workflow/fixture';
import { legalDoc, mkDef, reqSettings, secIrq } from '@intake/shared/engine/workflow/doorsFixture';
import { apiFor } from '../helpers/api.ts';
import { buildTestDeps } from '../helpers/deps.ts';
import { makeDoorRequest, PEOPLE_DOORS, publishDoorType, TYPE_ID } from './doors.world.ts';

export type Sees = 'nothing' | 'status' | 'statusAndContent';
export const LEVELS: Sees[] = ['nothing', 'status', 'statusAndContent'];
export const common = (id: string, domain: string, label: string) => ({ id, domain, label, purpose: 'Because.', status: 'active' as const, contact: null, source: 'test' });
export const dq = (id: string): Question => ({ id, sectionId: 's1', label: `Door ${id}`, type: 'longText', groups: [1], required: false, scope: 'door' });
export const view = (id: string, questionIds: string[]): View => ({ id, title: id, questionIds, layout: { kind: 'paged', chunkBy: 'question', outline: 'stepLabel', aiEntry: 'none' } }) as unknown as View;

export const ids = (kind: string, sees: Sees, mine: boolean): string => `${kind}.${sees}.${mine ? 'mine' : 'staff'}`;
export const secret = (what: string, id: string): string => `${what}-secret-for-${id}`;

export function build(): { def: Definition; reqs: DoorRequirement[] } {
  const reqs: DoorRequirement[] = [];
  const questions: Question[] = [];
  const views: View[] = [];
  for (const sees of LEVELS) {
    for (const mine of [false, true]) {
      const responsible = mine ? (['submitter', 'ba', 'reviewer'] as const) : (['ba', 'reviewer'] as const);
      const settings = reqSettings({ responsible: [...responsible], submitterSees: sees });
      for (const kind of ['q', 'w']) {
        const id = ids(kind, sees, mine);
        questions.push(dq(`door.${id}`));
        views.push(view(`view.${id}`, [`door.${id}`]));
        reqs.push({ ...common(id, 'security', `Questions ${id}`), settings, kind: 'questions', viewId: `view.${id}` });
      }
      reqs.push({ ...secIrq({ ...settings }), id: ids('f', sees, mine), label: `Form ${ids('f', sees, mine)}` });
      reqs.push({
        ...common(ids('d', sees, mine), 'security', `Document ${ids('d', sees, mine)}`),
        settings,
        kind: 'producedDocument',
        template: { titlePattern: 'Review of {title}', sections: [{ id: 'sec-title', heading: 'Title', sources: [{ system: 'title' as const }] }] },
      });
      reqs.push({ ...(legalDoc({ ...settings }) as RequiredDocumentRequirement), id: ids('e', sees, mine), domain: 'legal', label: `Contract ${ids('e', sees, mine)}`, allowRecordedElsewhere: true });
    }
  }
  // The owner answers alone, at every setting (nothing is layered; staff cannot write it).
  for (const sees of LEVELS) {
    const id = ids('o', sees, true);
    questions.push(dq(`door.${id}`));
    views.push(view(`view.${id}`, [`door.${id}`]));
    reqs.push({ ...common(id, 'security', `Questions ${id}`), settings: reqSettings({ responsible: ['submitter'], submitterSees: sees }), kind: 'questions', viewId: `view.${id}` });
  }
  // One door question in the views of two requirements: staff only (twoA) and shared (twoB). Either one shared makes it shared.
  questions.push(dq('door.two'));
  views.push(view('view.twoA', ['door.two']), view('view.twoB', ['door.two']));
  reqs.push({ ...common('twoA', 'security', 'Questions twoA'), settings: reqSettings({ responsible: ['ba', 'reviewer'], submitterSees: 'statusAndContent' }), kind: 'questions', viewId: 'view.twoA' });
  reqs.push({ ...common('twoB', 'security', 'Questions twoB'), settings: reqSettings({ responsible: ['submitter', 'ba'], submitterSees: 'statusAndContent' }), kind: 'questions', viewId: 'view.twoB' });
  // One door question asked by a requirement only the owner answers and by one only staff answer: it has both kinds of writer.
  for (const [n, sees] of [['mix', 'statusAndContent'], ['mix2', 'nothing']] as const) {
    questions.push(dq(`door.${n}`));
    views.push(view(`view.${n}A`, [`door.${n}`]), view(`view.${n}B`, [`door.${n}`]));
    reqs.push({ ...common(`${n}A`, 'security', `Questions ${n}A`), settings: reqSettings({ responsible: ['submitter'], submitterSees: sees }), kind: 'questions', viewId: `view.${n}A` });
    reqs.push({ ...common(`${n}B`, 'security', `Questions ${n}B`), settings: reqSettings({ responsible: ['ba', 'reviewer'], submitterSees: 'statusAndContent' }), kind: 'questions', viewId: `view.${n}B` });
  }
  const base = mkDef(reqs);
  return { def: { ...workflowBase, ...base, typeId: TYPE_ID, questions: [...base.questions, ...questions], views: [...base.views, ...views] }, reqs };
}

export async function setup() {
  const { def, reqs } = build();
  const rt = await buildTestDeps({ people: PEOPLE_DOORS });
  await publishDoorType(rt, def);
  const agg = await makeDoorRequest(rt);
  const call = apiFor(rt.deps);
  const params = (rid?: string) => ({ id: agg.id, ...(rid ? { rid } : {}) });
  return { rt, reqs, call, agg, params };
}

