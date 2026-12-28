/**
 * The folds of the request page, closed on arrival, each with its count: your answers, not needed, what the intake team recorded,
 * scores and the committee summary (only when they were sent), files, history.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { SubmitterView } from '@intake/shared/policy/project';
import type { AnswerValue, QuestionId } from '@intake/shared/definitions/types';
import { useState } from 'react';
import { AppFilesDisclosure, countedFiles } from '../../components/attachments/index.ts';
import { AppBadge, AppDisclosure } from '../../components/common/index.ts';
import { formatAnswer } from '../../components/fields/registry.ts';
import type { PinnedDefinition } from '../../services/typesService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { EarlierQuestions } from './EarlierQuestions.tsx';
import { HistoryList } from './HistoryList.tsx';

const useStyles = makeStyles({
  stack: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  list: { margin: 0, paddingLeft: 0, listStyleType: 'none', display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  row: { display: 'flex', flexDirection: 'column', rowGap: tokens.spacingVerticalXXS },
  label: { fontWeight: tokens.fontWeightSemibold },
  value: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  small: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
});

export interface AnswerLine {
  id: QuestionId;
  label: string;
  text: string;
  note?: string | undefined;
}

export function answerLines(
  def: PinnedDefinition,
  ids: readonly QuestionId[],
  answers: Readonly<Record<QuestionId, { value: AnswerValue; provenance?: string | undefined }>>,
): AnswerLine[] {
  const out: AnswerLine[] = [];
  for (const id of ids) {
    const q = def.questions.find((x) => x.id === id);
    const a = answers[id];
    if (q && a) out.push({ id, label: q.label, text: formatAnswer(q, a.value), note: a.provenance });
  }
  return out;
}

export interface RequestFoldsProps {
  view: SubmitterView;
  mine: readonly AnswerLine[];
  recorded: readonly AnswerLine[];
  notNeeded: SubmitterView['routing'];
  definitionLoading: boolean;
  requestName: string;
}

export function RequestFolds({ view: v, mine, recorded, notNeeded, definitionLoading, requestName }: RequestFoldsProps) {
  const styles = useStyles();
  const [historyOpened, setHistoryOpened] = useState(false);
  const lines = (list: readonly AnswerLine[]) => (
    <ul className={styles.list}>
      {list.map((l) => (
        <li key={l.id} className={styles.row}>
          <span className={styles.label}>{l.label}</span>
          <span className={styles.value}>{l.text}</span>
          {l.note ? <span className={styles.small}>{l.note}</span> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={styles.stack}>
      <AppDisclosure quiet plain title="Your answers" count={mine.length}>
        {definitionLoading ? <Text>Loading your answers…</Text> : null}
        {!definitionLoading && mine.length === 0 ? <Text>You have not answered any questions yet.</Text> : null}
        {lines(mine)}
      </AppDisclosure>

      {notNeeded.length > 0 ? (
        <AppDisclosure quiet plain title="Not needed" count={notNeeded.length}>
          <ul className={styles.list}>
            {notNeeded.map((r) => (
              <li key={r.domain} className={styles.row}>
                <span className={styles.label}>{r.label}</span>
                <span className={styles.value}>{r.reason}</span>
              </li>
            ))}
          </ul>
        </AppDisclosure>
      ) : null}

      {recorded.length > 0 ? (
        <AppDisclosure quiet plain title="What the intake team recorded" count={recorded.length}>
          <Text className={styles.small}>Written by the intake coordinator, for the intake team.</Text>
          {lines(recorded)}
        </AppDisclosure>
      ) : null}

      {/* Scores and the summary are shown only when the server sent them (question 1 of the architecture is still open). */}
      {v.noScores || v.scores.length === 0 ? null : (
        <AppDisclosure quiet plain title="Scores" count={v.scores.length}>
          <ul className={styles.list}>
            {v.scores.map((s) => (
              <li key={s.domain} className={styles.row}>
                <span className={styles.label}>{`${s.label}: ${s.score}${s.scaleMax !== undefined ? ` of ${s.scaleMax}` : ''}${s.rubricLabel ? ` (${s.rubricLabel})` : ''}`}</span>
                <span className={styles.value}>{s.rationale}</span>
                <span className={styles.value}>{`Confirmed by ${s.confirmedBy}`}</span>
                {s.outdatedLabel ? <AppBadge variant="warning">{s.outdatedLabel}</AppBadge> : null}
              </li>
            ))}
          </ul>
        </AppDisclosure>
      )}

      {v.noCommitteeSummary || v.committeeSummary === undefined ? null : (
        <AppDisclosure quiet plain title="Summary for the committee">
          <Text className={styles.value}>{v.committeeSummary}</Text>
          {v.committeeSummaryOutdatedLabel ? <AppBadge variant="warning">{v.committeeSummaryOutdatedLabel}</AppBadge> : null}
        </AppDisclosure>
      )}

      <EarlierQuestions rounds={v.earlierInfo} />

      <AppFilesDisclosure plain submissionId={v.id} requestName={requestName} initialCount={countedFiles(v.attachments)} />

      <AppDisclosure quiet plain title="History" count={v.history.length} onToggle={(open) => open && setHistoryOpened(true)}>
        {historyOpened ? <HistoryList id={v.id} /> : null}
      </AppDisclosure>
    </div>
  );
}
