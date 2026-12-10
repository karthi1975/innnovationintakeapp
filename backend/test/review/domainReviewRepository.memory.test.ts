import { MemoryItemTable } from '../fakes/memoryItemTable.ts';
import { runDomainReviewContract } from './domainReviewRepository.contract.ts';

runDomainReviewContract('MemoryItemTable', async () => ({ table: new MemoryItemTable(), dispose: async () => undefined }));
