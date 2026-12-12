/** Audit first (D-40, D-47): the server is told, and agrees, before anything is built, rendered or saved. */
import { describe, expect, it } from 'vitest';
import { AUDIT_FAILED_WORDS, runPdfExport } from './runExport.ts';

function harness(over: { audit?: () => Promise<unknown> } = {}) {
  const log: string[] = [];
  const saved: { name: string; blob: Blob }[] = [];
  const blob = new Blob(['%PDF-'], { type: 'application/pdf' });
  const input = {
    fileName: 'INN-2026-0007-request.pdf',
    audit: over.audit ?? (async () => void log.push('audit')),
    build: async () => {
      log.push('build');
      return { content: [] };
    },
    render: async () => {
      log.push('render');
      return blob;
    },
    save: (b: Blob, name: string) => {
      log.push('save');
      saved.push({ name, blob: b });
    },
  };
  return { log, saved, input, blob };
}

describe('runPdfExport', () => {
  it('records the export first, and only then builds, renders and saves the file', async () => {
    const h = harness();
    const result = await runPdfExport(h.input);
    expect(h.log).toEqual(['audit', 'build', 'render', 'save']);
    expect(result).toEqual({ ok: true, fileName: 'INN-2026-0007-request.pdf' });
    expect(h.saved).toEqual([{ name: 'INN-2026-0007-request.pdf', blob: h.blob }]);
  });

  it('when the audit call fails, nothing is built, rendered or saved, and the person is told in words', async () => {
    const h = harness({
      audit: async () => {
        h.log.push('audit');
        throw new Error('503');
      },
    });
    const result = await runPdfExport(h.input);
    expect(h.log).toEqual(['audit']);
    expect(h.saved).toEqual([]);
    expect(result).toEqual({ ok: false, message: AUDIT_FAILED_WORDS });
    expect(AUDIT_FAILED_WORDS).toMatch(/not downloaded/i);
    expect(AUDIT_FAILED_WORDS).toMatch(/try again/i);
  });

  it('the audit must have finished (not just started) before the file is built', async () => {
    const h = harness();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = { ...h.input, audit: async () => { await gate; h.log.push('audit'); } };
    const pending = runPdfExport(slow);
    await Promise.resolve();
    expect(h.log).toEqual([]);
    release();
    await pending;
    expect(h.log[0]).toBe('audit');
  });

  it('a failure after the audit is told in words and nothing is saved', async () => {
    const h = harness();
    const result = await runPdfExport({ ...h.input, render: async () => { throw new Error('boom'); } });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.message).toMatch(/could not be made/i);
    expect(h.saved).toEqual([]);
  });
});
