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
import { Field, Input, Spinner, Text, makeStyles } from '@fluentui/react-components';
import type { AdminSponsorDto } from '@intake/shared/api/sponsors';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { AppButton, AppDoneNote, AppMessageBar, AppRadioGroup } from '../../components/common/index.ts';
import { IntakeContactPanel } from '../../components/admin/sponsors/IntakeContactPanel.tsx';
import { SponsorForm } from '../../components/admin/sponsors/SponsorForm.tsx';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { PanelProblem, PageDoubtBanner } from '../../components/reviewer/LostNotice.tsx';
import { ReadAgainProvider } from '../../components/reviewer/ReadAgainProvider.tsx';
import { ADMIN_SPONSORS_QUERY_KEY, SPONSORS_QUERY_KEY, useAdminSponsors } from '../../hooks/queries/useSponsors.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { density, textStyle } from '../../theme/density.ts';
import { SponsorRow } from './SponsorRow.tsx';
import { useSponsorSwitch } from './useSponsorSwitch.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  intro: { ...textStyle.body, margin: 0, maxWidth: density.width.measure },
  find: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: density.gap.section, rowGap: density.gap.field },
  list: { listStyleType: 'none', margin: 0, padding: 0 },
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
  const keys = useMemo(() => [ADMIN_SPONSORS_QUERY_KEY, SPONSORS_QUERY_KEY], []);
  return (
    <ReadAgainProvider keys={keys}>
      <SponsorsPage />
    </ReadAgainProvider>
  );
}

function SponsorsPage() {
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
  const swap = useSponsorSwitch((active) => show === 'all' || (show === 'active') === active);
  const being = editing?.kind === 'edit' ? items.find((s) => s.id === editing.id) : undefined;

  // After "Undo" the line is drawn again: its button takes focus (the Undo button it was pressed from is gone).
  useEffect(() => {
    swap.focusWhenDrawn((id) => {
      const button = document.querySelector<HTMLElement>(`[data-sponsor-switch="${CSS.escape(id)}"]`);
      button?.focus();
      return button !== null;
    });
  });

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
      {swap.note ? (
        <AppDoneNote key={swap.note.id} text={swap.note.text} focus={swap.note.focus} {...(swap.note.undo ? { undo: { label: 'Undo', onUndo: swap.note.undo } } : {})} />
      ) : null}
      {swap.problem ? <PanelProblem problem={swap.problem.text} notDone={swap.problem.notDone} onClear={swap.clearProblem} /> : null}
      <PageDoubtBanner />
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
            swap.clearNote();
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
            swap.clearNote();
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

      {list.isSuccess && items.length === 0 ? <p className={styles.message}>No sponsors yet. Nobody can send a request until one is added.</p> : null}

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
            <ul className={styles.list} aria-label="Approved sponsors">
              {shown.map((s) => (
                <SponsorRow
                  key={s.id}
                  sponsor={s}
                  busy={swap.busy === s.id}
                  onSwitch={() => {
                    setDone('');
                    void swap.flip(s);
                  }}
                  onEdit={() => {
                    setEditing({ kind: 'edit', id: s.id });
                    setDone('');
                    setConflict(false);
                  }}
                />
              ))}
            </ul>
          )}
        </>
      ) : null}

      {list.isSuccess ? <IntakeContactPanel contact={list.data.contact} version={list.data.contactVersion} /> : null}
    </div>
  );
}
