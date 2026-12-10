/**
 * PreviewPane: the draft drawn by the real form renderer, for one chosen page. It follows every edit at once.
 * The sample answers are the admin's to change, so questions appear and hide in front of them with the same cue
 * and "Shown because" note a person sees. Nothing typed here is saved. The question edited last is marked.
 *
 * HCI: Feedback (the effect of a change is seen at once), Gulf of evaluation (the admin sees what the person
 * sees), Consistency (the same renderer, never a mock-up).
 */
import { makeStyles } from '@fluentui/react-components';
import type { AnswerValue, Definition, Question } from '@intake/shared/definitions/types';
import { Component, type ReactNode } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppBadge } from '../common/index.ts';
import { AppFormRenderer } from '../renderer/index.ts';
import { SelectField } from './controls.tsx';

export interface PreviewPaneProps {
  definition: Definition;
  viewId: string;
  onViewChange: (id: string) => void;
  answers: Readonly<Record<string, AnswerValue | undefined>>;
  onAnswerChange: (id: string, value: AnswerValue | undefined) => void;
  /** The question edited last. */
  highlightId: string | undefined;
  onClear: () => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, minWidth: 0 },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
});

class DrawGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? <p role="status">The preview cannot be drawn while the draft has errors. See Checks.</p> : this.props.children;
  }
}

export function PreviewPane({ definition, viewId, onViewChange, answers, onAnswerChange, highlightId, onClear }: PreviewPaneProps) {
  const styles = useStyles();
  const view = definition.views.find((v) => v.id === viewId) ?? definition.views[0];
  if (!view) return <p>This definition has no pages to preview.</p>;
  const footer = (q: Question): ReactNode => (q.id === highlightId ? <AppBadge variant="info">Edited just now</AppBadge> : null);
  return (
    <div className={styles.root}>
      <SelectField label="Preview of" value={view.id} choices={definition.views.map((v) => ({ value: v.id, label: v.title }))} onChange={onViewChange} />
      <p className={styles.note}>
        Change the sample answers to see questions appear and hide. Nothing here is saved.{' '}
        {highlightId ? (
          <button type="button" onClick={onClear} className={styles.note}>
            Clear the mark
          </button>
        ) : null}
      </p>
      <DrawGuard key={`${view.id}-${definition.questions.length}`}>
        <AppFormRenderer
          definition={definition}
          viewId={view.id}
          answers={answers}
          phiWarning={false}
          embedded
          questionFooter={footer}
          onChange={onAnswerChange}
        />
      </DrawGuard>
    </div>
  );
}
