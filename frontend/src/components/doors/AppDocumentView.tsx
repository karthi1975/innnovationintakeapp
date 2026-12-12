/**
 * AppDocumentView: a produced document on screen (`DocumentModel`). The preview and an issued version use this
 * one component, so what is previewed is what is issued (HCI Gulf of evaluation). An empty section says
 * "Not answered yet" and what it needs.
 */
import { makeStyles, tokens } from '@fluentui/react-components';
import type { DocBlock, DocumentModel } from '@intake/shared/engine/doors/index';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { border, pad, radius } from '../common/styles.ts';

export const NOT_ANSWERED_YET = 'Not answered yet';

const useStyles = makeStyles({
  root: {
    ...textStyle.body,
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: brand.white,
    minWidth: 0,
  },
  title: { ...textStyle.pageTitle, margin: 0 },
  group: { margin: 0, color: brand.slateGray, ...textStyle.small },
  section: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
  },
  heading: { margin: 0, ...textStyle.labelDense },
  text: { margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  muted: { margin: 0, color: brand.slateGray },
  list: { margin: 0 },
  table: { borderCollapse: 'collapse', width: '100%' },
  cell: {
    textAlign: 'left',
    verticalAlign: 'top',
    ...border(brand.saltFlat),
    ...pad(density.gap.tight, density.gap.inline),
  },
});

function Block({ block }: { block: DocBlock }) {
  const styles = useStyles();
  const label = block.label ? <p className={styles.muted}>{block.label}</p> : null;
  if (block.kind === 'text')
    return (
      <>
        {label}
        <p className={styles.text}>{block.text}</p>
      </>
    );
  if (block.kind === 'list')
    return (
      <>
        {label}
        <ul className={styles.list}>
          {block.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      </>
    );
  return (
    <>
      {label}
      <table className={styles.table}>
        <thead>
          <tr>
            {block.columns.map((c) => (
              <th key={c} scope="col" className={styles.cell}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={styles.cell}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

export function AppDocumentView({ model, label }: { model: DocumentModel; label: string }) {
  const styles = useStyles();
  return (
    <article className={styles.root} aria-label={label}>
      <h4 className={styles.title}>{model.title}</h4>
      {model.sections.map((s, i) => {
        const showGroup = s.group !== undefined && s.group !== model.sections[i - 1]?.group;
        return (
          <div key={s.id} className={styles.section}>
            {showGroup ? <p className={styles.group}>{s.group}</p> : null}
            <h5 className={styles.heading}>{s.heading}</h5>
            {s.empty ? (
              <>
                <p className={styles.text}>{NOT_ANSWERED_YET}</p>
                {s.guidance ? <p className={styles.muted}>{s.guidance}</p> : null}
              </>
            ) : (
              s.blocks.map((b, i) => <Block key={i} block={b} />)
            )}
          </div>
        );
      })}
    </article>
  );
}
