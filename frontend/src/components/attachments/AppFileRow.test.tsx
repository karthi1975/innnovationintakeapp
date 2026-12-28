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

describe('a removed file', () => {
  const removed = (at: string, by?: string) =>
    ({ id: 'f1', displayName: 'plan.pdf', status: 'removed', statusLabel: 'This file was removed', size: 1, uploadedBy: { name: 'Bea' }, uploadedAt: at, mine: false, downloadable: false, documentKindId: null, removal: { at, ...(by ? { by } : {}) } }) as unknown as AttachmentDto;
  const show = (f: AttachmentDto) => render(<ul><AppFileRow file={f} onDownload={vi.fn()} onRemove={vi.fn()} /></ul>);
  it('says "today" without "on", and an earlier day with it', () => {
    const { unmount } = show(removed(new Date().toISOString(), 'Intake coordinator'));
    expect(screen.getByText(/^Removed by Intake coordinator today /)).toBeInTheDocument();
    unmount();
    const { unmount: second } = show(removed(new Date().toISOString()));
    expect(screen.getByText(/^Removed today /)).toBeInTheDocument();
    second();
    show(removed('2020-01-05T19:00:00.000Z'));
    expect(screen.getByText(/^Removed on /)).toBeInTheDocument();
  });
});

describe('who can remove a file the person may no longer remove', () => {
  const mine = { id: 'f1', displayName: 'plan.pdf', status: 'clean', statusLabel: 'Ready', size: 1, uploadedBy: { name: 'Sam' }, uploadedAt: '2026-01-05T09:00:00.000Z', mine: true, downloadable: true, canRemove: false, documentKindId: null } as unknown as AttachmentDto;
  it('is named by the request type: the intake coordinator on an IT request, an analyst on the older types', () => {
    const { unmount } = render(<ul><AppFileRow file={mine} onDownload={vi.fn()} onRemove={vi.fn()} intakeRole="Intake coordinator" /></ul>);
    expect(screen.getByText('Only the intake coordinator can remove this now.')).toBeInTheDocument();
    unmount();
    render(<ul><AppFileRow file={mine} onDownload={vi.fn()} onRemove={vi.fn()} intakeRole="Business analyst" /></ul>);
    expect(screen.getByText('Only an analyst can remove this now.')).toBeInTheDocument();
  });
});
