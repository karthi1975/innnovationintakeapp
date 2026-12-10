import { readFileSync } from 'node:fs';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '../../test/renderWithProviders.tsx';
import type { PlatformContract } from '../types.ts';
import * as azure from './index.ts';

describe('azure platform stub', () => {
  it('satisfies the platform contract and renders no banner', async () => {
    const contract: PlatformContract = azure;
    expect(contract.platformKind).toBe('azure');
    expect(azure.PlatformBanner()).toBeNull();
    expect(await azure.getRequestHeaders()).toEqual({});
    expect(azure.platformDocumentTitle('Home')).toBe('Home');
  });

  it('says plainly that sign-in is not set up', () => {
    renderWithProviders(<azure.PlatformAuthGate />);
    expect(screen.getByText('Sign-in is not set up in this build yet.')).toBeInTheDocument();
  });

  it('contains no sentinel and imports nothing from platform/mock', () => {
    for (const f of ['index.ts', 'AzureAuthGate.tsx']) {
      const text = readFileSync(new URL(f, import.meta.url), 'utf8');
      expect(text).not.toContain('__LOCAL_ONLY_DO_NOT_DEPLOY__');
      expect(text).not.toMatch(/platform\/mock|\.\.\/mock/);
    }
  });
});
