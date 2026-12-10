// Suggestion ids are `<jobUlid>-<nnn>`: no '#', so they can sit in a URL path.
const pad3 = (n: number): string => String(n).padStart(3, '0');

export const suggestionId = (jobId: string, n: number): string => `${jobId}-${pad3(n)}`;

/** `<jobUlid>-<nnn>` to its parts, or null when the id is not of that form. */
export function parseSuggestionId(id: string): { jobId: string; n: number } | null {
  const m = /^([A-Za-z0-9]+)-(\d{1,6})$/.exec(id);
  return m ? { jobId: m[1] as string, n: Number(m[2]) } : null;
}

export { pad3 };
