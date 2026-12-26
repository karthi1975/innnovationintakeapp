/**
 * NewTypeForm: a name, an id made from it, and a code of 2 to 4 letters. The code rule is said before the box is filled. A refusal is written
 * beside the box it is about. When the answer to "Create" is lost it is not known whether the type was made: the form says so, keeps the words,
 * and Reload reads the list again (a type that is there then closes the form).
 */
import { Field, Input, makeStyles } from '@fluentui/react-components';
import type { AdminTypeSummary } from '@intake/shared/api/admin';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { slug } from '../../components/admin/conditionModel.ts';
import { isAnswerLost, LostNotice, useReadAgain } from '../../components/reviewer/index.ts';
import { AppPanel } from '../../components/reviewer/index.ts';
import { ADMIN_TYPES_KEY, useCreateType } from '../../hooks/queries/useAdmin.ts';
import { toApiFailure } from '../../services/submissionService.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, maxWidth: density.width.form },
  actions: { display: 'flex', flexWrap: 'wrap', columnGap: density.gap.inline, rowGap: density.gap.tight },
  muted: { color: brand.slateGray, ...textStyle.small, display: 'block' },
});

const CODE_RULE = '2 to 4 letters. Used in reference numbers such as INN-2026-0001. It cannot be changed after the first request of this type is sent.';

export function NewTypeForm({ onDone, taken }: { onDone: (label: string) => void; taken: readonly AdminTypeSummary[] }) {
  const styles = useStyles();
  const create = useCreateType();
  const qc = useQueryClient();
  const again = useReadAgain();
  const [lost, setLost] = useState(false);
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
    setLost(false);
    if (Object.keys(next).length > 0) return;
    create.mutate(
      { id, label: label.trim(), description: description.trim(), referencePrefix: code.toUpperCase() },
      {
        onSuccess: (t) => onDone(t.label),
        onError: (error) => {
          if (isAnswerLost(error)) {
            setLost(true);
            return;
          }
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
        {lost ? (
          <LostNotice
            state={again.state}
            onReload={() =>
              void again.run().then((ok) => {
                if (!ok) return;
                setLost(false);
                // The type is in the list now: it was made. Otherwise nothing was, and the words stay for another try.
                const made = qc.getQueryData<{ items: AdminTypeSummary[] }>(ADMIN_TYPES_KEY)?.items.find((t) => t.id === id);
                if (made) onDone(made.label);
              })
            }
          />
        ) : null}
        {failure ? (
          <div role="alert">
            <AppMessageBar intent="error" title="The request type was not created.">
              {failure}
            </AppMessageBar>
          </div>
        ) : null}
        <div className={styles.actions}>
          <AppButton type="submit" variant="secondary" disabledFocusable={create.isPending || lost}>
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
