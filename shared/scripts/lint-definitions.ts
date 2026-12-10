// `npm run lint:definitions`: lints every definition the seed module exports.
// Exits non-zero on any error. If the seed does not exist yet, says so and exits 0.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Definition } from '../src/definitions/types.ts';
import { lintDefinition } from '../src/lint/lint.ts';
import type { LintIssue, RunRoutingExamples } from '../src/lint/types.ts';

const SEED = '../src/definitions/seed/index.ts';
const ROUTING = '../src/engine/routing/index.ts';

function isDefinition(v: unknown): v is Definition {
  return typeof v === 'object' && v !== null && 'typeId' in v && 'questions' in v && 'workflow' in v;
}

function collect(mod: Record<string, unknown>): Definition[] {
  const found: Definition[] = [];
  const walk = (v: unknown, depth: number): void => {
    if (isDefinition(v)) found.push(v);
    else if (depth < 2 && Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
    else if (depth < 2 && typeof v === 'object' && v !== null) Object.values(v).forEach((x) => walk(x, depth + 1));
  };
  for (const v of Object.values(mod)) walk(v, 0);
  return [...new Set(found)];
}

function printGrouped(issues: LintIssue[], heading: string): void {
  if (issues.length === 0) return;
  console.log(`  ${heading}`);
  const byRule = new Map<string, LintIssue[]>();
  for (const i of issues) byRule.set(i.rule, [...(byRule.get(i.rule) ?? []), i]);
  for (const [rule, list] of byRule) {
    console.log(`    ${rule} (${list.length})`);
    for (const i of list) console.log(`      - ${i.message}  [${i.path}]`);
  }
}

/** Uses the routing engine's example runner when it exports one (T05); otherwise examples are not run. */
async function loadExampleRunner(): Promise<RunRoutingExamples | undefined> {
  if (!existsSync(fileURLToPath(new URL(ROUTING, import.meta.url)))) return undefined;
  const routing = (await import(ROUTING)) as Record<string, unknown>;
  const runner = routing['runRoutingExamples'];
  if (typeof runner !== 'function') return undefined;
  // T05's runner takes the definition and returns one outcome per example; adapt it to the linter's shape.
  const run = runner as (def: Definition) => { id: string; passed: boolean; diff: string[] }[];
  return (def) => run(def).filter((o) => !o.passed).map((o) => ({ exampleId: o.id, message: o.diff.join('; ') }));
}

async function main(): Promise<number> {
  if (!existsSync(fileURLToPath(new URL(SEED, import.meta.url)))) {
    console.log(`lint:definitions: no seed module at ${SEED.replace('../', 'shared/')} yet (it arrives with T02); nothing to lint.`);
    return 0;
  }
  const definitions = collect((await import(SEED)) as Record<string, unknown>);
  if (definitions.length === 0) {
    console.error('lint:definitions: the seed module exports no definitions.');
    return 1;
  }
  const runRoutingExamples = await loadExampleRunner();
  if (!runRoutingExamples) console.log('lint:definitions: routing example runner not available; examples were not executed.');

  let errorCount = 0;
  for (const def of definitions) {
    const result = lintDefinition(def, runRoutingExamples ? { runRoutingExamples } : {});
    errorCount += result.errors.length;
    console.log(`${def.typeId} v${def.version}: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    printGrouped(result.errors, 'Errors');
    printGrouped(result.warnings, 'Warnings');
  }
  return errorCount > 0 ? 1 : 0;
}

process.exit(await main());
