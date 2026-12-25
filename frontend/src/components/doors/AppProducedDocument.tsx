/**
 * AppProducedDocument: a document the app writes from the answers (ARCH-door-requirements 4.2). It shows
 *  - a live preview, made in the browser by the same pure function the server uses to issue it, so the preview
 *    is what would be issued now;
 *  - the sections still empty, each with a way to the question that fills it;
 *  - an out-of-date banner when the answers changed after the latest version was issued;
 *  - Issue (a confirm that lists the empty sections) and the list of issued versions. Issuing adds a version and
 *    never replaces one (Tolerance).
 * A shown issued version can be downloaded as PDF when the page gives an `exportContext` (made from that version, not the live answers).
 */
import { DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, makeStyles } from '@fluentui/react-components';
import type { DocumentSnapshotView, DoorRequirementView, SnapshotSummary } from '@intake/shared/api/doors';
import type { ProducedDocumentRequirement } from '@intake/shared/definitions/doors';
import type { AnswerValue, Question, QuestionId } from '@intake/shared/definitions/types';
import { buildDocumentModel, type DocumentExtras } from '@intake/shared/engine/doors/index';
import { useState } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppDialog, AppMessageBar } from '../common/index.ts';
import { AppIssuedDocumentExport, type IssuedDocumentExportContext } from '../export/AppIssuedDocumentExport.tsx';
import { isAnswerLost, LOST_TEXT, usePanelDoubt } from '../reviewer/answerLost.ts';
import { PanelProblem } from '../reviewer/LostNotice.tsx';
import { formatWhen } from '../submission/format.ts';
import { AppDocumentView } from './AppDocumentView.tsx';
import { whyNot } from './doorWords.ts';

export interface AppProducedDocumentProps {
  requirement: DoorRequirementView;
  template: ProducedDocumentRequirement['template'];
  questions: readonly Question[];
  /** The committed answers the document reads (the same projection the API returned). */
  answers: Readonly<Record<QuestionId, AnswerValue | undefined>>;
  extras: DocumentExtras;
  /** Issued versions, newest first. */
  versions: readonly SnapshotSummary[];
  /** The issued version being shown, with its content. */
  shown?: DocumentSnapshotView | undefined;
  onShowVersion: (seq: number) => void;
  onIssue: (expectedSeq: number) => Promise<void>;
  /** Move the person to the question that fills an empty section. */
  onGoToQuestion?: ((id: QuestionId) => void) | undefined;
  describeError?: ((error: unknown) => string) | undefined;
  /** Where the download belongs (which request, who is exporting). Without it no download is offered. */
  exportContext?: IssuedDocumentExportContext | undefined;
}

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    minWidth: 0,
  },
  block: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
  h: { margin: 0, ...textStyle.labelDense },
  muted: { margin: 0, color: brand.slateGray },
  list: {
    margin: 0,
    paddingLeft: 0,
    listStyleType: 'none',
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.inline,
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
  },
});

export function AppProducedDocument({
  requirement,
  template,
  questions,
  answers,
  extras,
  versions,
  shown,
  onShowVersion,
  onIssue,
  onGoToQuestion,
  describeError,
  exportContext,
}: AppProducedDocumentProps) {
  const styles = useStyles();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const doubt = usePanelDoubt(problem);
  const model = buildDocumentModel({ questions: [...questions] }, answers, extras, template);
  const latest = versions[0] ?? requirement.latestSnapshot;
  const latestSeq = latest?.seq ?? 0;
  const stale = requirement.state === 'outOfDate' && latest !== undefined;
  const why = whyNot('issue', requirement.actions.issue);
  const locked = requirement.actions.issue?.allowed !== true;
  const missing = model.sections.filter((s) => model.missingSectionIds.includes(s.id));
  const questionFor = (sectionId: string): Question | undefined => {
    const src = template.sections.find((s) => s.id === sectionId)?.sources.find((x): x is { answer: QuestionId } => 'answer' in x);
    return src ? questions.find((q) => q.id === src.answer) : undefined;
  };

  const issue = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await onIssue(latestSeq);
      setConfirm(false);
    } catch (error) {
      setProblem(isAnswerLost(error) ? LOST_TEXT : describeError ? describeError(error) : error instanceof Error ? error.message : 'That did not work. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.root}>
      {stale ? (
        <div role="status">
          <AppMessageBar intent="warning" title={`Answers changed since version ${latest.seq} was issued`}>
            Issue it again to include the changes. Version {latest.seq} stays in the list.
          </AppMessageBar>
        </div>
      ) : null}

      <div className={styles.block}>
        <p className={styles.h}>Preview: this is what would be issued now</p>
        <AppDocumentView model={model} label="Preview of the document" />
      </div>

      {missing.length > 0 ? (
        <div className={styles.block}>
          <p className={styles.h}>{`Not answered yet (${missing.length})`}</p>
          <ul className={styles.list}>
            {missing.map((s) => {
              const q = questionFor(s.id);
              return (
                <li key={s.id} className={styles.row}>
                  <span>{s.heading}</span>
                  {q && onGoToQuestion ? (
                    <AppButton variant="ghost" aria-label={`Answer: ${q.label}`} onClick={() => onGoToQuestion(q.id)}>
                      Answer it
                    </AppButton>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className={styles.actions}>
        <AppButton variant="primary" disabledFocusable={locked} onClick={() => setConfirm(true)}>
          {latest === undefined ? 'Issue version 1' : stale ? `Issue again as version ${latestSeq + 1}` : `Issue version ${latestSeq + 1}`}
        </AppButton>
      </div>
      {why ? <p className={styles.muted}>{why}</p> : null}

      <div className={styles.block}>
        <p className={styles.h}>{`Issued versions (${versions.length})`}</p>
        {versions.length === 0 ? (
          <p className={styles.muted}>Nothing has been issued yet.</p>
        ) : (
          <ul className={styles.list}>
            {versions.map((v) => (
              <li key={v.seq} className={styles.row}>
                <span>{`Version ${v.seq} · ${v.issuedBy}, ${formatWhen(v.issuedAt)}${v.missingSectionIds.length > 0 ? ` · ${v.missingSectionIds.length} not answered` : ''}`}</span>
                <AppButton variant="ghost" aria-label={`Show version ${v.seq}`} onClick={() => onShowVersion(v.seq)}>
                  Show
                </AppButton>
              </li>
            ))}
          </ul>
        )}
        {shown && exportContext ? <AppIssuedDocumentExport snapshot={shown} context={exportContext} /> : null}
        {shown ? <AppDocumentView model={shown.model} label={`Issued version ${shown.seq}`} /> : null}
      </div>

      {confirm ? (
        <AppDialog open modalType="alert">
          <DialogSurface>
            <DialogBody>
              <DialogTitle>{`Issue version ${latestSeq + 1}?`}</DialogTitle>
              <DialogContent>
                <p style={{ margin: 0 }}>It adds a new version. Earlier versions are kept.</p>
                {missing.length > 0 ? <p>{`These sections will say “Not answered yet”: ${missing.map((s) => s.heading).join(', ')}.`}</p> : null}
                <PanelProblem problem={problem} notDone="It was not issued." intent="error" what="issued" onClear={() => setProblem(null)} />
              </DialogContent>
              <DialogActions>
                <AppButton variant="secondary" onClick={() => setConfirm(false)}>
                  Cancel
                </AppButton>
                <AppButton variant="primary" disabledFocusable={busy || doubt} onClick={() => void issue()}>
                  {`Issue version ${latestSeq + 1}`}
                </AppButton>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </AppDialog>
      ) : null}
    </div>
  );
}
