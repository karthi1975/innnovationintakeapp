import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAGE_CSP, applyBaseHeaders, cspFor } from './headers.ts';
import { serveStatic } from './static.ts';

let dir = '';
let outside = '';
let server: http.Server;

beforeAll(async () => {
  outside = mkdtempSync(join(tmpdir(), 'intake-outside-'));
  writeFileSync(join(outside, 'secret.txt'), 'outside-the-root');
  dir = mkdtempSync(join(tmpdir(), 'intake-static-'));
  const root = join(dir, 'dist-hosted');
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<!doctype html><title>app</title>');
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(2)');
  writeFileSync(join(root, 'assets', 'app-abc123.css'), 'body{}');
  writeFileSync(join(root, 'assets', 'font.woff2'), 'w');
  writeFileSync(join(root, 'assets', 'data.bin'), 'x');
  writeFileSync(join(root, 'assets', 'Roboto-Regular-abc123.ttf'), 'ttf');
  writeFileSync(join(root, '.env'), 'NOPE=1');
  writeFileSync(join(root, 'logo.svg'), '<svg/>');
  symlinkSync(outside, join(root, 'assets', 'linked'));
  writeFileSync(join(dir, 'package.json'), '{"name":"outside"}');
  server = http.createServer((req, res) => {
    applyBaseHeaders(res);
    void serveStatic(req, res, new URL(req.url ?? '/', 'http://x'), { root }).then((handled) => {
      if (!handled) {
        res.writeHead(418);
        res.end();
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  rmSync(dir, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

// A raw request, so the path is sent exactly as written (fetch would normalise `..`).
const raw = (path: string, method = 'GET'): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> =>
  new Promise((resolve, reject) => {
    const port = (server.address() as AddressInfo).port;
    const req = http.request({ host: '127.0.0.1', port, path, method }, (res) => {
      let body = '';
      res.on('data', (c: Buffer) => (body += c.toString()));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });

describe('static files', () => {
  it('serves index.html for / and for client-side routes, uncached', async () => {
    for (const path of ['/', '/submissions/abc', '/local/controls']) {
      const r = await raw(path);
      expect(r.status, path).toBe(200);
      expect(r.body).toContain('<title>app</title>');
      expect(r.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(r.headers['cache-control']).toBe('no-store');
    }
  });

  it('serves a hashed asset with the long cache header and the right type', async () => {
    const js = await raw('/assets/app-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect((await raw('/assets/app-abc123.css')).headers['content-type']).toBe('text/css; charset=utf-8');
    expect((await raw('/assets/font.woff2')).headers['content-type']).toBe('font/woff2');
    expect((await raw('/logo.svg')).headers['content-type']).toBe('image/svg+xml');
  });

  it('serves the PDF font file with the font type and the long cache header', async () => {
    const font = await raw('/assets/Roboto-Regular-abc123.ttf');
    expect(font.status).toBe(200);
    expect(font.headers['content-type']).toBe('font/ttf');
    expect(font.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('the sign-in page is part of the app: /access and /access/anything are client-side routes', async () => {
    for (const path of ['/access', '/access/']) expect((await raw(path)).body).toContain('<title>app</title>');
  });

  it('HEAD has headers and no body; other methods are not handled', async () => {
    const head = await raw('/assets/app-abc123.js', 'HEAD');
    expect(head.status).toBe(200);
    expect(head.body).toBe('');
    expect(head.headers['content-length']).toBe('14');
    expect((await raw('/', 'POST')).status).toBe(418);
  });

  it('404 for paths that leave the root, dot-files, symlinks out, and unknown extensions', async () => {
    for (const path of [
      '/../package.json',
      '/%2e%2e/package.json',
      '/assets/../../package.json',
      '/%2e%2e%2fpackage.json',
      '/.env',
      '/assets/%2e%2e/.env',
      '/assets/data.bin',
      '/assets/linked/secret.txt',
      '/assets/x%00.js',
      '/%E0%A4%A',
      '/assets\\..\\package.json',
      '/missing.js',
      '/assets/missing.css',
    ]) {
      const r = await raw(path);
      expect(r.status, path).toBe(404);
      expect(r.body, path).not.toContain('outside');
      expect(r.body, path).not.toContain('NOPE');
    }
  });

  it('headers: every response carries the base set; pages carry the page policy', async () => {
    for (const path of ['/', '/assets/app-abc123.js', '/.env']) {
      const r = await raw(path);
      expect(r.headers['strict-transport-security']).toBe('max-age=31536000');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['referrer-policy']).toBe('no-referrer');
      expect(r.headers['x-frame-options']).toBe('DENY');
      expect(r.headers['x-robots-tag']).toBe('noindex, nofollow');
      expect(r.headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
      expect(r.headers['cross-origin-opener-policy']).toBe('same-origin');
    }
    expect((await raw('/')).headers['content-security-policy']).toBe(PAGE_CSP);
    expect((await raw('/assets/app-abc123.js')).headers['content-security-policy']).toBe(PAGE_CSP);
  });
});

describe('content security policy', () => {
  it('never allows eval, and keeps scripts to this site', () => {
    expect(PAGE_CSP).not.toContain('unsafe-eval');
    expect(PAGE_CSP).toContain("script-src 'self';");
    expect(PAGE_CSP).toContain("frame-ancestors 'none'");
    expect(PAGE_CSP).toContain("object-src 'none'");
  });
  it('API paths get the locked-down policy, pages the page policy', () => {
    expect(cspFor('/api/me')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(cspFor('/local-blobs/x')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(cspFor('/access/session')).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(cspFor('/')).toBe(PAGE_CSP);
  });
});
