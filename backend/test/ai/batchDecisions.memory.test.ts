import { runBatchSuite } from './batchDecisions.suite.ts';

runBatchSuite('in-memory table', { table: async () => ({ dispose: async () => undefined }) });
