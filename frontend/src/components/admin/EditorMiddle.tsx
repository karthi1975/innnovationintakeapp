/**
 * EditorMiddle: the middle pane. It shows the form of the chosen item; Publish… and Version history open here in its place. The form is only hidden
 * then, never taken down, so nothing typed in it is lost; so is a publish step that was left for another item.
 */
import { makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { brand } from '../../theme/colors.ts';
import { density } from '../../theme/density.ts';
import { ScrollPane } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { PanelInSheet } from '../reviewer/AppPanel.tsx';

export type MiddleView = 'form' | 'publish' | 'versions';

const useStyles = makeStyles({
  sheet: {
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusLarge),
    backgroundColor: brand.white,
    overflow: 'hidden',
  },
  pad: { ...pad(density.pad.cardV, density.pad.cardH) },
  away: { display: 'none' },
});

export interface EditorMiddleProps {
  view: MiddleView;
  /** The item in the form. Another one starts at its top. */
  itemKey: string;
  form: ReactNode;
  /** The publish step, while one is under way. */
  step: ReactNode;
  versions: ReactNode;
  paneRef: RefObject<HTMLDivElement | null>;
  className?: string | undefined;
}

export function EditorMiddle({ view, itemKey, form, step, versions, paneRef, className }: EditorMiddleProps) {
  const styles = useStyles();
  const other = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (view === 'form') return;
    const heading = other.current?.querySelector<HTMLElement>(`[data-view="${view}"] h2`);
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }, [view]);
  return (
    <ScrollPane label="Editor" role="region" place={view} topOf={itemKey} paneRef={paneRef} className={mergeClasses(styles.sheet, className)}>
      <div className={mergeClasses(view !== 'form' && styles.away)}>
        <PanelInSheet.Provider value={true}>{form}</PanelInSheet.Provider>
      </div>
      <div ref={other}>
        {step ? (
          <div data-view="publish" className={mergeClasses(styles.pad, view !== 'publish' && styles.away)}>
            {step}
          </div>
        ) : null}
        {view === 'versions' ? <div data-view="versions">{versions}</div> : null}
      </div>
    </ScrollPane>
  );
}
