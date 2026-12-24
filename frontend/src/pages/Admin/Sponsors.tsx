/**
 * Approved sponsors (`/admin/sponsors`, administrators only): the list submitters pick their sponsor from. Add and
 * edit with one form, make a sponsor inactive instead of deleting (nothing is ever deleted), see who changed what, and
 * set who submitters contact to add a sponsor (ARCH-approved-sponsors 3.9). The server checks the admin role on every
 * call; `AdminOnly` in the route refuses everyone else before anything is read.
 *
 * HCI: Perceptibility (status in words, who and when), Feedback (errors beside the box, a polite done message),
 * Constraints (no delete), Tolerance (deactivating is reversible, so no confirmation, and the message says the
 * effect), Consistency (the same table and form pattern as Request types).
 */
import { Field, Input, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { AdminSponsorDto } from '@intake/shared/api/sponsors';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AppBadge, AppButton, AppMessageBar, AppRadioGroup } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { IntakeContactPanel } from '../../components/admin/sponsors/IntakeContactPanel.tsx';
import { SponsorForm, formatDay } from '../../components/admin/sponsors/SponsorForm.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { ADMIN_SPONSORS_QUERY_KEY, useAdminSponsors } from '../../hooks/queries/useSponsors.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  intro: { ...textStyle.body, margin: 0, maxWidth: density.width.measure },
  find: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: density.gap.section, rowGap: density.gap.field },
  scroller: { overflowX: 'auto', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  table: { width: '100%', borderCollapse: 'collapse', ...textStyle.body },
  caption: { ...visuallyHidden },
  th: { textAlign: 'left', ...textStyle.small, fontWeight: tokens.fontWeightSemibold, color: brand.slateGray, ...pad(density.pad.rowV, density.pad.rowH), borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, whiteSpace: 'nowrap' },
  td: { ...pad(density.gap.tight, density.pad.rowH), minHeight: density.size.row, boxSizing: 'border-box', borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, verticalAlign: 'middle' },
  strong: { fontWeight: tokens.fontWeightSemibold },
  badges: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.tight, rowGap: density.gap.tight },
  message: { ...textStyle.body, margin: 0 },
});

type Show = 'all' | 'active' | 'inactive';
const SHOW = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
] as const;

/** Which form is open: a new sponsor, or the one with this id. */
type Editing = { kind: 'new' } | { kind: 'edit'; id: string } | null;

function matches(s: AdminSponsorDto, text: string): boolean {
  const t = text.trim().toLowerCase();
  return t === '' || [s.name, s.title, s.department, s.email].some((x) => x.toLowerCase().includes(t));
}

export function Sponsors() {
  const styles = useStyles();
  usePageTitle('Approved sponsors');
  const qc = useQueryClient();
  const list = useAdminSponsors();
  const [text, setText] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [editing, setEditing] = useState<Editing>(null);
  const [done, setDone] = useState('');
  const [conflict, setConflict] = useState(false);
  const items = list.data?.items ?? [];
  const shown = items.filter((s) => (show === 'all' || (show === 'active') === s.active) && matches(s, text));
  const being = editing?.kind === 'edit' ? items.find((s) => s.id === editing.id) : undefined;

  const empty = (): string => {
    if (text.trim() !== '') return `No sponsors match “${text.trim()}”.`;
    return show === 'inactive' ? 'No inactive sponsors.' : 'No active sponsors.';
  };

  return (
    <div className={styles.page}>
      <div className={styles.top}>
        <Text as="h1" className={styles.title}>
          Approved sponsors
        </Text>
        {editing === null ? (
          <AppButton
            variant="primary"
            onClick={() => {
              setEditing({ kind: 'new' });
              setDone('');
              setConflict(false);
            }}
          >
            Add a sponsor
          </AppButton>
        ) : null}
      </div>
      <p className={styles.intro}>Submitters choose their sponsor from this list. Only active sponsors can be chosen. Inactive sponsors stay on requests that already name them.</p>

      <div role="status" aria-live="polite" className={styles.message}>
        {done}
      </div>
      {conflict ? (
        <div role="alert">
          <AppMessageBar intent="warning" title="Someone else changed this sponsor since you opened it.">
            Their version is shown beside your words, which are kept. Save sponsor replaces theirs with yours.
          </AppMessageBar>
        </div>
      ) : null}

      {editing?.kind === 'new' ? (
        <SponsorForm
          key="new"
          sponsor={null}
          others={items}
          onCancel={() => setEditing(null)}
          onConflict={() => undefined}
          onDone={(m) => {
            setEditing(null);
            setDone(m);
          }}
        />
      ) : null}
      {being ? (
        <SponsorForm
          key={being.id}
          sponsor={being}
          others={items}
          onCancel={() => {
            setEditing(null);
            setConflict(false);
          }}
          onConflict={() => {
            setConflict(true);
            void qc.invalidateQueries({ queryKey: ADMIN_SPONSORS_QUERY_KEY });
          }}
          onDone={(m) => {
            setEditing(null);
            setConflict(false);
            setDone(m);
          }}
        />
      ) : null}

      {list.isPending ? <Spinner size="tiny" label="Loading the sponsors…" labelPosition="after" /> : null}
      {list.isError ? (
        <div role="alert">
          <AppMessageBar intent="error" title="We could not load the sponsors.">
            {toApiFailure(list.error).message}{' '}
            <AppButton variant="secondary" onClick={() => void list.refetch()}>
              Try again
            </AppButton>
          </AppMessageBar>
        </div>
      ) : null}

      {list.isSuccess && items.length === 0 ? <p className={styles.message}>No sponsors yet. Submitters cannot send a request until at least one sponsor is added.</p> : null}

      {list.isSuccess && items.length > 0 ? (
        <>
          <div className={styles.find}>
            <Field label="Find a sponsor">
              <Input value={text} onChange={(_, d) => setText(d.value)} autoComplete="off" />
            </Field>
            <AppRadioGroup layout="horizontal" label="Show" options={SHOW} value={show} onChange={(v) => setShow(v as Show)} />
          </div>
          {shown.length === 0 ? (
            <p className={styles.message}>{empty()}</p>
          ) : (
            <div className={styles.scroller}>
              <table className={styles.table}>
                <caption className={styles.caption}>Approved sponsors</caption>
                <thead>
                  <tr>
                    {['Name', 'Title', 'Department', 'Work email', 'Status', 'Last changed'].map((h) => (
                      <th key={h} scope="col" className={styles.th}>
                        {h}
                      </th>
                    ))}
                    <th scope="col" className={styles.th}>
                      <span className={styles.caption}>Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((s) => (
                    <tr key={s.id}>
                      <td className={styles.td}>
                        <span className={styles.strong}>{s.name}</span>
                      </td>
                      <td className={styles.td}>{s.title}</td>
                      <td className={styles.td}>{s.department}</td>
                      <td className={styles.td}>{s.email}</td>
                      <td className={styles.td}>
                        <span className={styles.badges}>
                          <AppBadge variant={s.active ? 'success' : 'neutral'}>{s.active ? 'Active' : 'Inactive'}</AppBadge>
                          {s.sample ? (
                            <AppBadge variant="info" title="Made-up sample data for local testing.">
                              Sample
                            </AppBadge>
                          ) : null}
                        </span>
                      </td>
                      <td className={styles.td}>{`${formatDay(s.updatedAt)} by ${s.updatedByName}`}</td>
                      <td className={styles.td}>
                        <AppButton
                          variant="secondary"
                          aria-label={`Edit ${s.name}`}
                          onClick={() => {
                            setEditing({ kind: 'edit', id: s.id });
                            setDone('');
                            setConflict(false);
                          }}
                        >
                          Edit
                        </AppButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}

      {list.isSuccess ? <IntakeContactPanel contact={list.data.contact} version={list.data.contactVersion} /> : null}
    </div>
  );
}
