/**
 * AppStageStrip: the stages of a request as one line of dots with the label under each (D-55). Every stage is
 * shown, including ones not reached yet (HCI Discoverability). The current stage is named in text and marked
 * `aria-current="step"`; a finished stage can be chosen when the caller allows it. Done, current and to come
 * differ by shape (check, filled dot, hollow dot) and by words for assistive technology, never by colour alone.
 * A stage that cannot apply to this request says why, in visible text.
 * A label is never cut: when every label fits whole (whole words may wrap onto a second line) the strip is as
 * above; when they do not (`useLabelsFit`) it is compact: the dots alone (each item keeps its whole label for
 * assistive technology and as its title), one line under them naming the current stage in full, and the reasons
 * as lines under that. The line is for sight only (`aria-hidden`): the items already say it, so it is not read twice.
 */
import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { Checkmark16Filled, Dismiss16Regular } from "@fluentui/react-icons";
import { useId, useRef, type ReactNode } from "react";
import { useLabelsFit, type MeasureLabels } from "../../hooks/useLabelsFit.ts";
import { brand, statusTint } from "../../theme/colors.ts";
import { density, textStyle, visuallyHidden } from "../../theme/density.ts";

export type StageStripItem =
  | { id: string; label: string; state: "done" | "current" }
  | { id: string; label: string; state: "upcoming"; reason?: string }
  | { id: string; label: string; state: "unavailable"; reason: string };

export interface AppStageStripProps {
  stages: readonly StageStripItem[];
  /** Called when a finished stage is chosen. */
  onSelect?: (stageId: string) => void;
  /** Accessible name of the list. */
  label?: string;
  /** Replaces how labels are measured (a test, where there is no layout). */
  measureLabels?: MeasureLabels | undefined;
}

const useStyles = makeStyles({
  list: {
    display: "flex",
    alignItems: "flex-start",
    listStyleType: "none",
    margin: 0,
    padding: 0,
    ...textStyle.small,
  },
  item: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    // The line that joins this dot to the one before it.
    ":not(:first-child)::before": {
      content: '""',
      position: "absolute",
      top: `calc(${density.size.dot} / 2)`,
      // From the edge of the circle before to the edge of this one: the line never runs under a circle.
      right: `calc(50% + ${density.size.dot} / 2)`,
      width: `calc(100% - ${density.size.dot})`,
      height: tokens.strokeWidthThick,
      backgroundColor: brand.saltFlat,
    },
  },
  joinDone: {
    ":not(:first-child)::before": {
      backgroundColor: statusTint.success.border,
    },
  },
  stage: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    rowGap: density.gap.tight,
    maxWidth: "100%",
    textAlign: "center",
    fontFamily: "inherit",
    ...textStyle.small,
    color: brand.slateGray,
    backgroundColor: "transparent",
    borderTopStyle: "none",
    borderRightStyle: "none",
    borderBottomStyle: "none",
    borderLeftStyle: "none",
    paddingTop: 0,
    paddingBottom: 0,
    paddingLeft: density.gap.tight,
    paddingRight: density.gap.tight,
  },
  clickable: {
    cursor: "pointer",
    ":hover": { color: brand.bodyText },
    ":focus-visible": {
      outlineWidth: tokens.strokeWidthThicker,
      outlineStyle: "solid",
      outlineColor: brand.red,
      outlineOffset: tokens.strokeWidthThick,
    },
  },
  dot: {
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: density.size.dot,
    height: density.size.dot,
    borderTopLeftRadius: tokens.borderRadiusCircular,
    borderTopRightRadius: tokens.borderRadiusCircular,
    borderBottomLeftRadius: tokens.borderRadiusCircular,
    borderBottomRightRadius: tokens.borderRadiusCircular,
    borderTopWidth: tokens.strokeWidthThick,
    borderRightWidth: tokens.strokeWidthThick,
    borderBottomWidth: tokens.strokeWidthThick,
    borderLeftWidth: tokens.strokeWidthThick,
    borderTopStyle: "solid",
    borderRightStyle: "solid",
    borderBottomStyle: "solid",
    borderLeftStyle: "solid",
    borderTopColor: brand.granitePeak,
    borderRightColor: brand.granitePeak,
    borderBottomColor: brand.granitePeak,
    borderLeftColor: brand.granitePeak,
    backgroundColor: brand.white,
    color: brand.slateGray,
  },
  dotDone: {
    backgroundColor: statusTint.success.border,
    borderTopColor: statusTint.success.border,
    borderRightColor: statusTint.success.border,
    borderBottomColor: statusTint.success.border,
    borderLeftColor: statusTint.success.border,
    color: brand.white,
  },
  dotCurrent: {
    backgroundColor: brand.red,
    borderTopColor: brand.red,
    borderRightColor: brand.red,
    borderBottomColor: brand.red,
    borderLeftColor: brand.red,
    color: brand.white,
  },
  dotCore: {
    width: tokens.spacingHorizontalS,
    height: tokens.spacingHorizontalS,
    borderTopLeftRadius: tokens.borderRadiusCircular,
    borderTopRightRadius: tokens.borderRadiusCircular,
    borderBottomLeftRadius: tokens.borderRadiusCircular,
    borderBottomRightRadius: tokens.borderRadiusCircular,
    backgroundColor: brand.white,
  },
  // Whole words only: a label wraps between words and is never clamped, cut or broken inside a word.
  label: { overflowWrap: "normal", wordBreak: "normal" },
  listCompact: { flexWrap: "wrap", rowGap: density.gap.inline },
  itemCompact: {
    flexGrow: 0,
    flexBasis: "auto",
    ":not(:first-child)::before": { display: "none" },
  },
  line: {
    ...textStyle.body,
    margin: 0,
    marginTop: density.gap.inline,
    overflowWrap: "break-word",
  },
  reasons: {
    ...textStyle.small,
    listStyleType: "none",
    margin: 0,
    marginTop: density.gap.tight,
    padding: 0,
    color: brand.slateGray,
  },
  labelCurrent: {
    fontWeight: tokens.fontWeightSemibold,
    color: brand.bodyText,
  },
  labelDone: { color: brand.bodyText },
  state: { fontWeight: tokens.fontWeightSemibold, color: brand.red },
  reason: { color: brand.slateGray },
  hidden: { ...visuallyHidden },
});

const STATUS_TEXT = {
  done: "Done",
  current: "Current stage",
  upcoming: "Not reached yet",
  unavailable: "Not available for this request",
} as const;

export function AppStageStrip({
  stages,
  onSelect,
  label = "Request stages",
  measureLabels,
}: AppStageStripProps) {
  const styles = useStyles();
  const baseId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const labels = stages.map((s) => s.label);
  if (stages.some((s) => s.state === "current"))
    labels.push(STATUS_TEXT.current);
  const compact = !useLabelsFit(listRef, labels, measureLabels);
  const at = stages.findIndex((s) => s.state === "current");
  const reasons = stages.flatMap((s) =>
    s.state === "unavailable" || (s.state === "upcoming" && s.reason)
      ? [{ stage: s, reason: s.reason ?? "" }]
      : [],
  );
  return (
    <div>
      <ol
        ref={listRef}
        className={mergeClasses(styles.list, compact && styles.listCompact)}
        aria-label={label}
      >
        {stages.map((stage, i) => {
          const reason =
            stage.state === "unavailable"
              ? stage.reason
              : stage.state === "upcoming"
                ? stage.reason
                : undefined;
          const reasonId = `${baseId}-${stage.id}-reason`;
          const doneBefore =
            i > 0 &&
            (stages[i - 1]?.state === "done" ||
              stages[i - 1]?.state === "current") &&
            (stage.state === "done" || stage.state === "current");
          let dotIcon: ReactNode = null;
          if (stage.state === "done")
            dotIcon = <Checkmark16Filled aria-hidden />;
          else if (stage.state === "current")
            dotIcon = <span className={styles.dotCore} aria-hidden />;
          else if (stage.state === "unavailable")
            dotIcon = <Dismiss16Regular aria-hidden />;
          const body = (
            <>
              <span
                className={mergeClasses(
                  styles.dot,
                  stage.state === "done" && styles.dotDone,
                  stage.state === "current" && styles.dotCurrent,
                )}
              >
                {dotIcon}
              </span>
              <span
                className={mergeClasses(
                  styles.label,
                  compact && styles.hidden,
                  stage.state === "current" && styles.labelCurrent,
                  stage.state === "done" && styles.labelDone,
                )}
              >
                {stage.label}
              </span>
              {stage.state === "current" && !compact ? (
                <span className={styles.state}>{STATUS_TEXT.current}</span>
              ) : (
                <span className={styles.hidden}>
                  {STATUS_TEXT[stage.state]}
                </span>
              )}
              {reason ? (
                <span
                  id={reasonId}
                  className={mergeClasses(
                    styles.reason,
                    compact && styles.hidden,
                  )}
                >
                  {reason}
                </span>
              ) : null}
            </>
          );
          return (
            <li
              key={stage.id}
              className={mergeClasses(
                styles.item,
                doneBefore && styles.joinDone,
                compact && styles.itemCompact,
              )}
            >
              {stage.state === "done" && onSelect ? (
                <button
                  type="button"
                  data-fit-slot=""
                  title={compact ? stage.label : undefined}
                  className={mergeClasses(styles.stage, styles.clickable)}
                  onClick={() => onSelect(stage.id)}
                >
                  {body}
                </button>
              ) : (
                <div
                  data-fit-slot=""
                  title={compact ? stage.label : undefined}
                  className={styles.stage}
                  aria-current={stage.state === "current" ? "step" : undefined}
                  aria-describedby={
                    stage.state === "unavailable" ? reasonId : undefined
                  }
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {compact ? (
        <>
          {at >= 0 ? (
            <p aria-hidden="true" className={styles.line}>
              {`Stage ${at + 1} of ${stages.length}: ${stages[at]?.label ?? ""}. ${STATUS_TEXT.current}`}
            </p>
          ) : null}
          {reasons.length > 0 ? (
            <ul aria-hidden="true" className={styles.reasons}>
              {reasons.map((r) => (
                <li key={r.stage.id}>{`${r.stage.label}: ${r.reason}`}</li>
              ))}
            </ul>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
