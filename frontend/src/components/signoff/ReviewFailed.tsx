/** A failed read on a reviewer or governance page, in words, with Try again and a way back (Learned helplessness). */
import { toApiFailure } from '../../services/submissionService.ts';
import { AppButton, AppLink, AppMessageBar } from '../common/index.ts';

export function ReviewFailed({ what, error, onRetry, backTo, backLabel }: { what: string; error: unknown; onRetry: () => void; backTo: string; backLabel: string }) {
  const f = toApiFailure(error);
  const missing = f.status === 404;
  return (
    <div role="alert">
      <AppMessageBar intent="error" title={missing ? 'We could not find that request.' : `We could not load ${what}.`}>
        {missing ? 'It may have been removed, or the link is not right.' : f.network ? 'We could not reach the server. Check your connection.' : f.message}{' '}
        <AppLink to={backTo}>{backLabel}</AppLink>
        {missing ? null : (
          <>
            {' '}
            <AppButton variant="secondary" onClick={onRetry}>
              Try again
            </AppButton>
          </>
        )}
      </AppMessageBar>
    </div>
  );
}
