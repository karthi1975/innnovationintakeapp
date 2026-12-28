export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { Field, Input, makeStyles, tokens } from '@fluentui/react-components';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import uhealthLogo from '../../../assets/uhealth-logo.svg';
import { AppButton } from '../../../components/common/index.ts';
import { border, pad, radius } from '../../../components/common/styles.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { action, border as edge, surface, text as ink } from '../../../theme/semantic.ts';
import { signIn } from './accessApi.ts';
import { HOSTED_WORDS, tooManyMessage } from './words.ts';

const useStyles = makeStyles({
  // The page's own tone behind the column, as on every other page, so the white card is the one thing that stands out.
  page: { backgroundColor: surface.page },
  column: {
    ...textStyle.body,
    maxWidth: density.width.side,
    marginLeft: 'auto',
    marginRight: 'auto',
    ...pad(density.gap.page, density.pad.cardH),
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    boxSizing: 'border-box',
    overflowWrap: 'anywhere',
    color: ink.primary,
  },
  // The logo keeps its own shape: the column must not stretch it.
  logo: { height: density.size.logo, width: 'auto', maxWidth: '100%', alignSelf: 'flex-start' },
  product: { ...textStyle.body, margin: 0, color: ink.muted },
  title: { ...textStyle.pageTitle },
  help: { ...textStyle.small, margin: 0, color: ink.muted },
  form: {
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.field,
    ...border(edge.quiet),
    ...radius(tokens.borderRadiusLarge),
    ...pad(density.pad.cardV, density.pad.cardH),
    backgroundColor: surface.card,
  },
  // Words, plus a border: the problem is never carried by colour alone.
  error: {
    ...textStyle.body,
    fontWeight: tokens.fontWeightSemibold,
    ...border(action.main, density.size.rule),
    ...radius(tokens.borderRadiusMedium),
    ...pad(density.pad.rowV, density.pad.rowH),
    color: ink.primary,
    ':focus-visible': { outlineWidth: density.size.ring, outlineStyle: 'solid', outlineColor: ink.primary, outlineOffset: tokens.spacingHorizontalXXS },
  },
  notice: { ...textStyle.body, margin: 0, ...pad(density.pad.rowV, density.pad.rowH), ...border(edge.quiet), ...radius(tokens.borderRadiusMedium), backgroundColor: surface.card },
});

/**
 * The hosted site's sign-in page (D-87): user name and password, a "Sign in" button, Enter submits. Real labels, the
 * problem in an alert that takes focus, and nothing that tells which of the two was wrong. One send at a time. `expired` adds the calm
 * line for a person whose hour ran out. `kept`: the page they were on is still open behind this one with what they typed;
 * the same user signing in again gets it back and saved, so the page says so.
 */
export function SignInPage({ expired, byHour = false, kept = false, onSignedIn }: { expired: boolean; byHour?: boolean; kept?: boolean; onSignedIn: (username: string) => void }) {
  const styles = useStyles();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Set before React draws again, so two sends in the same moment are one.
  const sending = useRef(false);
  const alertRef = useRef<HTMLDivElement>(null);
  // The count makes the same message move focus again on a second try.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    // The page the person was on keeps its title when they come back to it.
    const before = document.title;
    document.title = `${HOSTED_WORDS.titlePrefix}Sign in`;
    return () => {
      document.title = before;
    };
  }, []);
  useEffect(() => {
    if (problem) alertRef.current?.focus();
  }, [problem, tries]);

  const fail = (message: string) => {
    setProblem(message);
    setTries((n) => n + 1);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    const name = username.trim();
    if (!name || !password) return fail(HOSTED_WORDS.blank);
    sending.current = true;
    setBusy(true);
    setProblem(null);
    const result = await signIn(name, password);
    sending.current = false;
    setBusy(false);
    if (result.kind === 'ok') {
      setPassword('');
      return onSignedIn(name);
    }
    setPassword('');
    if (result.kind === 'invalid') return fail(HOSTED_WORDS.wrong);
    if (result.kind === 'tooMany') return fail(tooManyMessage(result.retryAfterSeconds));
    return fail(HOSTED_WORDS.unreachable);
  }

  return (
    <main className={styles.page}>
      <div className={styles.column}>
        <img src={uhealthLogo} alt="University of Utah Health" className={styles.logo} />
        <div>
          <p className={styles.product}>Innovation Intake</p>
          <h1 className={styles.title}>{HOSTED_WORDS.signInHeading}</h1>
        </div>
        {expired ? (
          <p className={styles.notice} role="status">
            {byHour ? HOSTED_WORDS.expired : HOSTED_WORDS.ended}
          </p>
        ) : null}
        {kept ? <p className={styles.notice}>{HOSTED_WORDS.kept}</p> : null}
        <form className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
          {problem ? (
            <div ref={alertRef} role="alert" tabIndex={-1} className={styles.error}>
              {problem}
            </div>
          ) : null}
          <Field label="User name">
            <Input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={(_, d) => setUsername(d.value)} />
          </Field>
          <Field label="Password">
            <Input name="password" type="password" autoComplete="current-password" value={password} onChange={(_, d) => setPassword(d.value)} />
          </Field>
          <AppButton type="submit" variant="primary" disabledFocusable={busy}>
            Sign in
          </AppButton>
        </form>
        <p className={styles.help}>{HOSTED_WORDS.signInHelp}</p>
      </div>
    </main>
  );
}
