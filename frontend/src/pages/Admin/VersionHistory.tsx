/**
 * Version history (`/admin/types/:typeId/versions`): every published version, newest first: who, when, the notes
 * and what changed. The list is paged ten at a time. Each version opens read-only. Published versions never change.
 *
 * HCI: Synthesizability (the history of how the definition got here), Distributed cognition (the notes written at
 * publish are kept with the version), Perceptibility (which version new requests start on).
 */
import { Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { VersionSummary } from '@intake/shared/api/admin';
import { useState } from 'react';
import { useParams } from 'react-router';
import { authorWords } from '../../components/admin/adminWords.ts';
import { AppBadge, AppButton, AppLink, AppMessageBar, AppPagination } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { useAdminTypes, useVersions } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';

export const HISTORY_PAGE_SIZE = 10;

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  title: { ...textStyle.pageTitle },
  scroller: { overflowX: 'auto', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  table: { width: '100%', borderCollapse: 'collapse', ...textStyle.body },
  caption: { ...visuallyHidden },
  th: { textAlign: 'left', ...textStyle.small, fontWeight: tokens.fontWeightSemibold, color: brand.slateGray, ...pad(density.pad.rowV, density.pad.rowH), borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, whiteSpace: 'nowrap' },
  td: { ...pad(density.gap.tight, density.pad.rowH), boxSizing: 'border-box', borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, verticalAlign: 'top' },
  links: { display: 'flex', columnGap: density.gap.inline },
});

export const whenWords = (iso: string): string => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('en-US', { month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export const countsWords = (c: VersionSummary['diffCounts']): string => {
  if (!c) return 'Not recorded';
  const parts = [c.added ? `${c.added} added` : '', c.changed ? `${c.changed} changed` : '', c.removed ? `${c.removed} removed` : ''].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'No changes';
};

export function VersionHistory() {
  const styles = useStyles();
  const { typeId = '' } = useParams();
  const types = useAdminTypes();
  const type = types.data?.items.find((t) => t.id === typeId);
  usePageTitle(type ? `Versions of ${type.label}` : 'Versions');
  const versions = useVersions(typeId);
  const [pageIndex, setPageIndex] = useState(0);
  const items = versions.data?.items ?? [];
  const shown = items.slice(pageIndex * HISTORY_PAGE_SIZE, (pageIndex + 1) * HISTORY_PAGE_SIZE);

  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        {`Version history${type ? `: ${type.label}` : ''}`}
      </Text>
      <div>
        <AppLink to={`/admin/types/${typeId}`}>Back to the editor</AppLink>
      </div>
      {versions.isPending ? <Spinner size="tiny" label="Loading the versions…" labelPosition="after" /> : null}
      {versions.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the versions.">
            {toApiFailure(versions.error).message}{' '}
            <AppButton variant="secondary" onClick={() => void versions.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}
      {versions.isSuccess && items.length === 0 ? <p>Nothing has been published yet.</p> : null}
      {versions.isSuccess && items.length > 0 ? (
        <>
          <div className={styles.scroller}>
            <table className={styles.table}>
              <caption className={styles.caption}>Published versions</caption>
              <thead>
                <tr>
                  <th scope="col" className={styles.th}>
                    Version
                  </th>
                  <th scope="col" className={styles.th}>
                    Published
                  </th>
                  <th scope="col" className={styles.th}>
                    By
                  </th>
                  <th scope="col" className={styles.th}>
                    Notes
                  </th>
                  <th scope="col" className={styles.th}>
                    What changed
                  </th>
                  <th scope="col" className={styles.th}>
                    <span className={styles.caption}>Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((v) => (
                  <tr key={v.version}>
                    <td className={styles.td}>
                      Version {v.version} {v.isLatest ? <AppBadge variant="success">Latest</AppBadge> : null}
                    </td>
                    <td className={styles.td}>{whenWords(v.publishedAt)}</td>
                    <td className={styles.td}>{authorWords(v.publishedBy)}</td>
                    <td className={styles.td}>{v.notes === '' ? 'No notes' : v.notes}</td>
                    <td className={styles.td}>{countsWords(v.diffCounts)}</td>
                    <td className={styles.td}>
                      <AppLink to={`/admin/types/${typeId}/versions/${v.version}`} aria-label={`View version ${v.version}`}>
                        View
                      </AppLink>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <AppPagination
            label="Version pages"
            noun="versions"
            pageIndex={pageIndex}
            pageSize={HISTORY_PAGE_SIZE}
            count={shown.length}
            total={items.length}
            hasNext={(pageIndex + 1) * HISTORY_PAGE_SIZE < items.length}
            onPrevious={() => setPageIndex((p) => Math.max(0, p - 1))}
            onNext={() => setPageIndex((p) => p + 1)}
          />
        </>
      ) : null}
    </div>
  );
}
