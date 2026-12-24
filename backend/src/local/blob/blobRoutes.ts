export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The local server's `/local-blobs/*` routes (ARCH ADR-5, ADR-13): they serve the signed upload and download URLs the
// `DiskBlobStore` hands out. Not in the route manifest, and nothing like them exists in the cloud (S3 does this itself).
// The same routes answer under `/api/local-blobs/*`, which is the path the browser can reach through the dev proxy.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { errorResponse } from '../../http/responses.ts';
import type { ErrorCode } from '@intake/shared/api/common';
import type { DiskBlobStore } from './DiskBlobStore.ts';

const PREFIXES = ['/api/local-blobs/', '/local-blobs/'] as const;

const CODE: Record<number, ErrorCode> = { 400: 'VALIDATION', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE' };

function fail(res: ServerResponse, status: number, message: string): void {
  const r = errorResponse(CODE[status] ?? 'INTERNAL', message);
  res.writeHead(r.statusCode, r.headers);
  res.end(r.body);
}

/** An ASCII-only fallback plus the UTF-8 form, so any display name downloads under its own name. */
function disposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/** Handles the request when its path is a blob path; returns false for any other path. */
export async function handleBlobRequest(store: DiskBlobStore, req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
  const prefix = PREFIXES.find((p) => url.pathname.startsWith(p));
  if (!prefix) return false;
  const key = decodeURIComponent(url.pathname.slice(prefix.length));
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'PUT') {
    const check = store.checkUpload(key, url.searchParams);
    if (!check.ok) {
      req.resume();
      fail(res, check.status, check.message);
      return true;
    }
    const header = req.headers['content-length'];
    const length = header === undefined ? null : Number(header);
    const done = await store.acceptUpload(key, req, Number.isFinite(length) ? length : null, check);
    if (!done.ok) fail(res, done.status, done.message);
    else {
      res.writeHead(200, { 'cache-control': 'no-store' });
      res.end();
    }
    return true;
  }
  if (method === 'GET') {
    const opened = await store.openDownload(key, url.searchParams);
    if (!opened.ok) {
      fail(res, opened.status, opened.message);
      return true;
    }
    res.writeHead(200, {
      'content-type': opened.contentType,
      'content-length': String(opened.size),
      'content-disposition': disposition(opened.fileName),
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox',
      'cache-control': 'no-store',
    });
    opened.stream.pipe(res);
    return true;
  }
  fail(res, 404, 'That method is not available here.');
  return true;
}
