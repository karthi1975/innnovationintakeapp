import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { runAiRepositoryContract } from './aiRepositories.contract.ts';

runAiRepositoryContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));
