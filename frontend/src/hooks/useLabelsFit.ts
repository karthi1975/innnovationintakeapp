/**
 * useLabelsFit: whether every label of a row (the steps of a form, the stages of a request) fits whole in the
 * width the row has, so the row can show full labels, and when it cannot, switch to the compact form (markers
 * only, with the current label written in full under the row). One rule for every such row (D-52, D-55).
 *
 * "Fits whole" means no label is broken inside a word and none is cut with an ellipsis. Whole words may wrap
 * onto a second line, and that is all: each label is given an equal share of the row (the way the row lays
 * its items out), and it fits when its longest word fits the share and the label wraps onto at most `maxLines`.
 *
 * The decision is `labelsFit`, a pure function of measured widths. The measuring is `measureLabelsInDom`, which
 * a test replaces with its own `measure`. Where there is no layout (a test DOM, width 0) or no `ResizeObserver`,
 * the answer is "fits": the row as it has always been.
 */
import { tokens } from "@fluentui/react-components";
import { useLayoutEffect, useState, type RefObject } from "react";

/** The natural width of one label on one line, and of its longest word. */
export interface LabelMetric {
  width: number;
  longestWord: number;
}

export interface LabelMeasurement {
  metrics: readonly LabelMetric[];
  /** The width the row has for all its items. */
  available: number;
  /** Width each item spends on its own padding, taken off its share. */
  slotExtra: number;
}

/** Measures the labels where the row is drawn; null when there is nothing to measure (no layout). */
export type MeasureLabels = (
  container: HTMLElement,
  labels: readonly string[],
) => LabelMeasurement | null;

export const MAX_LABEL_LINES = 2;

export function labelsFit(
  metrics: readonly LabelMetric[],
  available: number,
  options: { maxLines?: number; slotExtra?: number } = {},
): boolean {
  const { maxLines = MAX_LABEL_LINES, slotExtra = 0 } = options;
  if (metrics.length === 0) return true;
  const slot = available / metrics.length - slotExtra;
  if (!(slot > 0)) return false;
  // Greedy wrapping wastes less than one word per line, so `maxLines` lines surely hold the label when it is
  // narrower than the lines minus that waste.
  return metrics.every(
    (m) =>
      m.longestWord <= slot &&
      m.width <= maxLines * slot - (maxLines - 1) * m.longestWord,
  );
}

/** Measures in the page: each label as a one-line span in the row's own font, taken out again at once. */
export const measureLabelsInDom: MeasureLabels = (container, labels) => {
  const available = container.clientWidth;
  if (!(available > 0)) return null;
  const doc = container.ownerDocument;
  const probe = doc.createElement("span");
  probe.setAttribute("aria-hidden", "true");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.whiteSpace = "nowrap";
  // The widest weight a label is written in (the current step is semibold), so a change of step never changes the answer.
  probe.style.fontWeight = tokens.fontWeightSemibold;
  container.appendChild(probe);
  const widthOf = (text: string): number => {
    probe.textContent = text;
    return probe.offsetWidth;
  };
  try {
    const metrics = labels.map((label) => ({
      width: widthOf(label),
      longestWord: Math.max(
        0,
        ...label.split(/\s+/).filter(Boolean).map(widthOf),
      ),
    }));
    const slot = container.querySelector<HTMLElement>("[data-fit-slot]");
    let slotExtra = 0;
    if (slot) {
      const style = doc.defaultView?.getComputedStyle(slot);
      slotExtra =
        (parseFloat(style?.paddingLeft ?? "0") || 0) +
        (parseFloat(style?.paddingRight ?? "0") || 0);
    }
    return { metrics, available, slotExtra };
  } finally {
    probe.remove();
  }
};

export function useLabelsFit(
  ref: RefObject<HTMLElement | null>,
  labels: readonly string[],
  measure: MeasureLabels = measureLabelsInDom,
): boolean {
  const [fits, setFits] = useState(true);
  const key = labels.join("\u0000");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const decide = (): void => {
      const m = measure(el, key === "" ? [] : key.split("\u0000"));
      setFits(
        m === null
          ? true
          : labelsFit(m.metrics, m.available, { slotExtra: m.slotExtra }),
      );
    };
    decide();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(decide);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, key, measure]);
  return fits;
}
