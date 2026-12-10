// The full Innovation definition (version 1). Plain JSON data; no functions or classes survive in it.
import type { Definition } from '../types.ts';
import { BANK_QUESTIONS } from './bank.ts';
import { BASICS_QUESTIONS, FACT_QUESTIONS, GOVERNANCE_QUESTIONS, INFO_QUESTIONS, SECTIONS } from './added.ts';
import { INNOVATION_TYPE_ID } from './catalog.ts';
import { AI_TASKS, RUBRICS } from './rubric.ts';
import { DOMAINS, ROUTING } from './routing.ts';
import { VIEWS } from './views.ts';
import { WORKFLOW } from './workflow.ts';

export const INNOVATION_DEFINITION: Definition = {
  typeId: INNOVATION_TYPE_ID,
  version: 1,
  sections: SECTIONS,
  // Global order: round 1 additions first, then the source questions in source order, then the facts,
  // the information response and the governance decision. A condition may only look at earlier questions.
  questions: [...BASICS_QUESTIONS, ...BANK_QUESTIONS, ...FACT_QUESTIONS, ...INFO_QUESTIONS, ...GOVERNANCE_QUESTIONS],
  views: VIEWS,
  domains: DOMAINS,
  routing: ROUTING,
  workflow: WORKFLOW,
  rubrics: RUBRICS,
  aiTasks: AI_TASKS,
};
