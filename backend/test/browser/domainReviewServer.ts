// The server behind frontend/e2e/domainReview.spec.ts (ARCH-evidence-desk T19). The real local API over an in-memory table with the
// front-door sample requests, and a SCRIPTED model: it never reaches an AI service. What the script answers is set from the test by a tiny
// control port (GET /mode?m=brief|answer|both|fail). Lives under backend/test because lint forbids the frontend from importing the backend.
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Definition } from '@intake/shared/definitions/types';
import type { AiJob } from '@intake/shared/ports/ai';
import type { LlmClient, LlmRequest, LlmResponse } from '@intake/shared/ports/index';
import { loadLocalConfig } from '../../src/local/config.ts';
import { createLocalControls } from '../../src/local/controls/state.ts';
import { buildLocalRuntime } from '../../src/local/deps.ts';
import { PERSONAS } from '../../src/local/personas.ts';
import { ExampleDriver, multi, partA } from '../../src/local/seed/frontDoor/examples.ts';
import { runSeed } from '../../src/local/seed/index.ts';
import { SteppedClock } from '../../src/local/seed/steppedClock.ts';
import { createLocalServer, listen } from '../../src/local/server.ts';
import { toWorkflowSubmission } from '../../src/usecases/submissions/workflowSubmission.ts';
import { applyAiRoutingAdds, SYSTEM_AI_ACTOR } from '../../src/usecases/workspace/aiRoutingAdds.ts';
import { MemoryItemTable } from '../fakes/memoryItemTable.ts';


/** The driver's clock for the control port: real time, never going back. A stepped clock runs ahead of real time (+1 s per event), so a step taken in the page would be stamped before the request's own events and "a later event exists" would refuse Undo. */
class NowClock extends SteppedClock {
  private last = 0;
  override now(): string {
    this.last = Math.max(Date.now(), this.last + 1);
    return new Date(this.last).toISOString();
  }
}

export const DOMAIN_REVIEW_API_PORT = 3103;
export const DOMAIN_REVIEW_CONTROL_PORT = 3104;

/** A made-up problem of exactly 300 characters: it is the quote the AI "added Security" on, so a 300-character quote can be opened in the request. */
export const LONG_PROBLEM = 'Visitors to the new east wing cannot tell which lift goes to which unit, so they ask passing staff, who stop what they are doing to walk them there. This happens dozens of times a day, and new staff and volunteers get asked as often as anyone, which slows the unit down each single hour of every day.';
if (LONG_PROBLEM.length !== 300) throw new Error(`LONG_PROBLEM must be 300 characters, it is ${LONG_PROBLEM.length}`);

type Mode = 'brief' | 'answer' | 'both' | 'fail';

/** Words in the sample requests the scripted model may quote, most useful first. The first one found is used. */
const QUOTES = ['Nurses walk long distances to fetch medications', 'Staff copy lab results between two systems by hand', 'Maintenance requests sit in the mailbox of one person'];

function answersBlock(request: LlmRequest): string {
  return request.messages.map((m) => m.content).join('\n').match(/<answers>\n([\s\S]*?)\n<\/answers>/)?.[1] ?? '';
}

function pickQuote(block: string): string {
  for (const q of QUOTES) if (block.includes(q)) return q;
  const line = block.split('\n').find((l) => l.includes(': ') && l.length > 30) ?? '';
  return line.slice(line.indexOf(': ') + 2).slice(0, 60).trim();
}

function pastBlock(request: LlmRequest): string | undefined {
  return request.messages.map((m) => m.content).join('\n').match(/<past id="P1">\n([\s\S]*?)\n<\/past>/)?.[1];
}

export function scriptedClient(state: { mode: Mode }): LlmClient {
  return {
    generate: async (request: LlmRequest): Promise<LlmResponse> => {
      if (state.mode === 'fail') throw new Error('scripted failure');
      const schema = (request.jsonSchema ?? {}) as { properties?: Record<string, { properties?: Record<string, unknown> }> };
      const props = schema.properties ?? {};
      const block = answersBlock(request);
      const quote = pickQuote(block);
      const out: Record<string, unknown> = {};
      if (props.answers) {
        const keys = Object.keys((props.answers as { properties?: Record<string, unknown> }).properties ?? {});
        out.answers = Object.fromEntries(
          keys.map((k, i) => [k, state.mode !== 'brief' && i === 0 ? { value: 'Moderate. It handles medicine counts on the hospital network.', quote } : null]),
        );
      }
      if (props.brief) out.brief = state.mode === 'answer' ? [] : [{ text: 'A robot would carry medicine to inpatient rooms.', quote }];
      if (props.comparisons) {
        const past = pastBlock(request);
        const there = past?.split('\n').find((l) => l.length > 30)?.replace(/^[^:]*: /, '').slice(0, 40).trim();
        out.comparisons = past && there && state.mode !== 'answer' ? [{ ref: 'P1', point: 'A similar request was reviewed before.', quoteHere: quote, quoteThere: there }] : [];
      }
      return { json: out, model: 'scripted', usage: { inputTokens: 1, outputTokens: 1 }, latencyMs: 3 };
    },
  };
}

export async function startDomainReviewApi(port: number = DOMAIN_REVIEW_API_PORT, controlPort: number = DOMAIN_REVIEW_CONTROL_PORT): Promise<{ stop: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'domain-review-api-'));
  const state: { mode: Mode } = { mode: 'both' };
  const controls = createLocalControls();
  const rt = buildLocalRuntime(loadLocalConfig({ LOCAL_DYNAMODB_ENDPOINT: 'http://127.0.0.1:8125' }), { controls, table: new MemoryItemTable(), blobRoot: dir, envFile: join(dir, 'no-such.env'), inner: scriptedClient(state) });
  await runSeed(rt.deps, undefined, { profile: 'frontDoor', itrBrief: true });

  // A request of Jamie's that routes Data, Applications and Project Management, with a 300-character problem; the AI then adds Security on that quote.
  const driver = new ExampleDriver({ deps: rt.deps, clock: new NowClock(), personas: PERSONAS });
  const id = await driver.draft('jamie-doe', {
    ...partA({ title: 'East wing lift signs', narrative: 'Signs that say which lift goes where.', sponsor: 'riley-chen', problem: LONG_PROBLEM, beneficiaries: 'Visitors and unit staff.', outcome: 'Visitors find their unit alone.', success: 'Fewer visitors ask staff the way.', neededBy: 'Within three months' }),
    'route.existingService': 'yes',
    'route.agreement': 'no',
    'route.newDesign': 'no',
    'route.nonPublicData': 'yes',
    'basics.involvesPHI': 'no',
    'route.application': 'yes',
    'route.applicationKinds': multi('changeOrFeature'),
    'route.newProduct': 'no',
    'route.usesAI': 'no',
    'route.safety': 'no',
    'route.effort': 'le80',
  });
  await driver.send('jamie-doe', id);
  const jobId = 'JOB-T19';
  const withTask = (def: Definition): Definition => ({ ...def, aiTasks: [...def.aiTasks, { kind: 'routingAdds', roles: [], stages: ['triage', 'domainReview'], runAfter: ['submit', 'respondInfo'], maxItems: 2 } as unknown as Definition['aiTasks'][number]] });
  const addDeps = { ...rt.deps, definitions: { ...rt.deps.definitions, getPublished: async (t: string, v?: number) => withTask((await rt.deps.definitions.getPublished(t, v))!) } as typeof rt.deps.definitions };
  const job: AiJob = { id: jobId, submissionId: id, task: 'routingAdds', status: 'running', requestedBy: 'system:ai', createdAt: rt.deps.clock.now() };
  await rt.deps.aiJobs.createJob(job);
  await rt.deps.aiJobs.acquireLock(id, 'routingAdds', undefined, 600, Math.floor(Date.parse(rt.deps.clock.now()) / 1000), jobId);
  const ws = toWorkflowSubmission((await rt.deps.submissionReader.load(id))!, []);
  const added = await applyAiRoutingAdds(addDeps, SYSTEM_AI_ACTOR, id, {
    jobId,
    expectedVersion: ws.version,
    adds: [{ domains: ['security'], ai: { jobId, criterionId: 'security.newDevice', criterionText: 'The request puts a new device on the network.', criterionShort: 'a new device is put on the network', evidence: [{ quote: LONG_PROBLEM, sourceQuestionId: 'strat.problem', sourceLabel: 'What business problem are you trying to solve?' }], inference: 'The signs would be screens on the hospital network.', confidence: 'plain' as const, prerequisiteBy: 'evidence' as const } }],
  });
  if (added.status !== 'applied') throw new Error(`the sample AI add was not applied: ${JSON.stringify(added)}`);

  const server = createLocalServer({ deps: rt.deps, port, blobs: rt.blobs, controls });
  await listen(server, port);
  const api = `http://127.0.0.1:${port}`;

  // The ninth IT domain: the coordinator adds Innovation to the Medication robot request, so every IT domain has a request to review.
  const as = { 'X-Local-Persona': 'bea-lin', 'content-type': 'application/json' };
  const queue = (await (await fetch(`${api}/api/queues/itRequest/domains/security`, { headers: as })).json()) as { items: { id: string; reference: string }[] };
  const robot = queue.items.find((i) => i.reference === 'ITR-2026-0001');
  if (!robot) throw new Error('the Medication robot sample is not in the Security queue');
  const view = (await (await fetch(`${api}/api/submissions/${robot.id}`, { headers: as })).json()) as { submission: { version: number } };
  const res = await fetch(`${api}/api/submissions/${robot.id}/routing/add`, { method: 'POST', headers: as, body: JSON.stringify({ domains: ['innovation'], reason: 'Sample: a second look from Innovation.', expectedVersion: view.submission.version }) });
  if (!res.ok) throw new Error(`adding Innovation answered ${res.status}: ${await res.text()}`);

  // More requests for the queue checks (frontend/e2e/queues.spec.ts): new ones sent by a requester, so they arrive in triage and need the coordinator.
  // `/new?n=2` makes 2 and answers their ids; `/bulk?n=200` makes that many at once. `/new?kept=1` writes text that disagrees with the answers, so the requester keeps a check for the coordinator. Titles are made-up words with a number.
  let made = 0;
  const makeRequests = async (n: number, kept = false, opts: { title?: string; draftOnly?: boolean } = {}): Promise<string[]> => {
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      made += 1;
      const title = opts.title ?? `Sample request ${String(made).padStart(3, '0')} for the queue`;
      const rid = await driver.draft('jamie-doe', {
        ...partA({ title, narrative: kept ? 'A made-up request. It will keep patient data and employee data in a new table, under new terms of use.' : 'A made-up request for the queue checks.', sponsor: 'riley-chen', problem: 'Nurses walk long distances to fetch things.', beneficiaries: 'Unit staff.', outcome: 'Less walking.', success: 'Fewer steps.', neededBy: 'Within three months' }),
        'route.existingService': 'yes',
        'route.agreement': 'no',
        'route.newDesign': 'no',
        'route.nonPublicData': 'no',
        'basics.involvesPHI': 'no',
        'route.application': 'no',
        'route.newProduct': 'no',
        'route.usesAI': 'no',
        'route.safety': 'no',
        'route.effort': 'le80',
      });
      if (!opts.draftOnly) await driver.send('jamie-doe', rid);
      ids.push(rid);
    }
    return ids;
  };
  // `/staged?to=governance` (or `decided`): a new request taken the way the samples are: routed, sent to the domains, answered and signed by each, sent to governance (and decided).
  const staged = async (to: string): Promise<string> => {
    const id = (await makeRequests(1))[0]!;
    const call = async (path: string, method: string, body: unknown): Promise<void> => {
      const r = await fetch(`${api}${path}`, { method, headers: as, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(`${method} ${path} answered ${r.status}: ${await r.text()}`);
    };
    const version = async (): Promise<number> => ((await (await fetch(`${api}/api/submissions/${id}/workspace`, { headers: as })).json()) as { version: number }).version;
    await call(`/api/submissions/${id}/routing/add`, 'POST', { domains: ['security', 'applications'], reason: 'Made up for the check.', expectedVersion: await version() });
    await call(`/api/submissions/${id}/transitions`, 'POST', { transitionId: 'sendToDomains', expectedVersion: await version() });
    for (const domain of ['security', 'applications', 'projectManagement'] as const) await driver.answerAndSign(id, domain, 'Made up sign-off.');
    await driver.toGovernance(id, 'eac');
    if (to === 'decided') await driver.recordDecision(id, { 'gov.decision': 'approved', 'gov.date': new Date().toISOString().slice(0, 10) });
    return id;
  };
  const control = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const m = url.searchParams.get('m');
    if (url.pathname === '/mode' && (m === 'brief' || m === 'answer' || m === 'both' || m === 'fail')) state.mode = m;
    // Steps for the requester-page checks (S24), one request at a time: `/make?title=&draft=1`, `/sign?id=&domain=&comment=`, `/gov?id=&body=`, `/decide?id=&outcome=`.
    const reply = (p: Promise<unknown>): void => {
      void p.then(
        (v) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(v ?? []));
        },
        (e: unknown) => {
          res.writeHead(500, { 'content-type': 'text/plain' });
          res.end(String(e));
        },
      );
    };
    const q = (k: string): string => url.searchParams.get(k) ?? '';
    if (url.pathname === '/make') return reply(makeRequests(1, false, { ...(q('title') ? { title: q('title') } : {}), draftOnly: q('draft') === '1' }));
    if (url.pathname === '/sign') return reply(driver.answerAndSign(q('id'), q('domain') as never, q('comment') || 'Made up sign-off.'));
    if (url.pathname === '/gov') return reply(driver.toGovernance(q('id'), q('body') || 'eac'));
    if (url.pathname === '/decide') return reply(driver.recordDecision(q('id'), { 'gov.decision': q('outcome') || 'approved', 'gov.date': new Date().toISOString().slice(0, 10) }));
    if (url.pathname === '/staged') {
      void staged(url.searchParams.get('to') ?? 'governance').then(
        (id) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify([id]));
        },
        (e: unknown) => {
          res.writeHead(500, { 'content-type': 'text/plain' });
          res.end(String(e));
        },
      );
      return;
    }
    if (url.pathname === '/new' || url.pathname === '/bulk') {
      const n = Math.min(300, Math.max(1, Number(url.searchParams.get('n') ?? '1')));
      void makeRequests(n, url.searchParams.get('kept') === '1').then(
        (ids) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify(ids));
        },
        (e: unknown) => {
          res.writeHead(500, { 'content-type': 'text/plain' });
          res.end(String(e));
        },
      );
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(state.mode);
  });
  await new Promise<void>((r) => control.listen(controlPort, '127.0.0.1', r));
  return {
    stop: async () => {
      await new Promise<void>((r) => control.close(() => r()));
      await rt.scanner.idle();
      await new Promise<void>((r) => server.close(() => r()));
      await rm(dir, { recursive: true, force: true });
    },
  };
}

// Run directly (by the spec): start, say so, and stop on a signal.
if (import.meta.url === `file://${process.argv[1]}`) {
  const api = await startDomainReviewApi(Number(process.env.DOMAIN_REVIEW_API_PORT ?? DOMAIN_REVIEW_API_PORT), Number(process.env.DOMAIN_REVIEW_CONTROL_PORT ?? DOMAIN_REVIEW_CONTROL_PORT));
  console.log('domain-review api ready');
  const stop = () => void api.stop().then(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}
