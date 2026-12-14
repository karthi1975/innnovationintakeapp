import type { RequestTypeOption } from '../../components/layout/index.ts';

/**
 * FIXTURE for the Gallery only. Home reads GET /api/types (`useTypes`); nothing in the running app
 * imports this file.
 */
export const REQUEST_TYPE_FIXTURE: readonly RequestTypeOption[] = [
  {
    id: 'innovation',
    name: 'Innovation idea',
    description: 'Describe an idea. The intake team will route it to the right reviewers.',
    startable: true,
    detail: 'You can stop and come back; your answers are saved.',
  },
  { id: 'legal', name: 'Legal', description: '', startable: false },
  { id: 'ai', name: 'AI', description: '', startable: false },
  { id: 'edw', name: 'EDW', description: '', startable: false },
];
