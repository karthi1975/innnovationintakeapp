/** NoDraft: a request type with no open draft says so and offers to start one. */
import { Text, makeStyles } from '@fluentui/react-components';
import type { AdminTypeSummary } from '@intake/shared/api/admin';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { AppPanel } from '../../components/reviewer/index.ts';
import { useOpenDraft } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field },
  title: { ...textStyle.pageTitle },
});

export function NoDraft({ type, typeId }: { type: AdminTypeSummary | undefined; typeId: string }) {
  const styles = useStyles();
  const open = useOpenDraft(typeId);
  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {type?.label ?? 'Request type'}
      </Text>
      <AppPanel title="No draft is open" prominent>
        <p>
          {type?.publishedVersion
            ? `Start a draft from version ${type.publishedVersion} to change its questions, rules and pages.`
            : 'This request type has nothing in it yet. Start a draft to add questions.'}{' '}
          Nothing changes for anyone until you publish.
        </p>
        {open.isError ? (
          <div role="alert">
            <AppMessageBar intent="error" title="The draft was not opened.">
              {toApiFailure(open.error).message}
            </AppMessageBar>
          </div>
        ) : null}
        <div>
          <AppButton variant="primary" disabledFocusable={open.isPending} onClick={() => open.mutate()}>
            Start a draft
          </AppButton>
        </div>
      </AppPanel>
    </div>
  );
}
