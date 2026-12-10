/**
 * FormPreview: AppFormRenderer wired to answers held in React state, for the Gallery and tests.
 * The answers live in memory only and are lost on reload (D-38). The real forms get their answers
 * from the saved submission (T12); this component is never used for them.
 */
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { carriedValues } from '@intake/shared/engine/answers/index';
import type { AnswerMap, AnswerMetaMap } from '@intake/shared/engine/answers/types';
import { useState } from 'react';
import { AppFormRenderer, type AppFormRendererProps } from './AppFormRenderer.tsx';
import type { QuestionMeta } from './types.ts';

export interface FormPreviewProps
  extends Pick<AppFormRendererProps, 'definition' | 'viewId' | 'phiWarning' | 'onSubmit' | 'submitLabel' | 'onSaveForLater' | 'fieldErrors' | 'suggestionSlot' | 'initialPage'> {
  initialAnswers?: AnswerMap;
  /** Meta the caller adds to what carry-forward computes (suggestions, read-only). */
  extraMeta?: Readonly<Record<QuestionId, QuestionMeta>>;
}

export function FormPreview({ initialAnswers = {}, extraMeta = {}, ...rest }: FormPreviewProps) {
  const [answers, setAnswers] = useState<Record<QuestionId, AnswerValue | undefined>>({ ...initialAnswers });
  const [answerMeta, setAnswerMeta] = useState<Record<QuestionId, { source: string; carriedFrom?: AnswerValue | undefined }>>({});

  const meta: Record<QuestionId, QuestionMeta | undefined> = { ...extraMeta };
  for (const c of carriedValues(rest.definition, answers, answerMeta as AnswerMetaMap)) {
    meta[c.targetId] = { ...meta[c.targetId], carried: { status: c.status, note: c.note, suggested: c.suggested }, ...(c.status === 'confirmed' ? { origin: 'carried' as const } : {}) };
  }

  return (
    <AppFormRenderer
      {...rest}
      answers={answers}
      meta={meta}
      onChange={(id, value) => {
        setAnswers((prev) => ({ ...prev, [id]: value }));
        setAnswerMeta((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }}
      onConfirmCarried={(id, value) => {
        const from = rest.definition.questions.find((q) => q.id === id)?.carryForward?.from;
        setAnswers((prev) => ({ ...prev, [id]: value }));
        setAnswerMeta((prev) => ({ ...prev, [id]: { source: 'carriedConfirmed', carriedFrom: from ? answers[from] : undefined } }));
      }}
    />
  );
}
