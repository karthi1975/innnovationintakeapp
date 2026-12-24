/**
 * Links and quiet buttons are dark teal, never red; "Disqualify…" and a file's "Remove…" are outlined dark red; nothing is dashed
 * (ARCH-evidence-desk ADR-E1, ADR-E2). Red is only for the brand rule, the logo, the current place and the one main button.
 */
import type { AttachmentDto } from '@intake/shared/api/attachments';
import type { TransitionAction } from '@intake/shared/api/submissions';
import { render, screen } from '@testing-library/react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { AppFileRow } from '../attachments/AppFileRow.tsx';
import { AppWorkspaceSteps } from '../reviewer/AppWorkspaceSteps.tsx';
import { rulesFor } from '../../test/cssOf.ts';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import { action, danger } from '../../theme/semantic.ts';
import { AppButton } from './AppButton.tsx';
import { AppInlineButton } from './AppInlineButton.tsx';
import { AppLink } from './AppLink.tsx';
import { border } from './styles.ts';

const hex = (h: string): string => `rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ')})`;
/** A colour that is Utah Red or one of its shades, or one of Fluent's variables that this theme fills with red. */
const REDDISH = /#be0000|#a00000|rgb\(190, 0, 0\)|rgb\(160, 0, 0\)|colorNeutralForeground2Brand|colorBrandForeground|colorCompoundBrandForeground|colorBrandBackground/i;
const colourRules = (el: Element) => rulesFor(el).filter((r) => /(^|;\s*)(color|fill):/.test(r.css));
const textColours = (el: Element, state: RegExp) =>
  rulesFor(el)
    .filter((r) => state.test(r.selector))
    .map((r) => r.css)
    .join(';');

describe('quiet buttons, links and inline buttons are teal, in every state, icon included', () => {
  const Icon = () => <svg aria-hidden="true" data-testid="icon" width="12" height="12" />;
  const cases: Array<[string, () => Element]> = [
    ['ghost AppButton', () => (renderWithProviders(<AppButton variant="ghost" icon={<Icon />}>Change kind…</AppButton>), screen.getByRole('button'))],
    ['AppLink', () => (renderWithProviders(<AppLink to="/x">Work queue</AppLink>), screen.getByRole('link'))],
    ['AppInlineButton', () => (renderWithProviders(<AppInlineButton>Title</AppInlineButton>), screen.getByRole('button'))],
  ];
  it.each(cases)('%s: teal at rest and on hover; no red rule in any state', (_name, make) => {
    const el = make();
    const rest = textColours(el, /^\.[\w-]+$/);
    expect(rest.toLowerCase()).toContain(hex(action.quiet));
    for (const r of colourRules(el)) expect(r.css, `${r.selector}`).not.toMatch(REDDISH);
    const hover = textColours(el, /:hover/);
    if (hover !== '') expect(hover.toLowerCase()).toContain(hex(action.quietHover));
  });

  it('the ghost button\'s icon is not turned red by Fluent on hover or press', () => {
    renderWithProviders(<AppButton variant="ghost" icon={<Icon />}>Change kind…</AppButton>);
    const button = screen.getByRole('button');
    const iconRules = rulesFor(button).filter((r) => /fui-Button__icon/.test(r.selector));
    for (const r of iconRules) expect(r.css, r.selector).not.toMatch(REDDISH);
  });

  it('a link is still marked by its underline, not by colour alone', () => {
    renderWithProviders(<AppLink to="/x">Work queue</AppLink>);
    expect(rulesFor(screen.getByRole('link')).some((r) => /text-decoration-line:\s*underline/.test(r.css))).toBe(true);
  });
});

describe('the outlined danger action', () => {
  it('dangerQuiet is dark red text on white with a solid dark red edge, and never fills red', () => {
    renderWithProviders(<AppButton variant="dangerQuiet">Disqualify…</AppButton>);
    const button = screen.getByRole('button', { name: 'Disqualify…' });
    expect(button).toHaveAttribute('data-variant', 'dangerQuiet');
    const css = rulesFor(button).filter((r) => /^\.[\w-]+$/.test(r.selector)).map((r) => r.css).join(';').toLowerCase();
    expect(css).toContain(`color: ${hex(danger)}`);
    expect(css).toMatch(/border-top-style:\s*solid/);
    expect(css).toContain(hex(danger));
    expect(css).toMatch(/background-color:\s*rgb\(255, 255, 255\)/);
  });

  it('"Disqualify…" in the steps is the outlined danger button, not a quiet one', () => {
    const a: TransitionAction = { transitionId: 'disqualify', label: 'Disqualify', allowed: true, reasons: [], reason: 'required' };
    render(<MemoryRouter><AppWorkspaceSteps requestName="INN-1" actions={[a]} onRun={vi.fn()} describeError={String} onDirectError={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: /^Disqualify/ })).toHaveAttribute('data-variant', 'dangerQuiet');
  });

  it('a file\'s "Remove…" is the outlined danger button', () => {
    const file = { id: 'f1', displayName: 'plan.pdf', status: 'clean', statusLabel: 'Clean', size: 1, uploadedBy: { name: 'Bea' }, uploadedAt: '2026-12-05T09:00:00.000Z', mine: true, downloadable: true, canRemove: true, documentKindId: null } as unknown as AttachmentDto;
    render(<ul><AppFileRow file={file} onDownload={vi.fn()} onRemove={vi.fn()} /></ul>);
    expect(screen.getByRole('button', { name: 'Remove plan.pdf' })).toHaveAttribute('data-variant', 'dangerQuiet');
  });

  it('passes axe', async () => {
    const { container } = renderWithProviders(<AppButton variant="dangerQuiet">Disqualify…</AppButton>);
    expect(await axe(container, { rules: { 'color-contrast': { enabled: false } } })).toHaveNoViolations();
  });
});

describe('nothing is dashed', () => {
  it('the border helper takes solid or dotted only: a dashed edge does not compile', () => {
    // @ts-expect-error 'dashed' is not an allowed edge style
    border('#000', '1px', 'dashed');
    expect(border('#000', '1px', 'dotted')).toMatchObject({ borderTopStyle: 'dotted' });
  });

  it('the word "dashed" appears in no source file outside tests', () => {
    const root = resolve(__dirname, '../..');
    const found: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) && /dashed/i.test(readFileSync(p, 'utf8'))) found.push(p.replace(root, 'src'));
      }
    };
    walk(root);
    expect(found).toEqual([]);
  });
});
