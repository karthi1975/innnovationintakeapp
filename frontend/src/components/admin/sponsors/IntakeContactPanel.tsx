/**
 * IntakeContactPanel: who submitters contact to add a sponsor (ARCH-approved-sponsors 3.9). It ships empty: unset says
 * so in words and what submitters are told instead. Two boxes, "Save contact" and "Remove contact" (not available,
 * with the reason beside it, while there is nothing to remove). The version travels with every write.
 */
import { Field, Input, makeStyles } from '@fluentui/react-components';
import type { Contact } from '@intake/shared/definitions/doors';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { ADMIN_SPONSORS_QUERY_KEY, usePutIntakeContact } from '../../../hooks/queries/useSponsors.ts';
import { toApiFailure } from '../../../services/submissionService.ts';
import { brand } from '../../../theme/colors.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { AppButton, AppMessageBar } from '../../common/index.ts';
import { AppPanel } from '../../reviewer/index.ts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_ERROR = 'Enter a name or team.';
const EMAIL_ERROR = 'Enter an email address, for example intake@example.org.';
const TOO_LONG = 'Use 120 characters or fewer.';

const useStyles = makeStyles({
  form: { display: 'flex', flexDirection: 'column', rowGap: density.gap.field, maxWidth: density.width.form },
  actions: { display: 'flex', columnGap: density.gap.inline },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  body: { ...textStyle.body, margin: 0 },
});

export interface IntakeContactPanelProps {
  contact: Contact | null;
  /** 0 = never set. Sent back as `expectedVersion`. */
  version: number;
}

export function IntakeContactPanel({ contact, version }: IntakeContactPanelProps) {
  const styles = useStyles();
  const qc = useQueryClient();
  const put = usePutIntakeContact();
  const reasonId = useId();
  const [name, setName] = useState(contact?.name ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [done, setDone] = useState('');
  const [failure, setFailure] = useState<{ title: string; text: string; intent: 'error' | 'warning' } | null>(null);

  // The saved contact changed (this save, a removal, or another administrator's): show what is saved now.
  const [seenVersion, setSeenVersion] = useState(version);
  if (seenVersion !== version) {
    setSeenVersion(version);
    setName(contact?.name ?? '');
    setEmail(contact?.email ?? '');
  }

  const send = (next: Contact | null, said: string): void => {
    setFailure(null);
    put.mutate(
      { contact: next, expectedVersion: version },
      {
        onSuccess: () => {
          setErrors({});
          setDone(said);
        },
        onError: (error) => {
          const f = toApiFailure(error);
          setDone('');
          if (f.code === 'CONFLICT') {
            void qc.invalidateQueries({ queryKey: ADMIN_SPONSORS_QUERY_KEY });
            setFailure({ intent: 'warning', title: 'Someone else changed this contact since you opened it.', text: 'Their version is shown now. Make your change again.' });
            return;
          }
          const fields = f.error?.fieldErrors ?? {};
          if (fields['name']?.length || fields['email']?.length) {
            setErrors({ ...(fields['name']?.length ? { name: NAME_ERROR } : {}), ...(fields['email']?.length ? { email: EMAIL_ERROR } : {}) });
            return;
          }
          setFailure({ intent: 'error', title: 'The contact was not saved.', text: f.message });
        },
      },
    );
  };

  const save = (): void => {
    if (put.isPending) return;
    const found: { name?: string; email?: string } = {};
    const n = name.trim();
    if (n === '') found.name = NAME_ERROR;
    else if (n.length > 120) found.name = TOO_LONG;
    if (!EMAIL.test(email.trim())) found.email = EMAIL_ERROR;
    setErrors(found);
    setDone('');
    if (Object.keys(found).length > 0) return;
    send({ name: n, email: email.trim() }, 'Contact saved.');
  };

  const v = (k: 'name' | 'email') => (errors[k] ? ({ validationState: 'error', validationMessage: errors[k] } as const) : ({ validationState: 'none' } as const));

  return (
    <AppPanel title="Who submitters contact to add a sponsor" headingLevel={2}>
      {contact === null ? <p className={styles.body}>Not set. Submitters are told to contact the intake team, with no name or email.</p> : null}
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        noValidate
      >
        <Field label="Name or team" required hint="For example, Intake team" {...v('name')}>
          <Input value={name} onChange={(_, d) => setName(d.value)} autoComplete="off" />
        </Field>
        <Field label="Email" required {...v('email')}>
          <Input type="email" value={email} onChange={(_, d) => setEmail(d.value)} autoComplete="off" />
        </Field>
        {failure ? (
          <div role="alert">
            <AppMessageBar intent={failure.intent} title={failure.title}>
              {failure.text}
            </AppMessageBar>
          </div>
        ) : null}
        <div className={styles.actions}>
          <AppButton type="submit" variant="primary" disabledFocusable={put.isPending}>
            Save contact
          </AppButton>
          <AppButton
            variant="secondary"
            disabledFocusable={contact === null || put.isPending}
            aria-describedby={contact === null ? reasonId : undefined}
            onClick={contact === null || put.isPending ? undefined : () => send(null, 'Contact removed.')}
          >
            Remove contact
          </AppButton>
        </div>
        {contact === null ? (
          <p id={reasonId} className={styles.note}>
            There is no contact to remove.
          </p>
        ) : null}
      </form>
      <div role="status" aria-live="polite">
        {done}
      </div>
    </AppPanel>
  );
}
