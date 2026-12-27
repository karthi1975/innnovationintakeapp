export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// Serves the built web pages (`frontend/dist-hosted`) for the hosted test site (ARCH-hosted-test §3). GET and HEAD only; a fixed list of
// file types; nothing outside the root, no dot-files, no symlink that leads out. An unknown path with no extension is a client-side
// route, so it gets `index.html`.
import { readFile, realpath, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, sep } from 'node:path';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export interface StaticOptions {
  /** The folder to serve, for example `frontend/dist-hosted`. */
  root: string;
}

function notFound(res: ServerResponse): void {
  res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" });
  res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found.' } }));
}

/** The relative path to read, or null when the request path is not allowed. */
function relativeOf(pathname: string): string[] | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const segments = decoded.split('/').filter((s) => s !== '');
  if (segments.some((s) => s.startsWith('.'))) return null;
  return segments;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Handles the request when it is a GET or HEAD; returns false for any other method (the caller answers). */
export async function serveStatic(req: IncomingMessage, res: ServerResponse, url: URL, options: StaticOptions): Promise<boolean> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return false;
  const segments = relativeOf(url.pathname);
  if (segments === null) return (notFound(res), true);

  let realRoot: string;
  try {
    realRoot = await realpath(options.root);
  } catch {
    return (notFound(res), true);
  }

  const wanted = segments.length === 0 ? ['index.html'] : segments;
  const extension = extname(wanted[wanted.length - 1] as string).toLowerCase();
  let target = join(realRoot, ...wanted);
  let name = wanted[wanted.length - 1] as string;
  if (extension === '') {
    if (!(await isFile(target))) {
      target = join(realRoot, 'index.html');
      name = 'index.html';
    }
  } else if (TYPES[extension] === undefined) {
    return (notFound(res), true);
  }
  const finalExtension = extname(name).toLowerCase();
  const type = TYPES[finalExtension];
  if (type === undefined) return (notFound(res), true);

  let real: string;
  try {
    real = await realpath(target);
  } catch {
    return (notFound(res), true);
  }
  if (!real.startsWith(realRoot + sep) || !(await isFile(real))) return (notFound(res), true);

  const body = await readFile(real);
  const hashed = segments[0] === 'assets';
  res.writeHead(200, {
    'content-type': type,
    'content-length': body.length,
    'cache-control': hashed && finalExtension !== '.html' ? 'public, max-age=31536000, immutable' : 'no-store',
  });
  res.end(method === 'HEAD' ? undefined : body);
  return true;
}
