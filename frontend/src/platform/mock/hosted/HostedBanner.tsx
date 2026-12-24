export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { Text, makeStyles } from '@fluentui/react-components';
import { useQueryClient } from '@tanstack/react-query';
import { AppButton } from '../../../components/common/index.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { brand } from '../../../theme/colors.ts';
import { MockBanner } from '../MockBanner.tsx';
import { usePersonaStore } from '../personaStore.ts';
import { signOut } from './accessApi.ts';
import { forgetSession, useHostedSession } from './sessionStore.ts';
import { HOSTED_WORDS } from './words.ts';

const useStyles = makeStyles({
  who: { display: 'flex', alignItems: 'center', columnGap: density.gap.inline, whiteSpace: 'nowrap' },
  text: { ...textStyle.small, backgroundColor: brand.wasatchSunrise, paddingLeft: density.gap.tight, paddingRight: density.gap.tight },
  button: { ...textStyle.small, minHeight: density.size.target, paddingTop: 0, paddingBottom: 0 },
});

/** The same band as the local banner with the test-site words; no gallery or test-controls links. Shown on every hosted page, sign-in included. */
export function HostedBanner() {
  const styles = useStyles();
  const phase = useHostedSession((s) => s.phase);
  const username = useHostedSession((s) => s.username);
  const queryClient = useQueryClient();
  const out = async () => {
    useHostedSession.setState({ leaving: true });
    try {
      await signOut();
    } catch (error) {
      useHostedSession.setState({ leaving: false });
      throw error;
    }
    // The next person at this browser starts from nothing: no chosen person, no cached lists.
    usePersonaStore.getState().clear();
    queryClient.clear();
    forgetSession();
    useHostedSession.getState().setSignedOut(false);
  };
  const extra =
    phase === 'signedIn' && username ? (
      <div className={styles.who}>
        <Text className={styles.text}>{`Signed in as ${username}`}</Text>
        <AppButton size="small" className={styles.button} onClick={() => void out()}>
          {HOSTED_WORDS.signOut}
        </AppButton>
      </div>
    ) : null;
  return <MockBanner label={HOSTED_WORDS.label} message={HOSTED_WORDS.message} regionLabel={HOSTED_WORDS.regionLabel} showLocalLinks={false} extra={extra} compact showPerson={phase === 'signedIn'} />;
}
