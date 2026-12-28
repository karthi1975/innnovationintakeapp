import type { Stage } from '../definitions/types.ts';

/**
 * What the IT domains can do on a request in this stage, from the workflow itself: `open` they can work and sign off, `ended` nobody works on it
 * any more, `paused` anything else (at the intake coordinator, or waiting for the requester). A stage that is not known counts as `open`.
 */
export type DomainWork = 'open' | 'paused' | 'ended';

export const domainWorkOf = (stage: Pick<Stage, 'kind' | 'signOffOpen'> | undefined): DomainWork =>
  stage === undefined || stage.signOffOpen === true ? 'open' : stage.kind === 'terminal' ? 'ended' : 'paused';
