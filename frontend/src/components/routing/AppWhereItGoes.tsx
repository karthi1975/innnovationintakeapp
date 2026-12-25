/**
 * AppWhereItGoes: "Where it goes" on the check page, changed in place (ARCH-all-screens screen 6, S27). One line per IT domain with the
 * answers that brought it in; pressing an answer opens its question there. A changed answer says what joins and what leaves, with Undo,
 * and a question it opens stands under it. Only the rules of the request type speak here, and the server applies them again at Send.
 * HCI: Feedback (the effect of an answer is seen before an act that cannot be undone), Tolerance (Undo), Recognition (the reason is the
 * person's own answer), Perceptibility (one live region says each change once), no meaning by colour alone.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { density, media, textStyle, visuallyHidden } from '../../theme/density.ts';
import { text } from '../../theme/semantic.ts';
import { AppDisclosure } from '../common/index.ts';
import { AppFold } from '../motion/index.ts';
import { AppAnswerButton, AppAnswerEditor, AppChangeNote } from './AppAnswerInPlace.tsx';
import type { WhereRow } from './checkChange.ts';
import { CheckChangesContext, domainKey, type CheckChanges } from './checkChangesContext.ts';

const useStyles = makeStyles({
  root: { ...textStyle.body, display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  heading: { ...textStyle.heading, margin: 0, outlineStyle: 'none' },
  text: { margin: 0 },
  muted: { ...textStyle.small, color: text.muted, margin: 0 },
  live: { ...visuallyHidden },
  open: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  row: {
    display: 'grid',
    gridTemplateColumns: `${density.width.term} minmax(0, 1fr)`,
    columnGap: density.gap.section,
    paddingTop: density.gap.inline,
    paddingBottom: density.gap.inline,
    borderBottomWidth: tokens.strokeWidthThin,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.colorNeutralStroke2,
    [media.narrow]: { gridTemplateColumns: 'minmax(0, 1fr)' },
  },
  name: { fontWeight: tokens.fontWeightSemibold, lineHeight: density.size.target },
  line: { lineHeight: density.size.target },
});

const domains = (n: number): string => `${n} IT ${n === 1 ? 'domain' : 'domains'}`;

function DomainLine({ row, changes }: { row: WhereRow; changes: CheckChanges }) {
  const styles = useStyles();
  return (
    <div role="listitem" className={styles.row}>
      <div className={styles.name}>{row.label}</div>
      <div>
        {row.answers.map((a) => {
          const key = domainKey(row.domain, a.questionId);
          return (
            <div key={a.questionId}>
              <div className={styles.line}>
                {`${a.label}: `}
                <AppAnswerButton changeKey={key} questionId={a.questionId} label={a.label} answer={a.answer} />
              </div>
              {changes.editing?.key === key ? <AppAnswerEditor label={a.label} /> : null}
            </div>
          );
        })}
        {row.others !== undefined ? <div className={styles.line}>{`Because of the ${row.others} others`}</div> : null}
      </div>
    </div>
  );
}

/** One domain's place in the list. It opens when the domain joins and closes when it leaves (moment 5), showing its last words as it goes. */
function DomainPlace({ row, changes }: { row: WhereRow | undefined; changes: CheckChanges }) {
  const [shown, setShown] = useState(row);
  if (row && row !== shown) setShown(row);
  const seen = row ?? shown;
  const inside = useRef<HTMLDivElement>(null);
  // A line that is there from the start has no movement. In development React mounts twice, and the second time Fluent's finished
  // animation would stay and hold the line at its first height, hiding the question that opens in it.
  useLayoutEffect(() => {
    inside.current?.parentElement?.getAnimations?.().forEach((a) => a.cancel());
  }, []);
  return (
    <AppFold open={row !== undefined} moment="line">
      {seen ? (
        <div ref={inside} inert={row === undefined}>
          <DomainLine row={seen} changes={changes} />
        </div>
      ) : null}
    </AppFold>
  );
}

function LeftOver({ changes }: { changes: CheckChanges }) {
  const styles = useStyles();
  const n = changes.unanswered.filter((m) => changes.left.includes(m.questionId)).length;
  return (
    <div className={styles.open} data-in-place="">
      <p className={styles.text}>{n === 0 ? 'Nothing is missing here.' : `${n} ${n === 1 ? 'question still needs' : 'questions still need'} an answer.`}</p>
      {changes.left.map((id) => (
        <div key={id}>{changes.renderQuestion(id)}</div>
      ))}
    </div>
  );
}

export function AppWhereItGoes() {
  const changes = useContext(CheckChangesContext);
  return changes ? <Where changes={changes} /> : null;
}

function Where({ changes }: { changes: CheckChanges }) {
  const styles = useStyles();
  const uid = useId();
  const { rows, where, last, editing, left, reset, setHeading } = changes;
  const { summary, domainCount } = where;
  const notNeeded = summary.notNeeded.filter((n) => !rows.some((r) => r.domain === n.domain));
  const unsure = [...summary.needed, ...summary.toCheck].some((l) => l.evidence.some((e) => e.answer === 'Unsure'));
  useEffect(() => reset, [reset]);

  return (
    <section aria-labelledby={`${uid}-title`} className={styles.root}>
      <h2 id={`${uid}-title`} ref={setHeading} tabIndex={-1} className={styles.heading}>
        Where it goes
      </h2>
      <div role="status" className={styles.live}>
        {last?.words ?? ''}
      </div>
      {last !== undefined && last.questionId !== editing?.questionId ? <AppChangeNote /> : null}
      {left.length > 0 ? <LeftOver changes={changes} /> : null}
      {domainCount === undefined ? (
        <p className={styles.text}>Answer the questions that are still missing to see where your request will go.</p>
      ) : domainCount > 0 ? (
        <p className={styles.text}>{`Based on your answers, this request needs review by ${domains(domainCount)}. Each one works on its part at the same time.`}</p>
      ) : (
        <p className={styles.text}>
          Based on your answers, no additional IT domain review is needed. Your request goes to the intake coordinator, who will tell you how it will be handled.
        </p>
      )}
      {/* Every domain of the definition keeps its place, so a line opens and closes where it belongs and the open one never moves. */}
      <div {...(rows.length > 0 ? { role: 'list', 'aria-label': 'IT domains it goes to' } : {})}>
        {where.order.map((d) => (
          <DomainPlace key={d} row={rows.find((r) => r.domain === d)} changes={changes} />
        ))}
      </div>
      {summary.waiting.length > 0 ? (
        <p
          className={styles.muted}
        >{`We cannot show ${domains(summary.waiting.length)} yet. Answer what is missing and ${summary.waiting.length === 1 ? 'it' : 'they'} will appear here.`}</p>
      ) : null}
      {notNeeded.length > 0 ? (
        <AppDisclosure quiet plain moves title="Not needed" count={notNeeded.length}>
          <p className={styles.text}>{notNeeded.map((n) => n.label).join(', ')}</p>
        </AppDisclosure>
      ) : null}
      {unsure ? <p className={styles.muted}>If you know an answer, choosing Yes or No sends your request to fewer people, so it moves faster.</p> : null}
    </section>
  );
}
