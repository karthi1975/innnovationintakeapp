// The scan seam in the attachment use-cases (ARCH-local-mock 2.2): with `scanning: 'external'`, complete waits for a scanner.
import { describe, expect, it } from 'vitest';
import { LOCAL_ATTACHMENT_CONFIG, SAMPLE_CHECK_ATTACHMENT_CONFIG, STATUS_LABEL } from '@intake/shared/api/attachments';
import { applyScanResult } from '../../src/usecases/attachments/index.ts';
import { RecordingScanner } from '../fakes/recordingScanner.ts';
import { makeAttachmentWorld, uploadFile } from './world.ts';

const external = { ...LOCAL_ATTACHMENT_CONFIG, scanning: 'external' as const };

describe('scan seam', () => {
  it("with 'external', complete sets scanning and asks the scanner exactly once", async () => {
    const w = await makeAttachmentWorld({ config: external });
    const scanner = new RecordingScanner();
    w.rt.deps.scanner = scanner;
    const { completed, aid } = await uploadFile(w, 'sam', w.draft, 'plan.pdf', 50);
    expect(completed!.body.attachment).toMatchObject({ status: 'scanning', statusLabel: STATUS_LABEL.scanning, downloadable: false });
    const rec = (await w.rt.deps.attachments.get(w.draft, aid!))!;
    expect(scanner.requests).toEqual([{ submissionId: w.draft, attachmentId: aid, blobKey: rec.blobKey }]);
    // A second complete on a file that already left "uploading" does not ask again.
    await w.call('attachments.complete', 'sam', { params: { id: w.draft, aid: aid! } });
    expect(scanner.requests).toHaveLength(1);
  });

  it("with 'external' and no scanner the file stays scanning", async () => {
    const w = await makeAttachmentWorld({ config: external });
    const { completed } = await uploadFile(w, 'sam', w.draft, 'plan.pdf', 50);
    expect(completed!.body.attachment.status).toBe('scanning');
  });

  it('a scanner that fails does not fail the upload; the file stays scanning', async () => {
    const w = await makeAttachmentWorld({ config: external });
    const scanner = new RecordingScanner();
    scanner.failWith = new Error('down');
    w.rt.deps.scanner = scanner;
    const { completed } = await uploadFile(w, 'sam', w.draft, 'plan.pdf', 50);
    expect(completed!.status).toBe(200);
    expect(completed!.body.attachment.status).toBe('scanning');
  });

  it("with 'none' the scanner is never asked and the file is not scanned", async () => {
    const w = await makeAttachmentWorld();
    const scanner = new RecordingScanner();
    w.rt.deps.scanner = scanner;
    const { completed } = await uploadFile(w, 'sam', w.draft, 'plan.pdf', 50);
    expect(completed!.body.attachment.status).toBe('notScanned');
    expect(scanner.requests).toEqual([]);
  });

  it('download while scanning is 409 with a plain reason', async () => {
    const w = await makeAttachmentWorld({ config: external });
    const { aid } = await uploadFile(w, 'sam', w.draft, 'plan.pdf', 50);
    const r = await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: aid! } });
    expect(r.status).toBe(409);
    expect(r.body.error.message).toBe('This file is still being checked for viruses. Try again in a moment.');
  });

  it('download works once the result is clean, and an infected file is gone and refused', async () => {
    const w = await makeAttachmentWorld({ config: external });
    const a = await uploadFile(w, 'sam', w.draft, 'a.pdf', 50);
    const b = await uploadFile(w, 'sam', w.draft, 'b.pdf', 50);
    await applyScanResult(w.rt.deps, w.draft, a.aid!, 'clean');
    await applyScanResult(w.rt.deps, w.draft, b.aid!, 'infected');
    expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: a.aid! } })).status).toBe(200);
    expect((await w.call('attachments.download', 'sam', { params: { id: w.draft, aid: b.aid! } })).status).toBe(409);
    expect(await w.rt.blobs.head((await w.rt.deps.attachments.get(w.draft, b.aid!))!.blobKey)).toBeNull();
  });

  it('the sample-check configuration labels every checked state in words and says it is a local sample', async () => {
    expect(SAMPLE_CHECK_ATTACHMENT_CONFIG.scanning).toBe('external');
    const w = await makeAttachmentWorld({ config: SAMPLE_CHECK_ATTACHMENT_CONFIG });
    const a = await uploadFile(w, 'sam', w.draft, 'a.pdf', 50);
    const b = await uploadFile(w, 'sam', w.draft, 'b.pdf', 50);
    expect(a.completed!.body.attachment.statusLabel).toBe('Checking for viruses (sample check, local only)');
    await applyScanResult(w.rt.deps, w.draft, a.aid!, 'clean');
    await applyScanResult(w.rt.deps, w.draft, b.aid!, 'infected');
    const list = await w.call('attachments.list', 'sam', { params: { id: w.draft } });
    const labels = Object.fromEntries(list.body.items.map((i: { displayName: string; statusLabel: string }) => [i.displayName, i.statusLabel]));
    expect(labels).toEqual({
      'a.pdf': 'No virus found by the sample check (local only, not a real scanner)',
      'b.pdf': 'Blocked by the sample virus check. The file was deleted.',
    });
  });
});
