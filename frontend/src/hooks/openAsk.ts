import type { SubmitterView } from '@intake/shared/policy/project';

/** Which question waits for the person now (its `at` tells one from the next); undefined when none does. A question answered or taken back is not open. */
export const openAsk = (view: SubmitterView): string | undefined => (view.stage.id === 'moreInfo' ? view.infoRequest?.at : undefined);
