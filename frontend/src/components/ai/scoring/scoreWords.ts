import type { ScoreRubricView } from '@intake/shared/api/ai';

/** "3.5 of 5": the number, always shown with the top of the scale. */
export const scoreText = (score: number, rubric: Pick<ScoreRubricView, 'scale'> | undefined): string => `${score} of ${rubric?.scale.max ?? 5}`;

/**
 * The words for a score: the rubric's own words for the nearest scale point that has some. A score between two
 * points is read as the nearer one; it is never shown as a colour.
 */
export function scoreWords(score: number, rubric: Pick<ScoreRubricView, 'scale'> | undefined): string | undefined {
  const anchors = rubric?.scale.anchors;
  if (!anchors) return undefined;
  const points = Object.keys(anchors).map(Number).filter(Number.isFinite);
  if (points.length === 0) return undefined;
  const nearest = points.reduce((best, p) => (Math.abs(p - score) < Math.abs(best - score) ? p : best));
  return anchors[nearest];
}
