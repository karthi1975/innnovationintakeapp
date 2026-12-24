import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { submissionService } from '../../services/submissionService.ts';
import { SUBMISSION_QUERY_KEY, useSubmission } from './useSubmissions.ts';

afterEach(() => vi.restoreAllMocks());

it('a failed read made since the page opened does not fall back to the copy cached before it opened', async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(SUBMISSION_QUERY_KEY('a1'), { audience: 'submitter', version: 1, view: { answers: {} } });
  vi.spyOn(submissionService, 'get').mockRejectedValue(new Error('down'));
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const { result } = renderHook(() => useSubmission('a1'), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
});
