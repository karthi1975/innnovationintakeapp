/**
 * AppSendBar: the bottom of the AI page. "Check and send" (the one primary action) and "Save and finish later" sit
 * alone in one container. While questions are missing, Check and send is `aria-disabled` (still focusable, HCI
 * Constraints) and described by the reason, which names each missing question as a button that takes the person to it.
 */
import { makeStyles } from '@fluentui/react-components';
import { Fragment, useId } from 'react';
import { density, textStyle } from '../../theme/density.ts';
import { AppButton, AppInlineButton } from '../common/index.ts';
import { plural } from './format.ts';

export interface SendBarMissing {
  id: string;
  /** Short name of the question. */
  name: string;
  /** Answered but not valid. */
  needsFix?: boolean | undefined;
  /** An AI suggestion for it is waiting to be checked. */
  toCheck?: boolean | undefined;
}

export interface AppSendBarProps {
  missing: readonly SendBarMissing[];
  onCheckAndSend: () => void;
  onSaveLater: () => void;
  /** Take the person to a missing question. */
  onGoTo: (id: string) => void;
}

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.inline },
  // One sentence of plain inline text: the names wrap with it and the comma stays against the name before it.
  reason: { ...textStyle.body },
});

export function AppSendBar({ missing, onCheckAndSend, onSaveLater, onGoTo }: AppSendBarProps) {
  const styles = useStyles();
  const reasonId = useId();
  const blocked = missing.length > 0;
  return (
    <div className={styles.root}>
      <div className={styles.actions}>
        <AppButton variant="primary" disabledFocusable={blocked} aria-describedby={blocked ? reasonId : undefined} onClick={onCheckAndSend}>
          Check and send
        </AppButton>
        <AppButton variant="ghost" onClick={onSaveLater}>
          Save and finish later
        </AppButton>
      </div>
      {blocked ? (
        <div id={reasonId} className={styles.reason}>
          {`Check and send is unavailable until ${plural(missing.length, 'question')} ${missing.length === 1 ? 'is' : 'are'} answered: `}
          {missing.map((m, i) => (
            <Fragment key={m.id}>
              <AppInlineButton onClick={() => onGoTo(m.id)}>{m.needsFix ? `${m.name} (needs a fix)` : m.name}</AppInlineButton>
              {m.toCheck ? ' (suggestion to check)' : ''}
              {i < missing.length - 1 ? ', ' : '.'}
            </Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}
