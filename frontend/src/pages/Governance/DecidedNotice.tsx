/**
 * DecidedNotice: said when the page was open in governance and the request turned out to be decided without this page's own confirmed
 * record. The history decides what is said: this person recorded it (here or in another tab), another person did, or it is not known.
 * Nothing is said while the history or the signed-in person is still loading, so the text never flips.
 */
import { AppMessageBar } from '../../components/common/index.ts';
import { useMe } from '../../hooks/queries/useMe.ts';
import { useRecorder } from './useWhoRecorded.ts';

const COLLEAGUE = 'Someone else recorded a decision while this page was open. Any choices you had made here were not recorded.';
const UNKNOWN = 'A decision was recorded while this page was open. Any choices you had made here were not recorded.';

export function DecidedNotice({ id, attempted }: { id: string; attempted: boolean }) {
  const me = useMe();
  const recorder = useRecorder(id, true);
  if (recorder.state === 'loading' || me.isPending) return null;
  const mine = recorder.state === 'known' && me.data !== undefined && recorder.who.oid === me.data.oid;
  const other = recorder.state === 'known' && me.data !== undefined && recorder.who.oid !== me.data.oid;
  const title = mine ? 'The decision was recorded.' : other ? COLLEAGUE : attempted ? 'A decision was recorded.' : UNKNOWN;
  return (
    <div role="status">
      <AppMessageBar intent={mine ? 'success' : 'info'} title={title} />
    </div>
  );
}
