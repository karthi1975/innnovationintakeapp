/**
 * AppFieldFrame: the one frame around every field control, so the label, the required/optional text,
 * the "Why we ask" help, the status markers, the inline error and the patient-details caption sit in
 * the same places for every field type and every form (HCI Consistency, Affordances, Documentation).
 */
import { Label, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ErrorCircle16Filled } from '@fluentui/react-icons';
import type { Question } from '@intake/shared/definitions/types';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { statusTint } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { PhiCaption, usePhiDescription } from './PhiCaption.tsx';

/** The accessibility wiring a control applies to its focusable element. */
export interface ControlA11y {
  /** `id` for a single input that the label points at. */
  id: string;
  /** Id of the label text, for group controls. */
  labelId: string;
  /** Space-separated ids of the description (required text, status, caption, error). */
  describedBy: string;
  invalid: boolean;
  required: boolean;
  /** Id the control may add to `describedBy` for its own caption or hint. */
  extraId: string;
}

/** Extra content a question puts between the label and the control (AI suggestion, carried value). */
export const FieldAsideContext = createContext<ReactNode>(null);

/**
 * Where that content sits: `above` the box (the default, as always) or `below` it, after the patient-details caption, so the
 * question and its box come first and the caption stays straight under the box (ARCH-evidence-desk ADR-E9).
 */
export const FieldAsidePlacementContext = createContext<'above' | 'below'>('above');

/**
 * A layout sets this to `prominent` when one question is all that is on the page (`paged`), so the
 * question text carries the weight of the page. Everywhere else it is `normal`.
 */
export const FieldEmphasisContext = createContext<'normal' | 'prominent'>('normal');

/**
 * Whether the frame says "(required)" or "(optional)" after the label. It is on everywhere except where the screen
 * itself already makes the answer a matter of the person's choice and the tag would contradict it: the idea box on the
 * one-screen AI page (the button that drafts answers waits for text there).
 */
export const RequirementTagContext = createContext(true);

/**
 * Whether each question's "Why we ask, and an example" help starts open. Off everywhere except where a layout
 * puts the person on one question and wants its example in view (the guided list's Next question). The person
 * can still close it; it only sets the starting state, so nothing opens or closes while they type.
 */
export const HelpOpenContext = createContext(false);

/**
 * What a question's help is called when "Why we ask, and an example" would not be true of it, by question id: a page
 * that knows a question's help is only an example (the idea box) names it so. Anything not listed keeps the default.
 */
export const HelpSummaryContext = createContext<Readonly<Record<string, string>>>({});

export interface AppFieldFrameProps {
  question: Question;
  required: boolean;
  error?: string | undefined;
  /** Show the patient-details caption under the control. */
  phiCaption?: boolean;
  /** Status markers, e.g. "Suggested by AI, not saved". */
  status?: ReactNode;
  /** The control is a group (radios, checkboxes, person): the label names the group, not one input. */
  grouped?: boolean;
  /** An id for the whole question, so an error summary can link to it. */
  anchorId?: string | undefined;
  children: (a: ControlA11y) => ReactNode;
}

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
  },
  labelRow: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: tokens.spacingHorizontalS,
  },
  groupLabel: { ...textStyle.labelDense },
  // One question on the screen: its label is 16 semibold. Where many share a screen it stays 14 semibold.
  prominentLabel: { ...textStyle.heading },
  prominentRoot: { rowGap: density.gap.inline },
  req: {
    ...textStyle.small,
    color: tokens.colorNeutralForeground2,
  },
  help: { ...textStyle.small },
  helpBody: {
    marginTop: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground2,
    whiteSpace: 'pre-line',
  },
  summary: {
    cursor: 'pointer',
    color: tokens.colorBrandForegroundLink,
    width: 'fit-content',
  },
  error: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalXS,
    color: statusTint.danger.foreground,
    ...textStyle.labelDense,
  },
  caption: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  status: {
    ...textStyle.small,
    color: tokens.colorNeutralForeground2,
  },
});

export function AppFieldFrame({ question, required, error, phiCaption, status, grouped, anchorId, children }: AppFieldFrameProps) {
  const styles = useStyles();
  const aside = useContext(FieldAsideContext);
  const prominent = useContext(FieldEmphasisContext) === 'prominent';
  const showTag = useContext(RequirementTagContext);
  const helpOpen = useContext(HelpOpenContext);
  const helpSummary = useContext(HelpSummaryContext);
  const asideBelow = useContext(FieldAsidePlacementContext) === 'below';
  const uid = useId();
  const ids = {
    id: `${uid}-control`,
    labelId: `${uid}-label`,
    reqId: `${uid}-req`,
    statusId: `${uid}-status`,
    phiId: `${uid}-phi`,
    captionId: `${uid}-caption`,
    errorId: `${uid}-error`,
    extraId: `${uid}-extra`,
  };
  const phi = usePhiDescription(ids.phiId, Boolean(phiCaption));
  const describedBy = [showTag ? ids.reqId : '', status ? ids.statusId : '', question.caption ? ids.captionId : '', phi.id ?? '', error ? ids.errorId : ''].filter(Boolean).join(' ');
  const a11y: ControlA11y = {
    id: ids.id,
    labelId: ids.labelId,
    describedBy,
    invalid: Boolean(error),
    required,
    extraId: ids.extraId,
  };
  return (
    <div className={mergeClasses(styles.root, prominent && styles.prominentRoot)} id={anchorId} data-question-id={question.id}>
      <div className={styles.labelRow}>
        {grouped ? (
          <span id={ids.labelId} className={mergeClasses(styles.groupLabel, prominent && styles.prominentLabel)}>
            {question.label}
          </span>
        ) : (
          <Label id={ids.labelId} htmlFor={ids.id} weight="semibold" className={prominent ? styles.prominentLabel : undefined}>
            {question.label}
          </Label>
        )}
        {showTag ? (
          <span id={ids.reqId} className={styles.req}>
            {required ? '(required)' : '(optional)'}
          </span>
        ) : null}
      </div>
      {/* No help text is written for this question (the source did not have any): show nothing, not an empty box or a dead "Why we ask" link. */}
      {question.help ? (
        <details className={styles.help} open={helpOpen || undefined}>
          <summary className={styles.summary}>{helpSummary[question.id] ?? 'Why we ask, and an example'}</summary>
          <div className={styles.helpBody}>{question.help}</div>
        </details>
      ) : null}
      {status ? (
        <div id={ids.statusId} className={styles.status}>
          {status}
        </div>
      ) : null}
      {asideBelow ? null : aside}
      {error ? (
        <div id={ids.errorId} className={styles.error}>
          <ErrorCircle16Filled aria-hidden />
          <span>
            <span>Error: </span>
            {error}
          </span>
        </div>
      ) : null}
      <div data-field-control="">{children(a11y)}</div>
      {/* The question's own one-line note (Question.caption): directly under the field, always visible. */}
      {question.caption ? (
        <div id={ids.captionId} className={styles.caption}>
          {question.caption}
        </div>
      ) : null}
      {phi.showCaption ? <PhiCaption id={ids.phiId} /> : null}
      {asideBelow ? aside : null}
    </div>
  );
}

/** Attributes for one focusable input that the label points at. */
export const inputA11y = (a: ControlA11y) => ({
  id: a.id,
  'aria-describedby': a.describedBy,
  'aria-invalid': a.invalid || undefined,
  'aria-required': a.required || undefined,
});

/** Attributes for a group control (radio group, checkbox group). */
export const groupA11y = (a: ControlA11y) => ({
  'aria-labelledby': a.labelId,
  'aria-describedby': a.describedBy,
  'aria-invalid': a.invalid || undefined,
  'aria-required': a.required || undefined,
});
