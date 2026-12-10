import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { runFlagsContract } from './flagsRepository.contract.ts';

runFlagsContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));
