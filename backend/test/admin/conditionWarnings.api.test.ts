// A rule that can never be met, but says so correctly, is a warning: it stays usable everywhere. A value of the wrong kind is refused everywhere.
import { beforeAll, describe, expect, it } from 'vitest';
import type { AdminLintResponse, EditResponse } from '@intake/shared/api/admin';
import type { Condition } from '@intake/shared/definitions/types';
import { T, world, type World } from './routingTrialWorld.ts';
import { ok } from './world.ts';

const EMPTY: Condition = { any: [] };
const WRONG_KIND = { in: [{ answer: 'route.usesAI' }, 'yes'] } as unknown as Condition;

describe('a rule that can never be met', () => {
  let x: World;
  beforeAll(async () => {
    x = await world();
    await x.plant({ 'route.usesAI': 'yes' });
    await x.open();
  });
  const save = async (when: Condition) =>
    x.w.call('admin.draft.edit', 'ada', { params: T, body: { baseRevision: await x.revision(), edit: { op: 'update', collection: 'routingRule', id: 'ai', set: { when } } } });
  const explain = (condition: Condition) => x.w.call('admin.draft.explain', 'ada', { params: T, body: { condition, answers: {} } });

  it('can be saved, tried and explained, and the check lists it as a warning', async () => {
    const saved = ok(await save(EMPTY)).body as EditResponse;
    expect(saved.lint.warnings.map((w) => w.rule)).toContain('condition-never-met');
    expect(saved.lint.errors.filter((e) => e.rule !== 'routing-example-failed')).toEqual([]);
    expect((await x.trial()).changed).toMatchObject([{ removed: ['ai'] }]);
    expect(ok(await explain(EMPTY)).body).toMatchObject({ result: false });
  });

  it('with a value of the wrong kind is refused by the editor, the explanation and the trial', async () => {
    expect((await save(WRONG_KIND)).status).toBe(400);
    expect((await explain(WRONG_KIND)).status).toBe(400);
    await x.force((d) => {
      const rule = d.routing.rules.find((r) => r.domain === 'ai')!;
      if (rule.mode === 'computed') rule.when = WRONG_KIND;
    });
    const refused = await x.call();
    expect(refused.status).toBe(422);
    expect(JSON.stringify(refused.body)).toContain('Put the values in a list');
    const lint = ok(await x.w.call('admin.draft.lint', 'ada', { params: T })).body as AdminLintResponse;
    expect(lint.canPublish).toBe(false);
  });
});
