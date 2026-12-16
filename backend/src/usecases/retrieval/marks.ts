// The "Not similar" store is the table adapter of the index (marks sit in the subject request's partition). A store without it cannot mark.
import type { RetrievalIndexStore, SimilarMarkStore } from '@intake/shared/ports/retrieval';

export const marksOf = (index: RetrievalIndexStore): SimilarMarkStore | undefined => {
  const maybe = index as Partial<SimilarMarkStore>;
  return typeof maybe.putMark === 'function' && typeof maybe.deleteMark === 'function' && typeof maybe.listMarks === 'function' ? (index as unknown as SimilarMarkStore) : undefined;
};
