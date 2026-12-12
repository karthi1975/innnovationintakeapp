// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { historyLabel } from './doorWords.ts';

describe('history labels', () => {
  it('say what happened to a file in plain words, in place of the raw action', () => {
    expect(historyLabel('attachment.added', 'attachment.added')).toBe('File added');
    expect(historyLabel('attachment.removed', 'attachment.removed')).toBe('File removed');
    expect(historyLabel('attachment.retagged', 'attachment.retagged')).toBe('File marked as a different kind of document');
  });

  it("keep the server's own words for an action with no label here", () => {
    expect(historyLabel('stage.moved', 'Moved to triage')).toBe('Moved to triage');
  });
});
