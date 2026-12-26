/**
 * One published version, read only (`/admin/types/:typeId/versions/:version`): who published it and when, the notes,
 * what it changed against the version before (in the same words as the publish dialog), and its questions and pages.
 * There is nothing to edit here and no way to; a published version never changes.
 */
import { Spinner, Text, makeStyles } from '@fluentui/react-components';
import { useParams } from 'react-router';
import { authorWords, countOf, isFromSetup } from '../../components/admin/adminWords.ts';
import { entrySentence } from '../../components/admin/editorModel.ts';
import { AppBadge, AppButton, AppDisclosure, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppPanel } from '../../components/reviewer/index.ts';
import { useAdminTypes, useVersion } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { whenWords } from './VersionHistory.tsx';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.pageTitle },
  list: { margin: 0, paddingLeft: density.pad.cardH, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
});

export function VersionView() {
  const styles = useStyles();
  const { typeId = '', version = '' } = useParams();
  const n = Number(version);
  const types = useAdminTypes();
  const type = types.data?.items.find((t) => t.id === typeId);
  const v = useVersion(typeId, Number.isInteger(n) ? n : undefined);
  usePageTitle(`${type?.label ?? 'Request type'} version ${version}`);

  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {`${type?.label ?? 'Request type'} version ${version}`}
      </Text>
      <div>
        <AppLink to={`/admin/types/${typeId}/versions`}>Back to the version history</AppLink>
      </div>
      {v.isPending && Number.isInteger(n) ? <Spinner size="tiny" label="Loading the version…" labelPosition="after" /> : null}
      {v.isError || !Number.isInteger(n) ? (
        <div role="alert">
          <AppMessageBar intent="error" title={v.isError && toApiFailure(v.error).status === 404 ? 'That version was never published.' : 'We could not load the version.'}>
            {v.isError ? (
              <AppButton variant="secondary" onClick={() => void v.refetch()}>
                Try again
              </AppButton>
            ) : null}
          </AppMessageBar>
        </div>
      ) : null}
      {v.isSuccess ? (
        <>
          <p>
            Read only. {isFromSetup(v.data.publishedBy) ? authorWords(v.data.publishedBy) : `Published by ${v.data.publishedBy}`} on {whenWords(v.data.publishedAt)}. {v.data.isLatest ? <AppBadge variant="success">New requests start on this version</AppBadge> : null}
          </p>
          <p>{v.data.notes === '' ? 'No notes were written.' : `Notes: ${v.data.notes}`}</p>
          <AppPanel title={v.data.diff === null ? 'What this version contains' : `What changed from version ${v.data.version - 1}`}>
            {v.data.diff === null ? (
              <p>This is the first version. Everything in it is new.</p>
            ) : v.data.diff.entries.length === 0 ? (
              <p>Nothing changed.</p>
            ) : (
              <ul className={styles.list}>
                {v.data.diff.entries.map((e) => (
                  <li key={`${e.kind}-${e.id}-${e.parentId ?? ''}-${e.change}`}>{entrySentence(e)}</li>
                ))}
              </ul>
            )}
          </AppPanel>
          <AppPanel title="Questions and pages">
            {v.data.definition.sections.map((s) => {
              const qs = v.data.definition.questions.filter((q) => q.sectionId === s.id);
              return (
                <AppDisclosure key={s.id} title={s.title} count={qs.length}>
                  <ul className={styles.list}>
                    {qs.map((q) => (
                      <li key={q.id}>{q.label}</li>
                    ))}
                  </ul>
                </AppDisclosure>
              );
            })}
            <AppDisclosure title="Pages" count={v.data.definition.views.length}>
              <ul className={styles.list}>
                {v.data.definition.views.map((view) => (
                  <li key={view.id}>
                    {view.title}: {countOf(view.questionIds.length, 'question')}
                  </li>
                ))}
              </ul>
            </AppDisclosure>
          </AppPanel>
        </>
      ) : null}
    </div>
  );
}
