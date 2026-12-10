/**
 * Request types (`/admin`, administrators only): the catalog. Each row has the code, the name, the published
 * version, whether a draft is open and who last changed it, and a way into the editor. "New request type" opens a
 * short form: a name, an id made from it, and a code of 2 to 4 letters. The code is fixed once the type has had its
 * first request (D-50); that is said in words in the list and in the form.
 *
 * HCI: Constraints (code rules said before the box is filled; a locked code is stated, not just disabled),
 * Feedback (a refusal from the server is shown beside the box it is about), Perceptibility (draft state and who),
 * Consistency (one primary action, "New request type", in the same place).
 */
import { Field, Input, Spinner, Text, makeStyles, tokens } from '@fluentui/react-components';
import type { AdminTypeSummary } from '@intake/shared/api/admin';
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { AppBadge, AppButton, AppLink, AppMessageBar } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { usePageTitle } from '../../components/layout/usePageTitle.ts';
import { AppPanel } from '../../components/reviewer/index.ts';
import { ADMIN_DRAFT_KEY, useAdminTypes, useCreateType } from '../../hooks/queries/useAdmin.ts';
import { adminService } from '../../services/adminService.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle, visuallyHidden } from '../../theme/density.ts';
import { slug } from '../../components/admin/conditionModel.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  top: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: density.gap.section, rowGap: density.gap.tight },
  title: { ...textStyle.pageTitle },
  scroller: { overflowX: 'auto', ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), backgroundColor: brand.white },
  table: { width: '100%', borderCollapse: 'collapse', ...textStyle.body },
  caption: { ...visuallyHidden },
  th: { textAlign: 'left', ...textStyle.small, fontWeight: tokens.fontWeightSemibold, color: brand.slateGray, ...pad(density.pad.rowV, density.pad.rowH), borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, whiteSpace: 'nowrap' },
  td: { ...pad(density.gap.tight, density.pad.rowH), minHeight: density.size.row, boxSizing: 'border-box', borderBottomWidth: tokens.strokeWidthThin, borderBottomStyle: 'solid', borderBottomColor: brand.saltFlat, verticalAlign: 'middle' },
  strong: { fontWeight: tokens.fontWeightSemibold },
  muted: { color: brand.slateGray, ...textStyle.small, display: 'block' },
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, maxWidth: density.width.form },
  actions: { display: 'flex', columnGap: density.gap.inline },
});

const CODE_RULE = '2 to 4 letters. Used in reference numbers such as INN-2026-0001. It cannot be changed after the first request of this type is sent.';

function DraftState({ type, by }: { type: AdminTypeSummary; by: string | undefined }) {
  const styles = useStyles();
  if (!type.hasUnpublishedChanges) return <span>No unpublished changes</span>;
  return (
    <span>
      Draft open with unpublished changes
      {by ? <span className={styles.muted}>Last changed by {by}</span> : null}
    </span>
  );
}

function NewTypeForm({ onDone, taken }: { onDone: (label: string) => void; taken: readonly AdminTypeSummary[] }) {
  const styles = useStyles();
  const create = useCreateType();
  const [label, setLabel] = useState('');
  const [id, setId] = useState('');
  const [idEdited, setIdEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);

  const submit = (): void => {
    const next: Record<string, string> = {};
    if (label.trim() === '') next['label'] = 'Give the request type a name.';
    if (!/^[a-z][a-z0-9-]*$/.test(id)) next['id'] = 'Use lower case letters, digits and dashes, starting with a letter.';
    else if (taken.some((t) => t.id === id)) next['id'] = `There is already a request type with the id “${id}”.`;
    if (!/^[A-Za-z]{2,4}$/.test(code)) next['code'] = 'The code must be 2 to 4 letters.';
    else if (taken.some((t) => t.referencePrefix.toUpperCase() === code.toUpperCase())) next['code'] = `The code ${code.toUpperCase()} is already used by another request type.`;
    setErrors(next);
    setFailure(null);
    if (Object.keys(next).length > 0) return;
    create.mutate(
      { id, label: label.trim(), description: description.trim(), referencePrefix: code.toUpperCase() },
      {
        onSuccess: (t) => onDone(t.label),
        onError: (error) => {
          const f = toApiFailure(error);
          const fields = f.error?.fieldErrors ?? {};
          const mapped: Record<string, string> = {};
          if (fields['referencePrefix']?.[0]) mapped['code'] = fields['referencePrefix'][0];
          if (fields['id']?.[0]) mapped['id'] = fields['id'][0];
          if (fields['label']?.[0]) mapped['label'] = fields['label'][0];
          setErrors(mapped);
          if (Object.keys(mapped).length === 0) setFailure(f.message);
        },
      },
    );
  };

  const v = (k: string) => (errors[k] ? ({ validationState: 'error', validationMessage: errors[k] } as const) : ({ validationState: 'none' } as const));
  return (
    <AppPanel title="New request type" headingLevel={2}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
      >
        <Field label="Name" required hint="What a person would call it. Shown on the start page." {...v('label')}>
          <Input
            value={label}
            onChange={(_, d) => {
              setLabel(d.value);
              if (!idEdited) setId(slug(d.value));
            }}
          />
        </Field>
        <Field label="Identifier" required hint="Lower case letters, digits and dashes. Made from the name; it cannot be changed later." {...v('id')}>
          <Input
            value={id}
            onChange={(_, d) => {
              setId(d.value);
              setIdEdited(true);
            }}
          />
        </Field>
        <Field label="One-sentence description" hint="Shown on the start page.">
          <Input value={description} onChange={(_, d) => setDescription(d.value)} />
        </Field>
        <Field label="Reference code" required hint={CODE_RULE} {...v('code')}>
          <Input value={code} maxLength={4} onChange={(_, d) => setCode(d.value)} />
        </Field>
        {failure ? (
          <div role="alert">
            <AppMessageBar intent="error" title="The request type was not created.">
              {failure}
            </AppMessageBar>
          </div>
        ) : null}
        <div className={styles.actions}>
          <AppButton type="submit" variant="secondary" disabledFocusable={create.isPending}>
            Create request type
          </AppButton>
          <AppButton variant="ghost" onClick={() => onDone('')}>
            Cancel
          </AppButton>
        </div>
        <p className={styles.muted}>A new type cannot be started by anyone until a version with at least one question is published.</p>
      </form>
    </AppPanel>
  );
}

export function RequestTypes() {
  const styles = useStyles();
  usePageTitle('Request types');
  const types = useAdminTypes();
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const items = types.data?.items ?? [];
  // Who last changed an open draft: one read per type that has unpublished changes.
  const drafts = useQueries({
    queries: items.filter((t) => t.hasUnpublishedChanges).map((t) => ({ queryKey: ADMIN_DRAFT_KEY(t.id), queryFn: () => adminService.getDraft(t.id), staleTime: 10_000 })),
  });
  const byOf = (id: string): string | undefined => drafts.find((d) => d.data?.typeId === id)?.data?.draft?.updatedBy;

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

      <div role="status" aria-live="polite">
        {created ? <Text>{`“${created}” was created. It cannot be started until a version is published.`}</Text> : null}
      </div>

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
        <div className={styles.scroller}>
          <table className={styles.table}>
            <caption className={styles.caption}>Request types</caption>
            <thead>
              <tr>
                <th scope="col" className={styles.th}>
                  Code
                </th>
                <th scope="col" className={styles.th}>
                  Name
                </th>
                <th scope="col" className={styles.th}>
                  Published version
                </th>
                <th scope="col" className={styles.th}>
                  Draft
                </th>
                <th scope="col" className={styles.th}>
                  <span className={styles.caption}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td className={styles.td}>
                    <span className={styles.strong}>{t.referencePrefix}</span>
                    <span className={styles.muted}>{t.codeLocked ? 'Locked: requests have been sent' : 'Can change until the first request is sent'}</span>
                  </td>
                  <td className={styles.td}>
                    <span className={styles.strong}>{t.label}</span>
                  </td>
                  <td className={styles.td}>{t.publishedVersion === null ? <AppBadge variant="neutral">Not published yet</AppBadge> : `Version ${t.publishedVersion}`}</td>
                  <td className={styles.td}>
                    <DraftState type={t} by={byOf(t.id)} />
                  </td>
                  <td className={styles.td}>
                    <AppLink to={`/admin/types/${t.id}`} aria-label={`Edit ${t.label}`}>
                      Edit
                    </AppLink>
                    {' · '}
                    <AppLink to={`/admin/types/${t.id}/versions`} aria-label={`Version history of ${t.label}`}>
                      History
                    </AppLink>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
