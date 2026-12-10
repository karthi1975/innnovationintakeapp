import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { runItemTableContract } from './itemTable.contract.ts';

runItemTableContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));
