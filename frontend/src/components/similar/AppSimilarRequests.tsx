/**
 * AppSimilarRequests: the "Similar requests" panel for staff (ARCH-ai-assistance 2.3, screens S-A2 and S-A3).
 *   - coordinator (no `domain`): a panel below "What the submitter said";
 *   - a domain reviewer (`domain`): a disclosure, collapsed, "Past requests <Domain> reviewed (n)".
 * The screen remembers past requests so a person need not (distributed cognition, L2.8). Every item says why it
 * matched. "Not similar" hides an item and says so with an Undo; "Show hidden" lists what was hidden. Nothing merges
 * or copies. It reads only when `enabled` and shows nothing at all on a 403. A failure says so with Retry, and the
 * page carries on. No score and no count of candidates left out is ever shown.
 * Colour is never the only signal: every state is words.
 */
import { Spinner, makeStyles } from "@fluentui/react-components";
import type {
  SimilarReason,
  SimilarRequestSummary,
  SimilarResponse,
} from "@intake/shared/api/retrieval";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNotSimilar, useSimilar } from "../../hooks/queries/useSimilar.ts";
import { toApiFailure } from "../../services/submissionService.ts";
import { brand } from "../../theme/colors.ts";
import { density } from "../../theme/density.ts";
import {
  AppButton,
  AppDisclosure,
  AppLink,
  AppMessageBar,
} from "../common/index.ts";
import { AppPanel } from "../reviewer/AppPanel.tsx";
import { AppSimilarItem, nameOf, titleLine } from "./AppSimilarItem.tsx";

export interface AppSimilarRequestsProps {
  submissionId: string;
  /** Present on a domain page: the domain whose list this is. */
  domain?: { id: string; label: string };
  /** False for anyone who may not see it: no call is made. */
  enabled?: boolean;
  /** Opt in, for a box that already names how the list was ranked: an entry matched on words does not say it again. */
  compact?: boolean;
}

/** The plain words for a system that cannot show similar requests yet. */
export const NOT_AVAILABLE_TEXT: Readonly<
  Record<SimilarReason | "other", string>
> = {
  notSetUp: "Similar requests are not set up for this kind of request.",
  notTunedYet:
    "Similar requests are not ready yet. The match settings have not been set.",
  notIndexedYet:
    "This request has not been added to the search yet. Check again in a few minutes.",
  timeout: "Similar requests are not available right now.",
  failed: "Similar requests are not available right now.",
  other: "Similar requests are not available yet.",
};

export const RANKED_BY_TEXT = {
  words: "Matched on the same words",
  wordsAndMeaning: "Matched on the same words and similar meaning (AI)",
} as const;

const useStyles = makeStyles({
  list: {
    display: "flex",
    flexDirection: "column",
    rowGap: density.gap.section,
    margin: 0,
    padding: 0,
    listStyleType: "none",
  },
  muted: { margin: 0, color: brand.slateGray },
  text: { margin: 0 },
  note: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  hiddenRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "baseline",
    justifyContent: "space-between",
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  stack: {
    display: "flex",
    flexDirection: "column",
    rowGap: density.gap.inline,
  },
});

export function AppSimilarRequests({
  submissionId,
  domain,
  enabled = true,
  compact = false,
}: AppSimilarRequestsProps) {
  const styles = useStyles();
  const query = useSimilar(submissionId, domain?.id, enabled);
  const { hide, undo } = useNotSimilar(submissionId, domain?.id);
  const [justHidden, setJustHidden] = useState<SimilarRequestSummary | null>(
    null,
  );
  const noticeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (justHidden) noticeRef.current?.focus();
  }, [justHidden]);

  if (!enabled) return null;
  // Not allowed to see it: nothing, not an error.
  if (query.isError && toApiFailure(query.error).status === 403) return null;

  const openTo = (id: string): string =>
    domain
      ? `/submissions/${encodeURIComponent(id)}/domains/${encodeURIComponent(domain.id)}`
      : `/submissions/${encodeURIComponent(id)}/workspace`;
  const data: SimilarResponse | undefined = query.data;
  const failed = query.isError || data?.state === "unavailable";
  const retry = (
    <div className={styles.note}>
      <span>{"Similar requests could not be loaded."}</span>
      <AppButton
        variant="secondary"
        disabledFocusable={query.isFetching}
        onClick={query.isFetching ? undefined : () => void query.refetch()}
      >
        Retry
      </AppButton>
    </div>
  );

  let note: string | undefined;
  let count: number | undefined;
  let body: ReactNode;
  if (query.isPending) {
    body = (
      <Spinner
        size="tiny"
        label="Looking for similar requests…"
        labelPosition="after"
      />
    );
  } else if (failed) {
    note = "Could not be loaded";
    body = (
      <div role="alert" className={styles.stack}>
        {retry}
        <p className={styles.muted}>The rest of this page works as usual.</p>
        {data?.reason === "timeout" ? (
          <p className={styles.muted}>The search took too long.</p>
        ) : null}
      </div>
    );
  } else if (data?.state === "notAvailable") {
    note = "Not available";
    body = (
      <div className={styles.stack}>
        <p className={styles.text}>
          {NOT_AVAILABLE_TEXT[data.reason ?? "other"]}
        </p>
        {data.reason === "notIndexedYet" ? (
          <div>
            <AppButton
              variant="secondary"
              disabledFocusable={query.isFetching}
              onClick={
                query.isFetching ? undefined : () => void query.refetch()
              }
            >
              Check again
            </AppButton>
          </div>
        ) : null}
      </div>
    );
  } else if (data) {
    count = data.items.length;
    note = RANKED_BY_TEXT[data.rankedBy];
    const mutationFailed = hide.isError || undo.isError;
    body = (
      <div className={styles.stack}>
        {justHidden ? (
          <div
            ref={noticeRef}
            tabIndex={-1}
            role="status"
            className={styles.note}
          >
            <span>{`Hidden: ${nameOf(justHidden)}.`}</span>
            <AppButton
              variant="secondary"
              disabledFocusable={undo.isPending}
              onClick={() =>
                undo.mutate(justHidden.id, {
                  onSuccess: () => setJustHidden(null),
                })
              }
            >
              Undo
            </AppButton>
          </div>
        ) : null}
        {mutationFailed ? (
          <div role="alert">
            <AppMessageBar intent="error" title="That was not saved.">
              Nothing changed. Try again.
            </AppMessageBar>
          </div>
        ) : null}
        {data.items.length === 0 ? (
          <p className={styles.muted}>No similar past requests found.</p>
        ) : (
          <ul className={styles.list} aria-label="Similar past requests">
            {data.items.map((item) => (
              <li key={item.id}>
                <AppSimilarItem
                  item={item}
                  openTo={openTo(item.id)}
                  domainLabel={domain?.label}
                  busy={hide.isPending}
                  compact={compact && data.rankedBy === "words"}
                  onNotSimilar={() => {
                    hide.reset();
                    hide.mutate(item.id, {
                      onSuccess: () =>
                        setJustHidden({
                          id: item.id,
                          reference: item.reference,
                          title: item.title,
                          stageLabel: item.stageLabel,
                          ...(item.outcome ? { outcome: item.outcome } : {}),
                        }),
                    });
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {data.dismissed.length === 0 ? null : (
          <AppDisclosure title="Show hidden" count={data.dismissed.length}>
            {
              <ul className={styles.list} aria-label="Hidden past requests">
                {data.dismissed.map((d) => (
                  <li key={d.id} className={styles.hiddenRow}>
                    <span>{`${titleLine(d)} (${d.outcome ? `${d.stageLabel}: ${d.outcome}` : d.stageLabel})`}</span>
                    <span className={styles.note}>
                      <AppLink
                        to={openTo(d.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${nameOf(d)} (opens in a new tab)`}
                      >
                        Open
                      </AppLink>
                      <AppButton
                        variant="ghost"
                        aria-label={`Show again: ${nameOf(d)}`}
                        disabledFocusable={undo.isPending}
                        onClick={() => undo.mutate(d.id)}
                      >
                        Show again
                      </AppButton>
                    </span>
                  </li>
                ))}
              </ul>
            }
          </AppDisclosure>
        )}
      </div>
    );
  }

  // Nothing found and nothing hidden for an IT domain: one muted line, not a disclosure with "(0)".
  if (
    domain &&
    data &&
    data.state !== "unavailable" &&
    data.state !== "notAvailable" &&
    !failed &&
    data.items.length === 0 &&
    data.dismissed.length === 0 &&
    !justHidden
  ) {
    return (
      <p
        className={styles.muted}
      >{`No similar past request that ${domain.label} reviewed.`}</p>
    );
  }
  if (domain) {
    return (
      <AppDisclosure
        title={`Past requests ${domain.label} reviewed`}
        count={count}
        note={note}
      >
        {body}
      </AppDisclosure>
    );
  }
  return (
    <AppPanel
      title="Similar requests"
      aside={note ? <span className={styles.muted}>{note}</span> : undefined}
    >
      {body}
    </AppPanel>
  );
}
