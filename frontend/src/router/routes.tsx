import type { RouteObject } from 'react-router';
import { RootLayout } from '../components/layout/RootLayout.tsx';
import { Gallery } from '../pages/Gallery/index.ts';
import { AdminOnly, StaffOnly } from '../components/reviewer/index.ts';
import { DefinitionEditor, RequestTypes, VersionHistory, VersionView } from '../pages/Admin/index.ts';
import { Home } from '../pages/Home/index.ts';
import { Landing } from '../pages/Landing.tsx';
import { Workspace } from '../pages/Workspace/index.ts';
import { DescribeIdea, IdeaStart, IntakeForm, Sent } from '../pages/Intake/index.ts';
import { RespondToInfo, SubmissionDetail } from '../pages/Submission/index.ts';
import { NotFound } from './NotFound.tsx';

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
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
      { path: 'admin', element: <AdminOnly><RequestTypes /></AdminOnly> },
      { path: 'admin/types/:typeId', element: <AdminOnly><DefinitionEditor /></AdminOnly> },
      { path: 'admin/types/:typeId/versions', element: <AdminOnly><VersionHistory /></AdminOnly> },
      { path: 'admin/types/:typeId/versions/:version', element: <AdminOnly><VersionView /></AdminOnly> },
      { path: 'gallery', element: <Gallery /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];
