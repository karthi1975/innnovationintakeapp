// Matches a request path against manifest templates such as `/api/submissions/{id}`.
import type { HttpMethod, ManifestEntry } from './routes.manifest.ts';

export interface RouteMatch {
  entry: ManifestEntry;
  params: Record<string, string>;
}

function matchPath(template: string, path: string): Record<string, string> | null {
  const t = template.split('/');
  const p = path.split('/');
  if (t.length !== p.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < t.length; i += 1) {
    const seg = t[i] as string;
    const actual = p[i] as string;
    if (seg.startsWith('{') && seg.endsWith('}')) {
      if (actual === '') return null;
      try {
        params[seg.slice(1, -1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (seg !== actual) return null;
  }
  return params;
}

export function matchRoute(manifest: readonly ManifestEntry[], method: string, path: string): RouteMatch | null {
  for (const entry of manifest) {
    if (entry.method !== (method.toUpperCase() as HttpMethod)) continue;
    const params = matchPath(entry.path, path);
    if (params) return { entry, params };
  }
  return null;
}

/** True when the path matches some route under a different method (so the answer is 405, not 404). */
export function pathExists(manifest: readonly ManifestEntry[], path: string): boolean {
  return manifest.some((e) => matchPath(e.path, path) !== null);
}
