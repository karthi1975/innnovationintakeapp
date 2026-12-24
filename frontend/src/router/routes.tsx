import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { PlatformTestControls } from '@platform';
import { RootLayout } from '../components/layout/RootLayout.tsx';
import { Gallery } from '../pages/Gallery/index.ts';
import { AdminOnly, StaffOnly } from '../components/reviewer/index.ts';
import { DefinitionEditor, RequestTypes, Sponsors, VersionHistory, VersionView } from '../pages/Admin/index.ts';
import { ReviewerOnly } from '../components/signoff/index.ts';
import { DomainQueue } from '../pages/DomainQueue/index.ts';
import { DomainReview } from '../pages/DomainReview/index.ts';
import { Governance } from '../pages/Governance/index.ts';
import { Home } from '../pages/Home/index.ts';
import { Landing } from '../pages/Landing.tsx';
import { Workspace } from '../pages/Workspace/index.ts';
import { DescribeIdea, IdeaStart, IntakeForm, Sent } from '../pages/Intake/index.ts';
import { RespondToInfo, SubmissionDetail } from '../pages/Submission/index.ts';
import { NotFound } from './NotFound.tsx';
import { RouteError } from './RouteError.tsx';

/** The platform decides whether the local test-controls page exists: a deployed build passes null and the path is Not found. */
export const buildRoutes = (TestControls: ComponentType | null): RouteObject[] => [
  {
    element: <RootLayout />,
    // A page that fails while drawing shows words and a way back inside the frame, so the navigation stays (W17).
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Landing /> },
          { path: 'home', element: <Home /> },
          { path: 'new/:typeId', element: <IdeaStart /> },
          { path: 'submissions/:id', element: <SubmissionDetail /> },
          { path: 'submissions/:id/describe', element: <DescribeIdea /> },
          { path: 'submissions/:id/edit', element: <IntakeForm /> },
          { path: 'submissions/:id/review', element: <IntakeForm atCheck /> },
          { path: 'submissions/:id/respond', element: <RespondToInfo /> },
          { path: 'submissions/:id/sent', element: <Sent /> },
          { path: 'submissions/:id/workspace', element: <StaffOnly><Workspace /></StaffOnly> },
          { path: 'domains', element: <ReviewerOnly><DomainQueue /></ReviewerOnly> },
          { path: 'submissions/:id/domains/:domain', element: <ReviewerOnly><DomainReview /></ReviewerOnly> },
          { path: 'submissions/:id/governance', element: <StaffOnly><Governance /></StaffOnly> },
          { path: 'admin', element: <AdminOnly><RequestTypes /></AdminOnly> },
          { path: 'admin/sponsors', element: <AdminOnly><Sponsors /></AdminOnly> },
          { path: 'admin/types/:typeId', element: <AdminOnly><DefinitionEditor /></AdminOnly> },
          { path: 'admin/types/:typeId/versions', element: <AdminOnly><VersionHistory /></AdminOnly> },
          { path: 'admin/types/:typeId/versions/:version', element: <AdminOnly><VersionView /></AdminOnly> },
          { path: 'gallery', element: <Gallery /> },
          ...(TestControls ? [{ path: 'local/controls', element: <TestControls /> }] : []),
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];

export const routes: RouteObject[] = buildRoutes(PlatformTestControls);
