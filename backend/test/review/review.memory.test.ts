import { runReviewSuite } from './review.suite.ts';

runReviewSuite('in-memory table', { table: async () => ({ dispose: async () => undefined }) });
