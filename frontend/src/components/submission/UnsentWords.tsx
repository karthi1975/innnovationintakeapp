/** UnsentWords: the words that did not go with a request that was sent, or were not saved before it moved on, to read and copy, until Done. It shows nothing when there are none. */
import { Label, Textarea, makeStyles } from '@fluentui/react-components';
import { useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { density } from '../../theme/density.ts';
import { AppButton, AppMessageBar } from '../common/index.ts';
import { clearUnsentWords, useUnsentWords } from './unsentWords.ts';

const useStyles = makeStyles({
  word: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, marginTop: density.gap.inline, marginBottom: density.gap.inline },
});

export function UnsentWords({ id }: { id: string }) {
  const styles = useStyles();
  const uid = useId();
  const qc = useQueryClient();
  const kept = useUnsentWords(id);
  if (!kept) return null;
  return (
    <div role="status">
      <AppMessageBar intent="warning" layout="multiline" title={`These words were not ${kept.why}. Copy them if you still need them.`}>
        {kept.words.map((w) => (
          <div key={w.questionId} className={styles.word}>
            <Label htmlFor={`${uid}-${w.questionId}`}>{w.label}</Label>
            <Textarea id={`${uid}-${w.questionId}`} readOnly rows={3} resize="vertical" value={w.text} />
          </div>
        ))}
        <AppButton variant="secondary" onClick={() => clearUnsentWords(qc, id)}>
          Done
        </AppButton>
      </AppMessageBar>
    </div>
  );
}
