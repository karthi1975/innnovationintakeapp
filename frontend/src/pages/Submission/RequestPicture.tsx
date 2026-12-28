/**
 * The domain box of the request page (ARCH-all-screens screen 5): the heading with the count, then the picture (`AppRequestLanes`).
 * Each domain's name opens why it was asked, from the requester's own answers. Only what the requester may read.
 */
import { Text, makeStyles } from '@fluentui/react-components';
import type { SubmitterView } from '@intake/shared/policy/project';
import { AppDomainName } from '../../components/domainFacts/index.ts';
import { AppRequestLanes, domainProgressHeading, domainsAtWork, type DomainProgressRow } from '../../components/submission/index.ts';
import { density, visuallyHidden } from '../../theme/density.ts';
import { factsOf } from './requestFacts.ts';
import type { DomainDeciders } from '@intake/shared/engine/routing/index';

const useStyles = makeStyles({
  region: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  heading: { ...visuallyHidden },
});

export interface RequestPictureProps {
  view: SubmitterView;
  rows: readonly DomainProgressRow[];
  total: number;
  signed: number;
  deciders: readonly DomainDeciders[];
  sentOn: string | undefined;
}

export function RequestPicture({ view, rows, total, signed, deciders, sentOn }: RequestPictureProps) {
  const styles = useStyles();
  return (
    <section aria-labelledby="domain-progress-heading" className={styles.region}>
      <Text as="h2" id="domain-progress-heading" className={styles.heading}>
        {domainProgressHeading(total, signed, domainsAtWork(view.domainWork, view.domainReviews))}
      </Text>
      <AppRequestLanes rows={rows} stageId={view.stage.id} sentOn={sentOn} renderName={(row) => <AppDomainName facts={factsOf(row, view, deciders, new Date())} />} />
    </section>
  );
}
