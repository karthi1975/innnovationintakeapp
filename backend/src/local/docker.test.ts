import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DOCKER_NOT_RUNNING_MESSAGE, isDockerRunning } from './docker.ts';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
// Points the Docker CLI at a socket that does not exist, so no real Docker Desktop is touched.
const NO_DOCKER = { ...process.env, DOCKER_HOST: 'unix:///nonexistent/intake-test-docker.sock' };

describe('Docker check', () => {
  it('says the engine is not running when the socket does not exist', async () => {
    expect(await isDockerRunning(NO_DOCKER)).toBe(false);
  });

  it('the message tells the person what to do', () => {
    expect(DOCKER_NOT_RUNNING_MESSAGE).toBe('Docker Desktop is not running. Start it, wait until it says it is running, then run `npm run local` again.');
  });

  it('`npm run local` prints the Docker message and exits non-zero when Docker is not running', () => {
    const r = spawnSync('npm', ['run', 'local'], { cwd: ROOT, env: NO_DOCKER, encoding: 'utf8', timeout: 90_000 });
    expect(r.status).not.toBe(0);
    expect(r.stderr + r.stdout).toContain(DOCKER_NOT_RUNNING_MESSAGE);
  }, 100_000);

  it('`npm run local:reset` and `test:contracts` stop the same way', () => {
    for (const script of ['local:reset', 'test:contracts']) {
      const r = spawnSync('npm', ['run', script], { cwd: ROOT, env: NO_DOCKER, encoding: 'utf8', timeout: 90_000 });
      expect(r.status, script).not.toBe(0);
      expect(r.stderr + r.stdout, script).toContain(DOCKER_NOT_RUNNING_MESSAGE);
    }
  }, 200_000);
});
