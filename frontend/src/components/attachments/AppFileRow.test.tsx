import type { AttachmentDto } from '@intake/shared/api/attachments';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { has } from '../../test/cssOf.ts';
import { AppFileRow } from './AppFileRow.tsx';

const LONG = 'No virus found by the sample check (local only, not a real scanner)';

describe('the status of a file stays inside a narrow card', () => {
  it('lets a long status wrap instead of spilling out of the card', () => {
    const file = { id: 'f1', displayName: 'plan.pdf', status: 'clean', statusLabel: LONG, size: 1200, uploadedBy: { name: 'Bea' }, uploadedAt: '2026-12-05T09:00:00.000Z', mine: false, downloadable: true, documentKindId: null } as unknown as AttachmentDto;
    render(<ul><AppFileRow file={file} onDownload={vi.fn()} onRemove={vi.fn()} /></ul>);
    const badge = screen.getByText(LONG).closest('.fui-Badge') ?? screen.getByText(LONG);
    expect(has(badge, 'white-space', 'normal')).toBe(true);
    expect(has(badge, 'max-width', '100%')).toBe(true);
  });
});
