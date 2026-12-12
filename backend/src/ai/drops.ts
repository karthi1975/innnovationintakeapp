// What a staff task reports about the model output it did not keep: a closed reason and, where there is one, the question or
// criterion it was about (an id, never text). The same shape and totals as prefill's, so the log line and the history are one format.
import type { AiDropReason } from '@intake/shared/ports/index';
import type { PrefillDrop } from './tasks/prefill.ts';

export type { PrefillDrop };

export const dropOf = (reason: AiDropReason, questionId?: string): PrefillDrop => ({ reason, ...(questionId !== undefined ? { questionId } : {}) });
