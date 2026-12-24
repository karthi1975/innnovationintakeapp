/** The evidence core (ARCH-evidence-desk T9). Pages import from here. */
export { EvidenceProvider, useEvidence, type EvidenceSource, type EvidenceView } from './EvidenceContext.tsx';
export { RequestTextProvider, useRequestText, type RequestTextView } from './RequestTextContext.tsx';
export { AppMarkedText, type AppMarkedTextProps } from './AppMarkedText.tsx';
export { AppEvidenceLink, NOT_SHOWN_TEXT, type AppEvidenceLinkProps } from './AppEvidenceLink.tsx';
export { locatePlace, contextAround, ANNOUNCE_MAX, type Place, type QuoteSource, type RequestAnswer } from './requestText.ts';
export { scrollPaneTo, scrollParent, isInClearView, prefersReducedMotion, MOVE_MS, CLEAR_MARGIN } from './paneScroll.ts';
export { AppRequestReader, type AppRequestReaderProps, type RequestGroup } from './AppRequestReader.tsx';
export { requestAnswers } from './requestAnswers.ts';
