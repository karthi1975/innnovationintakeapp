export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// The smoke test writes to a running app (one request, two switches). With no address given it must never do that silently:
// it says what it will do and goes ahead only on `--yes` or a typed "yes". Pure logic, so a test injects the question.

export const SMOKE_HOW_TO_RUN = 'To run it, use `npm run local:smoke -- --yes`, or run it in a terminal and type yes when asked. To test a separate server, give its address: `npm run local:smoke -- http://127.0.0.1:3111`.';

/** What the smoke test will do, in plain words. */
export function smokePlan(address: string): string[] {
  return [
    `The smoke test will use the local app at ${address}.`,
    'It adds one request titled "Smoke test <time>" to that app\'s data.',
    'It briefly turns the AI switch to Unavailable and the virus-check switch to "Block the next upload", then puts both back off.',
    'It never resets data and makes no real AI call.',
  ];
}

export interface ConsentInput {
  address: string;
  /** `--yes` was given. */
  yes: boolean;
  /** Run from a terminal, so a person can be asked. */
  interactive: boolean;
  ask: (question: string) => Promise<string>;
}

export type SmokeDecision = { go: true } | { go: false; message: string };

export async function decideSmokeStart(input: ConsentInput): Promise<SmokeDecision> {
  if (input.yes) return { go: true };
  if (!input.interactive) return { go: false, message: `Nothing was changed. This is not a terminal and --yes was not given. ${SMOKE_HOW_TO_RUN}` };
  const typed = (await input.ask('Type yes to go ahead: ')).trim().toLowerCase();
  if (typed === 'yes' || typed === 'y') return { go: true };
  return { go: false, message: `Nothing was changed. ${SMOKE_HOW_TO_RUN}` };
}
