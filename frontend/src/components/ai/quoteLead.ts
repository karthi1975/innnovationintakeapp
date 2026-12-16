/**
 * The words that introduce a quote on the AI screens, the same pattern everywhere: "The requester wrote, for “What is the name of
 * your request?”: " before the person's own words. Without a label (free text, a past request's title) it is the plain "The requester wrote: ".
 * The label is the question's, set by the server; the quote after it is only what the person wrote.
 */
export const quoteLead = (lead: string, label?: string): string => (label !== undefined && label.trim() !== '' ? `${lead}, for “${label}”: ` : `${lead}: `);
