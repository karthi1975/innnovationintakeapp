export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** ARCH-hosted-test 8 and 10 "Deploy files": the Railway files cannot drift from the files the rest of the repository relies on. */
const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const APP_DOCKERFILE = 'deploy/railway/app.Dockerfile';
const DB_DOCKERFILE = 'deploy/railway/dynamodb.Dockerfile';
const dynamoTag = (text: string): string | undefined => /amazon\/dynamodb-local:([\w.-]+)/.exec(text)?.[1];

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

describe('Railway deployment files', () => {
  it('the DynamoDB Local tag equals the tag in docker-compose.local.yml and in CI', () => {
    const tag = dynamoTag(read(DB_DOCKERFILE));
    expect(tag).toBeTruthy();
    expect(dynamoTag(read('docker-compose.local.yml'))).toBe(tag);
    expect(dynamoTag(read('.github/workflows/ci.yml'))).toBe(tag);
  });

  it('the database image runs as root on the volume path with the compose file command', () => {
    const text = read(DB_DOCKERFILE);
    expect(text).toMatch(/^USER root$/m);
    expect(text).toContain('"-jar", "DynamoDBLocal.jar", "-sharedDb", "-dbPath", "/home/dynamodblocal/data"');
  });

  it('the app image uses the Node major from .nvmrc, runs as the node user and starts the same way as start:hosted', () => {
    const text = read(APP_DOCKERFILE);
    const major = read('.nvmrc').trim().replace(/^v/, '').split('.')[0];
    expect(text).toMatch(new RegExp(`^FROM node:${major}-bookworm-slim`, 'm'));
    expect(text).toMatch(/^USER node$/m);
    expect(text).toMatch(/^RUN npm ci$/m);
    expect(text).toMatch(/^RUN npm run build:hosted$/m);
    expect(text).toContain('CMD ["node", "--import", "tsx", "backend/src/local/hosted/server.ts"]');
    // The script, once the root package.json has it (HT-6), runs the same entry point.
    const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;
    if (scripts['start:hosted']) expect(scripts['start:hosted']).toBe('node --import tsx backend/src/local/hosted/server.ts');
  });

  it('the app image never bakes in the test-mode switch or any setting', () => {
    const text = read(APP_DOCKERFILE);
    expect(text).not.toMatch(/^\s*(ENV|ARG)\s+(HOSTED_|LLM_|LOCAL_|OPENAI|OPEN_AI)/m);
    expect(text).not.toMatch(/NODE_ENV=production/);
  });

  it('.dockerignore keeps secrets, documents and local data out of the image', () => {
    const lines = read('.dockerignore').split('\n').map((l) => l.trim());
    for (const entry of ['.git', '.env', '.env.*', 'secrets.enc.env', '.sops.yaml', 'docs', '.local', '**/node_modules', '**/dist', '**/dist-hosted']) {
      expect(lines, entry).toContain(entry);
    }
  });

  it('both optional Railway files use their own Dockerfile; only the app has a health check', () => {
    const app = JSON.parse(read('deploy/railway/app.railway.json')) as { build: Record<string, unknown>; deploy: Record<string, unknown> };
    const db = JSON.parse(read('deploy/railway/dynamodb.railway.json')) as { build: Record<string, unknown>; deploy: Record<string, unknown> };
    expect(app.build).toMatchObject({ builder: 'DOCKERFILE', dockerfilePath: APP_DOCKERFILE });
    expect(db.build).toMatchObject({ builder: 'DOCKERFILE', dockerfilePath: DB_DOCKERFILE });
    expect(app.deploy).toMatchObject({ healthcheckPath: '/healthz', healthcheckTimeout: 300, restartPolicyType: 'ON_FAILURE', restartPolicyMaxRetries: 5 });
    expect(db.deploy).toMatchObject({ restartPolicyType: 'ON_FAILURE' });
    expect(app.deploy).not.toHaveProperty('numReplicas');
    expect(db.deploy).not.toHaveProperty('numReplicas');
    expect(db.deploy).not.toHaveProperty('healthcheckPath');
  });

  it('no file under deploy/ assigns a value to a secret setting, and the old shared password setting is gone', () => {
    const files = filesUnder(join(ROOT, 'deploy'));
    expect(files.length).toBeGreaterThan(4);
    const assigned = /\b(HOSTED_USERS|HOSTED_SESSION_SECRET|LLM_API_KEY|HOSTED_ACCESS_PASSWORD)\b\s*(?:=|:)\s*["']?[^\s"'|`<(]/;
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(assigned.test(text), f).toBe(false);
      expect(text, f).not.toContain('HOSTED_ACCESS_PASSWORD');
      expect(/scrypt\$[A-Za-z0-9+/=_-]{8,}/.test(text), `${f} holds a password hash`).toBe(false);
    }
  });

  it('the README documents every variable of the design, marks Railway assumptions as not verified and names the hash tool', () => {
    expect(existsSync(join(ROOT, 'deploy/railway/README.md'))).toBe(true);
    const text = read('deploy/railway/README.md');
    for (const name of [
      'HOSTED_TEST_MODE', 'PORT', 'HOSTED_PUBLIC_DOMAIN', 'HOSTED_USERS', 'HOSTED_SESSION_SECRET', 'HOSTED_SESSION_MINUTES',
      'HOSTED_DYNAMODB_ENDPOINT', 'HOSTED_DATA_DIR', 'HOSTED_SEED_PROFILE', 'HOSTED_RESET_STAMP', 'HOSTED_AI_DAILY_CAP',
      'HOSTED_ITR_AI', 'HOSTED_ITR_CHECKS_AI', 'HOSTED_ITR_BRIEF', 'HOSTED_ITR_INSIGHTS', 'HOSTED_ITR_ROUTING_AI',
      'LLM_PROVIDER', 'LLM_BASE_URL', 'LLM_MODEL', 'LLM_RESPONSE_FORMAT', 'LLM_REASONING_ALLOWANCE_TOKENS', 'LLM_API_KEY',
    ]) {
      expect(text, name).toContain(name);
    }
    expect(text).toContain('npm run hosted:hash-password -- <username>');
    expect(text).toMatch(/not verified/i);
    expect(text).toContain('/home/dynamodblocal/data');
    expect(text).toContain('dynamodb.railway.internal');
    expect(text).toContain('RAILWAY_DOCKERFILE_PATH');
    expect(text).toContain('RAILWAY_RUN_UID');
    expect(text).toContain('openai-gpt-4o');
    expect(text).not.toContain('openai-gpt-oss-120b');
    expect(text).not.toMatch(/\bdisks?\b/i);
  });

  it('the Dockerfiles say volume, not disk', () => {
    expect(read(APP_DOCKERFILE)).not.toMatch(/\bdisks?\b/i);
    expect(read(DB_DOCKERFILE)).not.toMatch(/\bdisks?\b/i);
  });
});
