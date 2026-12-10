export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Docker helpers for the local run: check, start, wait, stop. The table itself is created by the
// DynamoDB driver's `ensureTable` (adapters/dynamodb/tableAdmin.ts) once the container answers.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { isReachable } from '../adapters/dynamodb/tableAdmin.ts';

export const DOCKER_NOT_RUNNING_MESSAGE =
  'Docker Desktop is not running. Start it, wait until it says it is running, then run `npm run local` again.';

/** Compose project name: lets scripts stop exactly the container this app started, and nothing else. */
export const COMPOSE_PROJECT = 'innovation-intake-local';

export const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const COMPOSE_FILE = `${REPO_ROOT}docker-compose.local.yml`;

interface Ran {
  code: number;
  stdout: string;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env, timeoutMs = 120_000): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    child.stderr.on('data', () => undefined);
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('error', () => {
      clearTimeout(timer);
      resolve({ code: 127, stdout });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, stdout });
    });
  });
}

/** True when the Docker engine answers `docker info`. Honours DOCKER_HOST (tests point it at a bogus socket). */
export async function isDockerRunning(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  return (await run('docker', ['info', '--format', '{{.ServerVersion}}'], env, 20_000)).code === 0;
}

const compose = (...args: string[]): string[] => ['compose', '-f', COMPOSE_FILE, '-p', COMPOSE_PROJECT, ...args];

export async function isContainerRunning(): Promise<boolean> {
  const r = await run('docker', compose('ps', '--status', 'running', '-q', 'dynamodb'));
  return r.code === 0 && r.stdout.trim() !== '';
}

/** Starts (or reuses) the DynamoDB Local container. Returns true when this call started it. */
export async function startDynamo(): Promise<boolean> {
  if (await isContainerRunning()) return false;
  mkdirSync(`${REPO_ROOT}.local/dynamodb`, { recursive: true });
  const r = await run('docker', compose('up', '-d', 'dynamodb'));
  if (r.code !== 0) throw new Error('Could not start the DynamoDB Local container. Run `docker compose -f docker-compose.local.yml up dynamodb` to see why.');
  return true;
}

/** Stops and removes the container; the data stays in .local/dynamodb. */
export async function stopDynamo(): Promise<void> {
  await run('docker', compose('down'));
}

export async function waitForDynamo(client: DynamoDBClient, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isReachable(client)) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('DynamoDB Local did not answer in time.');
}
