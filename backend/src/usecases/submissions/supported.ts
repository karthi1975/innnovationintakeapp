// The workflow steps this API serves. Add an id here only together with the use-case code that records what the
// step needs (`transition.ts`). Domain sign-off and its withdrawal are not transitions: they have their own routes.
export const SUPPORTED_TRANSITIONS: readonly string[] = [
  'submit',
  'withdraw',
  'respondInfo',
  'requestInfo',
  // The BA workspace (T13).
  'startAssessment',
  'backToTriage',
  'disqualify',
  'sendToDomains',
  // Domain review and governance (T21).
  'backToAssessment',
  'toGovernance',
  'recordDecision',
  'reopen',
];

/** What a step records on the request for the submitter to read; undoing the step takes it away again. */
export const STEP_RECORDS: Readonly<Record<string, 'infoRequest' | 'disqualification'>> = {
  requestInfo: 'infoRequest',
  disqualify: 'disqualification',
};

/** Shown while a request has no title answer yet. */
export const UNTITLED = 'Untitled request';

/** The round 1 answer the request's title follows. */
export const TITLE_QUESTION_ID = 'basics.title';
