/**
 * Test support: a submitter-side fake (me, types, own requests) plus the domain review fake's queue routes, so a page that
 * reads both (Landing, Home for a reviewer) can be rendered. `/queues/...` goes to the review fake; everything else to the
 * submission fake. Additive: neither fake is changed. Call `uninstall` to restore the client.
 */
import type { MeResponse } from '@intake/shared/api/me';
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { api } from '../services/api.ts';
import { FakeReviewApi } from './fakeReviewApi.ts';
import { FakeSubmissionApi } from './fakeSubmissionApi.ts';

export interface DomainQueuesHarness {
  submissions: FakeSubmissionApi;
  reviews: FakeReviewApi;
  uninstall: () => void;
}

export function installWithDomainQueues(me: Pick<MeResponse, 'roles' | 'domains'>): DomainQueuesHarness {
  const submissions = new FakeSubmissionApi();
  submissions.install();
  const subAdapter = api.defaults.adapter;
  const reviews = new FakeReviewApi();
  reviews.install();
  const revAdapter = api.defaults.adapter;
  submissions.me = { ...submissions.me, roles: me.roles, domains: me.domains };
  reviews.me = { ...reviews.me, roles: me.roles, domains: me.domains };
  type Handler = (c: InternalAxiosRequestConfig) => Promise<AxiosResponse>;
  const both: Handler = (config) => ((config.url ?? '').includes('/queues/') ? (revAdapter as Handler) : (subAdapter as Handler))(config);
  api.defaults.adapter = both;
  return {
    submissions,
    reviews,
    uninstall: () => {
      reviews.uninstall();
      submissions.uninstall();
    },
  };
}
