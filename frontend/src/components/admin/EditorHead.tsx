/**
 * EditorHead: the compact head of the editor. Left: the request type, where the draft stands and the save line. Right: Version history, Discard draft…
 * and the one main button, Publish…, which gives way to the step it opens. Under them one quiet line: what publishing changes, and why it cannot be done
 * now. Where the window has no room for the third pane, the button that opens it is on that line, with what the checks found.
 *
 * Publishing is impossible while an edit is not saved, failed, or in conflict, and while errors are open or nothing changed, with the reason in words.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { brand } from '../../theme/colors.ts';
import { density, media, textStyle } from '../../theme/density.ts';
import { AppButton } from '../common/index.ts';

const useStyles = makeStyles({
  root: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.tight,
    flexShrink: 0,
  },
  row: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: density.gap.section,
    rowGap: density.gap.tight,
  },
  words: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    columnGap: density.gap.section,
    minWidth: 0,
  },
  title: { ...textStyle.pageTitle },
  sub: { ...textStyle.body, margin: 0, color: brand.slateGray },
  actions: {
    flexBasis: '100%',
    [media.workspace]: { flexBasis: 'auto' },
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: density.gap.inline,
    rowGap: density.gap.tight,
  },
  // The two stay on one line, a line of their own where all three may not fit: it stays when Publish… goes, so nothing comes to the pointer.
  pair: { display: 'flex', columnGap: density.gap.inline, [media.narrow]: { flexBasis: '100%' } },
  // One column keeps no place: the buttons there have a line of their own and start at its left, so none of them moves.
  slot: { display: 'none', [media.workspace]: { display: 'block', visibility: 'hidden' } },
  // Beside the panes its line is kept while the publish step says the same, so nothing under it moves.
  notes: {
    ...textStyle.small,
    margin: 0,
    color: brand.slateGray,
    [media.workspace]: { minHeight: textStyle.small.lineHeight },
  },
});

export interface EditorHeadProps {
  label: string;
  basedOn: number | null | undefined;
  changes: number;
  errorsCount: number;
  /** The save line (AppSaveStatus, or words when nothing was sent). */
  status: ReactNode;
  /** Why an edit stands in the way of publishing: not saved yet, failed, or in conflict. Null when none. */
  editBlock: string | null;
  /** What the middle pane shows instead of the form. */
  publishOpen: boolean;
  versionsOpen: boolean;
  onPublish: () => void;
  onVersions: () => void;
  onDiscard: () => void;
  /** Discard's question is open. When it is put away, the keyboard goes back to the button. */
  discarding: boolean;
  publishRef: RefObject<HTMLDivElement | null>;
  versionsRef: RefObject<HTMLDivElement | null>;
  /** The button of the third pane, where that pane has no room of its own. */
  side: ReactNode;
}

/** The sentence that says why Publish… cannot be pressed, or null. */
export function publishBlock({ errorsCount, changes, editBlock }: Pick<EditorHeadProps, 'errorsCount' | 'changes' | 'editBlock'>): string | null {
  if (editBlock !== null) return editBlock;
  if (errorsCount > 0) return `Publishing is unavailable while ${errorsCount} ${errorsCount === 1 ? 'error is' : 'errors are'} open. See Checks.`;
  return changes === 0 ? 'There is nothing to publish yet.' : null;
}

export function EditorHead({ label, basedOn, changes, errorsCount, status, editBlock, publishOpen, versionsOpen, onPublish, onVersions, onDiscard, discarding, publishRef, versionsRef, side }: EditorHeadProps) {
  const styles = useStyles();
  const discardRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !discarding) discardRef.current?.querySelector('button')?.focus();
    asked.current = discarding;
  }, [discarding]);
  const block = publishBlock({ errorsCount, changes, editBlock });
  return (
    <div className={styles.root}>
      <div className={styles.row}>
        <div className={styles.words}>
          <Text as="h1" className={styles.title}>
            {label}
          </Text>
          <p className={styles.sub}>
            {basedOn ? `Draft from version ${basedOn}` : 'Draft, nothing published yet'} · {changes} {changes === 1 ? 'change' : 'changes'}
          </p>
          <div>{status}</div>
        </div>
        <div className={styles.actions}>
          <div ref={versionsRef}>
            <AppButton variant="ghost" aria-expanded={versionsOpen} onClick={onVersions}>
              Version history
            </AppButton>
          </div>
          <div className={styles.pair}>
            <div ref={discardRef}>
              <AppButton variant="secondary" onClick={onDiscard}>
                Discard draft…
              </AppButton>
            </div>
            {publishOpen ? (
              // Its place is kept: Discard draft… must not slide under a pointer that just pressed Publish….
              <div aria-hidden="true" className={styles.slot}>
                <AppButton variant="secondary" disabled>
                  Publish…
                </AppButton>
              </div>
            ) : (
              <div ref={publishRef}>
                <AppButton
                  variant="primary"
                  aria-describedby={block ? 'publish-blocked' : undefined}
                  disabledFocusable={block !== null}
                  onClick={block !== null ? undefined : onPublish}
                >
                  Publish…
                </AppButton>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className={styles.row}>
        <p className={styles.notes}>
          {publishOpen ? null : (
            <>
              <span>Changes apply only to requests started after you publish.</span> {block !== null ? <span id="publish-blocked">{block}</span> : null}
            </>
          )}
        </p>
        {side}
      </div>
    </div>
  );
}
