import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { runRepositoryContract } from './repositories.contract.ts';

runRepositoryContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));
