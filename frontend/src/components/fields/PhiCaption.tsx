/**
 * The patient-details caption (DESIGN-intake-ux 6.3): one fixed wording, directly under a free-text
 * box, hint style, no icon, not dismissible. It is part of the field's accessible description.
 *
 * A `sectioned` form shows the full statement once at the top instead and provides its id through
 * `PhiStatementContext`; each box then points at that statement (`aria-describedby`) and the
 * repeated visible caption is dropped (it would otherwise appear about 25 times on one page).
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { FREE_TEXT_FIELD_TYPES } from '@intake/shared/definitions/registries';
import type { Question } from '@intake/shared/definitions/types';
import { createContext, useContext } from 'react';
import { density, textStyle } from '../../theme/density.ts';

export const PHI_CAPTION = 'Do not enter patient details.';

/** The id of the once-per-form statement, when the layout shows one. */
export const PhiStatementContext = createContext<string | null>(null);

/**
 * What a free-text box needs: `captionId` to render a visible `PhiCaption` (null when the form's
 * statement stands in for it) and `describedBy` ids to add to the box's `aria-describedby`.
 */
export function usePhiDescription(captionId: string, enabled: boolean): { showCaption: boolean; id: string | undefined } {
  const statementId = useContext(PhiStatementContext);
  if (!enabled) return { showCaption: false, id: undefined };
  return statementId ? { showCaption: false, id: statementId } : { showCaption: true, id: captionId };
}

const useStyles = makeStyles({
  caption: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  statement: { ...textStyle.body, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: density.gap.inline, color: tokens.colorNeutralForeground2 },
  why: { ...textStyle.small },
  whyBody: { marginTop: density.gap.tight, maxWidth: density.width.measure },
});

/** True when any of these questions is a free-text box (the only place a person could type a patient detail). */
export const hasFreeText = (questions: readonly Pick<Question, 'type'>[]): boolean => questions.some((q) => (FREE_TEXT_FIELD_TYPES as readonly string[]).includes(q.type));

/**
 * The patient-details reminder, once per page (D-55: say each thing once per screen). The boxes on the page
 * point at it with `aria-describedby`, so a screen-reader user hears it with each box and a sighted person
 * reads it once. The longer reason stays behind "Why".
 */
export function PhiStatement({ id }: { id: string }) {
  const styles = useStyles();
  return (
    <div id={id} className={styles.statement}>
      <span>{PHI_CAPTION}</span>
      <details className={styles.why}>
        <summary>Why</summary>
        <div className={styles.whyBody}>
          Describe the idea without names, record numbers, dates of birth or anything else that could identify a patient. This site has not been confirmed as approved to hold patient information.
        </div>
      </details>
    </div>
  );
}

export function PhiCaption({ id }: { id: string }) {
  const styles = useStyles();
  return (
    <div id={id} className={styles.caption}>
      {PHI_CAPTION}
    </div>
  );
}
