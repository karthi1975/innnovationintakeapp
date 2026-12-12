/**
 * AppSampleSetup: the label on an item that comes from the local sample set-up (ARCH-local-mock 2.3). The badge is text,
 * never colour alone, and the line beside it names the open questions in words (HCI Perceptibility, Learned helplessness).
 */
import { makeStyles } from "@fluentui/react-components";
import { Warning16Regular } from "@fluentui/react-icons";
import { brand } from "../../theme/colors.ts";
import { density, textStyle } from "../../theme/density.ts";
import { AppBadge } from "../common/index.ts";
import { SAMPLE_BADGE_TEXT, openQuestionWords } from "./doorWords.ts";

export interface AppSampleSetupProps {
  /** The item's own open-question ids, when known (the admin definition and the doors overview carry them). */
  openQuestions?: readonly string[] | undefined;
  /** Badge only, without the line in words. */
  compact?: boolean | undefined;
}

const useStyles = makeStyles({
  root: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

export function AppSampleSetup({
  openQuestions,
  compact = false,
}: AppSampleSetupProps) {
  const styles = useStyles();
  return (
    <span className={styles.root}>
      <AppBadge variant="warning" icon={<Warning16Regular aria-hidden />}>
        {SAMPLE_BADGE_TEXT}
      </AppBadge>
      {compact ? null : (
        <span className={styles.note}>{openQuestionWords(openQuestions)}</span>
      )}
    </span>
  );
}
