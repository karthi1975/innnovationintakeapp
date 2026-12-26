/**
 * AppFieldFrame: the one frame around every field control, so the label, the required/optional text,
 * the "Why we ask" help, the status markers, the inline error and the patient-details caption sit in
 * the same places for every field type and every form (HCI Consistency, Affordances, Documentation).
 */
import { Label, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { ErrorCircle16Filled, Info16Regular } from '@fluentui/react-icons';
import type { Question } from '@intake/shared/definitions/types';
import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { brand, statusTint } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { action, surface, text } from '../../theme/semantic.ts';
import { border, pad, radius } from '../common/styles.ts';
import { AppFold } from '../motion/index.ts';
import { PhiCaption, usePhiDescription } from './PhiCaption.tsx';
import { useFieldsReadOnly } from './readOnly.tsx';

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
  /** The answer may be read but not changed for now (`FieldsReadOnlyContext`). */
  readOnly: boolean;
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

/**
 * Whether the help stands behind a small icon beside the question instead of a written line under it (ARCH-all-screens, screen 6). The icon
 * is a button named "Why we ask: <question>" and the text opens in place, under the question. `PagedLayout` turns it on for a form that
 * names its pages; a page that asks such a form's questions elsewhere (the reply page) can do the same. Off everywhere else.
 */
export const HelpAsIconContext = createContext(false);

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
  // The tag and the help icon are one piece: the icon never stands alone on a line.
  tagRow: { display: 'inline-flex', alignItems: 'center', columnGap: tokens.spacingHorizontalS, whiteSpace: 'nowrap' },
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
  why: {
    ...pad('0', '0'),
    ...border('transparent', '0'),
    ...radius(tokens.borderRadiusMedium),
    display: 'inline-grid',
    placeItems: 'center',
    alignSelf: 'center',
    flexShrink: 0,
    width: density.size.target,
    height: density.size.target,
    color: text.muted,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    ':hover': { color: action.quiet, backgroundColor: surface.chosen },
    ':focus-visible': { outlineWidth: tokens.strokeWidthThicker, outlineStyle: 'solid', outlineColor: brand.red, outlineOffset: tokens.strokeWidthThick },
  },
  whyOpen: { color: action.quiet, backgroundColor: surface.chosen },
  whyText: { ...textStyle.small, maxWidth: density.width.measure, color: text.muted, whiteSpace: 'pre-line' },
  error: {
    display: 'flex',
    alignItems: 'center',
    columnGap: tokens.spacingHorizontalXS,
    color: statusTint.danger.foreground,
    ...textStyle.labelDense,
  },
  errorWord: { ...visuallyHidden },
  caption: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  status: {
    ...textStyle.small,
    color: tokens.colorNeutralForeground2,
  },
});

/** The help without the words its button already says ("Why we ask: "). */
const helpText = (help: string): string => help.replace(/^Why we ask:\s*/, '').replace(/^./, (c) => c.toUpperCase());

export function AppFieldFrame({ question, required, error, phiCaption, status, grouped, anchorId, children }: AppFieldFrameProps) {
  const styles = useStyles();
  const aside = useContext(FieldAsideContext);
  const prominent = useContext(FieldEmphasisContext) === 'prominent';
  const showTag = useContext(RequirementTagContext);
  const helpOpen = useContext(HelpOpenContext);
  const helpSummary = useContext(HelpSummaryContext);
  const helpAsIcon = useContext(HelpAsIconContext) && Boolean(question.help);
  const [whyOpen, setWhyOpen] = useState(helpOpen);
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
    whyId: `${uid}-why`,
  };
  const readOnly = useFieldsReadOnly();
  const phi = usePhiDescription(ids.phiId, Boolean(phiCaption));
  const describedBy = [showTag ? ids.reqId : '', status ? ids.statusId : '', question.caption ? ids.captionId : '', phi.id ?? '', error ? ids.errorId : '']
    .filter(Boolean)
    .join(' ');
  const a11y: ControlA11y = {
    id: ids.id,
    labelId: ids.labelId,
    describedBy,
    invalid: Boolean(error),
    required,
    extraId: ids.extraId,
    readOnly,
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
        {showTag || helpAsIcon ? (
          <span className={styles.tagRow}>
            {showTag ? (
              <span id={ids.reqId} className={styles.req}>
                {required ? '(required)' : '(optional)'}
              </span>
            ) : null}
            {helpAsIcon ? (
              <button
                type="button"
                className={mergeClasses(styles.why, whyOpen && styles.whyOpen)}
                aria-label={`${helpSummary[question.id] ?? 'Why we ask'}: ${question.label}`}
                aria-expanded={whyOpen}
                aria-controls={ids.whyId}
                title={helpSummary[question.id] ?? 'Why we ask'}
                onClick={() => setWhyOpen((o) => !o)}
              >
                <Info16Regular aria-hidden />
              </button>
            ) : null}
          </span>
        ) : null}
      </div>
      {/* No help text is written for this question (the source did not have any): show nothing, not an empty box or a dead "Why we ask" link. */}
      {helpAsIcon ? (
        <AppFold id={ids.whyId} open={whyOpen} keepMounted className={styles.whyText}>
          {helpText(question.help ?? '')}
        </AppFold>
      ) : question.help ? (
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
            {/* For a screen reader; the eye has the mark, the colour and the sentence. */}
            <span className={styles.errorWord}>Error: </span>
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
  readOnly: a.readOnly || undefined,
});

/** Attributes for a radio group: like any group, and it can be read-only. */
export const radiosA11y = (a: ControlA11y) => ({ ...groupA11y(a), 'aria-readonly': a.readOnly || undefined });

/** Attributes for a group control (radio group, checkbox group). */
export const groupA11y = (a: ControlA11y) => ({
  'aria-labelledby': a.labelId,
  'aria-describedby': a.describedBy,
  'aria-invalid': a.invalid || undefined,
  'aria-required': a.required || undefined,
});
