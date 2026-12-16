/**
 * Reading the combined insights (committeeSummary version 2, ARCH-ai-assistance §2.5 C5, S-A5) out of a draft or a confirmed
 * summary. A version 1 summary has only `text` and `quotes`; a version 2 one also carries `points`, `differences` and `nothingYet`.
 * Nothing here decides anything: it only groups what the server kept and words who said it.
 */
import { domainOfSection, isCommitteeInsightsPayload, type CommitteeInsightsPayload, type InsightPoint, type InsightSectionId } from '@intake/shared/ports/insights';

/** The insights of a draft or confirmed summary, or undefined for a version 1 summary (text and quotes only). */
export const readInsights = (summary: unknown): CommitteeInsightsPayload | undefined => (isCommitteeInsightsPayload(summary) ? summary : undefined);

/** True when there is nothing to confirm but the "nothing yet" list: no point and no difference. */
export const hasNothingToConfirm = (i: CommitteeInsightsPayload): boolean => i.points.length === 0 && i.differences.length === 0;

/** "projectManagement" -> "Project management", "ai" -> "AI". Used only when the server gave no label. */
const humanise = (id: string): string => {
  if (id.toLowerCase() === 'ai') return 'AI';
  const words = id.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The label of a domain: the label the server sent in `nothingYet` or the page gave, else a readable form of the id. */
export const domainName = (id: string, labels: Readonly<Record<string, string>>): string => labels[id] ?? humanise(id);

/** Whose words a quote is: "The requester wrote", "Legal answered" (door answers), "Security wrote" (a sign-off comment). */
export const whoSaid = (section: InsightSectionId, labels: Readonly<Record<string, string>>): string => {
  if (section === 'request') return 'The requester wrote';
  const name = domainName(domainOfSection(section) ?? '', labels);
  return section.startsWith('door:') ? `${name} answered` : `${name} wrote`;
};

export interface PointGroup {
  /** `request` for the requester's own answers, else the domain id. */
  key: string;
  heading: string;
  points: InsightPoint[];
}

/** Points grouped by the domain of their section: the request first, then domains in the order they first appear. */
export const groupPoints = (points: readonly InsightPoint[], labels: Readonly<Record<string, string>>): PointGroup[] => {
  const groups = new Map<string, PointGroup>();
  for (const p of points) {
    const domain = domainOfSection(p.section);
    const key = domain ?? 'request';
    const g = groups.get(key) ?? { key, heading: domain === undefined ? 'The request' : domainName(domain, labels), points: [] };
    g.points.push(p);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => Number(b.key === 'request') - Number(a.key === 'request'));
};
