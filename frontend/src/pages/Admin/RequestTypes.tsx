/**
 * Request types (`/admin`, administrators only): the catalog, one calm line per type: its name and code, the published version,
 * the changes in its draft and who last changed it, and a way into the editor. "New request type" opens a
 * short form: a name, an id made from it, and a code of 2 to 4 letters. The code is fixed once the type has had its
 * first request (D-50); that is said in words in the list and in the form.
 *
 * HCI: Constraints (code rules said before the box is filled; a locked code is stated, not just disabled),
 * Feedback (a refusal from the server is shown beside the box it is about), Perceptibility (draft state and who),
 * Consistency (one primary action, "New request type", in the same place).
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import { useMemo, useState } from 'react';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { PageDoubtBanner } from '../../components/reviewer/LostNotice.tsx';
import { ReadAgainProvider } from '../../components/reviewer/ReadAgainProvider.tsx';
import { ADMIN_TYPES_KEY, useAdminTypes } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { NewTypeForm } from './NewTypeForm.tsx';
import { TypeRow } from './TypeRow.tsx';
import { useTypeDrafts } from './useTypeDrafts.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  count: { ...textStyle.body, margin: 0 },
  list: { listStyleType: 'none', margin: 0, padding: 0 },
});

export function RequestTypes() {
  const keys = useMemo(() => [ADMIN_TYPES_KEY], []);
  return (
    <ReadAgainProvider keys={keys}>
      <RequestTypesPage />
    </ReadAgainProvider>
  );
}

function RequestTypesPage() {
  const styles = useStyles();
  usePageTitle('Request types');
  const types = useAdminTypes();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const items = types.data?.items ?? [];
  const draftOf = useTypeDrafts(items);

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Text as="h1" className={styles.title}>
          Request types
        </Text>
        <AppButton
          variant="primary"
          aria-expanded={creating}
          onClick={() => {
            setCreating((c) => !c);
            setCreated(null);
          }}
        >
          New request type
        </AppButton>
      </div>
      {types.isSuccess ? <p className={styles.count}>{items.length === 1 ? '1 request type' : `${items.length} request types`}</p> : null}

      <div role="status" aria-live="polite">
        {created ? <Text>{`“${created}” was created. It cannot be started until a version is published.`}</Text> : null}
      </div>
      <PageDoubtBanner />

      {creating ? (
        <NewTypeForm
          taken={items}
          onDone={(label) => {
            setCreating(false);
            setCreated(label || null);
          }}
        />
      ) : null}

      {types.isPending ? <Spinner size="tiny" label="Loading the request types…" labelPosition="after" /> : null}
      {types.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the request types.">
            {toApiFailure(types.error).message}{' '}
            <AppButton variant="secondary" onClick={() => void types.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {types.isSuccess ? (
        <ul className={styles.list} aria-label="Request types">
          {items.map((t) => (
            <TypeRow key={t.id} type={t} by={draftOf(t.id).by} changes={draftOf(t.id).changes} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
