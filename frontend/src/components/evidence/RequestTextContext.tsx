/**
 * RequestTextContext: gives the claims on a page the one question "where are these words in the answers on this page?"
 * (ARCH-evidence-desk ADR-E3). No state: it only closes over the answers it is given.
 *
 *   <RequestTextProvider answers={answers}>...</RequestTextProvider>   // answers: every question the page shows, in order
 *   const text = useRequestText();                                      // null outside a provider
 *   text?.locate({ quote, questionId, label })                          // a Place: here | gone | notShown
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { locatePlace, type Place, type QuoteSource, type RequestAnswer } from './requestText.ts';

export interface RequestTextView {
  /** The answers, in reading order. */
  answers: readonly RequestAnswer[];
  locate(source: QuoteSource): Place;
}

const Ctx = createContext<RequestTextView | null>(null);

export function RequestTextProvider({ answers, children }: { answers: readonly RequestAnswer[]; children: ReactNode }) {
  const value = useMemo<RequestTextView>(() => ({ answers, locate: (source) => locatePlace(answers, source) }), [answers]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRequestText(): RequestTextView | null {
  return useContext(Ctx);
}
