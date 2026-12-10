/**
 * The layout registry (ADR-12): `view.layout.kind` -> the component that arranges a view's questions.
 * Adding a layout is one entry here. Layouts only arrange; they render fields through the
 * `renderQuestion` they are given, so a field type looks the same in every layout.
 */
import type { LayoutSpec } from '@intake/shared/definitions/types';
import type { ComponentType } from 'react';
import type { LayoutContext } from '../renderer/types.ts';
import { PagedLayout } from './PagedLayout.tsx';
import { SectionedLayout } from './SectionedLayout.tsx';

export const LAYOUT_REGISTRY: Readonly<Record<LayoutSpec['kind'], ComponentType<{ ctx: LayoutContext }>>> = {
  paged: PagedLayout,
  sectioned: SectionedLayout,
};
