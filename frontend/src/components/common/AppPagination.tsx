/**
 * AppPagination: "Showing 1–10 of 23" with Previous and Next (D-52). The caller owns the page state (the
 * cursor stack in `useCursorPages`); this is the control.
 *
 * HCI: Perceptibility (where you are in the list, in words), Constraints (an end is disabled, and says so to
 * assistive technology), Feedback (the new range is announced politely), Ease (focus stays on the button that
 * was pressed: an end is `aria-disabled`, not `disabled`, so the button keeps focus).
 */
import { makeStyles } from '@fluentui/react-components';
import { ChevronLeft16Regular, ChevronRight16Regular } from '@fluentui/react-icons';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton } from './AppButton.tsx';

export interface AppPaginationProps {
  /** Accessible name of the control, for example "Your requests pages". */
  label: string;
  /** What is listed, for the buttons' names: "requests" gives "Next page of requests". */
  noun: string;
  /** Zero-based. */
  pageIndex: number;
  pageSize: number;
  /** How many items this page shows. */
  count: number;
  /** All the items, when the server says. An older server does not, and the range is then shown alone. */
  total?: number | undefined;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** The next page is on its way. */
  loading?: boolean | undefined;
}

const useStyles = makeStyles({
  bar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: density.gap.section,
    rowGap: density.gap.tight,
  },
  range: { ...textStyle.body, color: brand.slateGray },
  buttons: { display: 'flex', columnGap: density.gap.inline },
});

/** The words for the range: "Showing 11–20 of 23", "Showing 11–20", "Loading…" or "No requests to show". */
export function rangeText({ noun, pageIndex, pageSize, count, total, loading }: Pick<AppPaginationProps, 'noun' | 'pageIndex' | 'pageSize' | 'count' | 'total' | 'loading'>): string {
  if (loading) return 'Loading…';
  if (count === 0) return `No ${noun} to show`;
  const first = pageIndex * pageSize + 1;
  const last = first + count - 1;
  return total === undefined ? `Showing ${first}–${last}` : `Showing ${first}–${last} of ${total}`;
}

export function AppPagination(props: AppPaginationProps) {
  const { label, noun, pageIndex, hasNext, onPrevious, onNext, loading = false } = props;
  const styles = useStyles();
  const atStart = pageIndex === 0;
  const atEnd = !hasNext;
  return (
    <nav aria-label={label} className={styles.bar} aria-busy={loading || undefined}>
      <span role="status" aria-live="polite" className={styles.range}>
        {rangeText(props)}
      </span>
      <div className={styles.buttons}>
        <AppButton
          variant="secondary"
          icon={<ChevronLeft16Regular />}
          aria-label={`Previous page of ${noun}`}
          disabledFocusable={atStart || loading}
          onClick={atStart || loading ? undefined : onPrevious}
        >
          Previous
        </AppButton>
        <AppButton
          variant="secondary"
          icon={<ChevronRight16Regular />}
          iconPosition="after"
          aria-label={`Next page of ${noun}`}
          disabledFocusable={atEnd || loading}
          onClick={atEnd || loading ? undefined : onNext}
        >
          Next
        </AppButton>
      </div>
    </nav>
  );
}
