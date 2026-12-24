/**
 * EvidenceContext: which AI claim is being shown in the request now (ARCH-evidence-desk ADR-E4). It does one job.
 *
 * It holds one value in memory and nothing else: no finding of words, no scrolling, no labels, and nothing written to the
 * URL, the console or any storage (a quote is the requester's own text). The place is worked out again on every render by
 * whoever reads `active`, so a mark can never sit on text that has changed.
 *
 *   const evidence = useEvidence();          // null outside an <EvidenceProvider>
 *   evidence?.show({ claimId, quote, questionId, label });
 *   evidence?.active?.claimId === claimId;   // am I the claim being shown?
 *
 * Escape clears. Showing another claim replaces the first. A claim that is dismissed or redrafted calls `clear()`.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface EvidenceSource {
  /** Identifies the claim (a suggestion id), so its own button can say "Shown". */
  claimId: string;
  quote: string;
  questionId?: string | undefined;
  label?: string | undefined;
  /** Mark the whole answer the id names, whatever its length. */
  whole?: boolean | undefined;
}

export interface EvidenceView {
  active: EvidenceSource | null;
  show(source: EvidenceSource): void;
  clear(): void;
}

const Ctx = createContext<EvidenceView | null>(null);

export function EvidenceProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<EvidenceSource | null>(null);
  const show = useCallback((source: EvidenceSource) => setActive({ ...source }), []);
  const clear = useCallback(() => setActive(null), []);

  useEffect(() => {
    if (active === null) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      // A dialog or menu that already used Escape keeps it.
      if (e.key === 'Escape' && !e.defaultPrevented) setActive(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);

  const value = useMemo<EvidenceView>(() => ({ active, show, clear }), [active, show, clear]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The evidence view, or null outside a provider (the workspace and the request form then work as they do today). */
export function useEvidence(): EvidenceView | null {
  return useContext(Ctx);
}
