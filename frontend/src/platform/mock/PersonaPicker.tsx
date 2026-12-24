export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { AppButton, AppMessageBar } from '../../components/common/index.ts';
import { border, pad, radius } from '../../components/common/styles.ts';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { ROLE_LABEL, type Role } from '../types.ts';
import type { Persona } from './personas.ts';
import { usePersonaStore } from './personaStore.ts';

const ROLES: readonly Role[] = ['submitter', 'ba', 'reviewer', 'admin'];

/** One line per role: what that kind of person can do in the app (shown under the role heading). */
const ROLE_CAN: Record<Role, string> = {
  submitter: 'Sends in ideas, answers questions about them and follows their progress.',
  ba: 'Reads new requests, asks the submitter questions, moves requests along, sends them to governance and records the decision.',
  reviewer: 'Reviews requests that touch their domain and signs off for it.',
  admin: 'Manages request types and questions, and can see and change everything.',
};

/** The server's own words for the people who handle exceptions in the front-door profile: they are intake coordinators, not analysts. */
const isCoordinator = (p: Persona): boolean => p.fromServer === true && /^intake coordinator/i.test(p.hint);
const COORDINATOR_CAN = 'Looks at the exceptions, sends requests to governance and records the decision.';

const PERSON_CAN: Readonly<Record<string, string>> = {
  'sam-ortiz': 'Nursing. Has requests at several stages.',
  'jamie-doe': 'Has one draft idea to finish.',
  'bea-lin': 'Business analyst. Triages new requests, sends them to governance and records the decision.',
  'ana-shah': 'Second analyst, for trying out assigning requests.',
  'ada-park': 'Administrator. Manages request types and questions.',
};

/** One line on what this person can do, from their role and sample data. */
const describe = (p: Persona): string =>
  (p.fromServer ? p.hint : undefined) ?? PERSON_CAN[p.id] ?? (p.role === 'reviewer' ? `Reviews ${p.domains.join(' and ')} requests and signs off for the domain.` : p.hint);

const useStyles = makeStyles({
  page: {
    ...textStyle.body,
    maxWidth: density.width.read,
    marginLeft: 'auto',
    marginRight: 'auto',
    ...pad(density.gap.section, density.pad.cardH),
    display: 'flex',
    flexDirection: 'column',
    rowGap: density.gap.section,
    color: brand.bodyText,
  },
  title: { ...textStyle.pageTitle },
  group: { display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  groupHead: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: density.gap.inline },
  heading: { ...textStyle.heading },
  can: { color: brand.slateGray },
  grid: {
    listStyleType: 'none',
    margin: 0,
    padding: 0,
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fill, minmax(${density.width.card}, 1fr))`,
    gap: density.gap.inline,
  },
  // Each person is one button: one click signs in. Fluent's focus ring is kept.
  person: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    justifyContent: 'center',
    rowGap: 0,
    width: '100%',
    height: 'auto',
    textAlign: 'left',
    ...pad(density.pad.rowV, density.pad.rowH),
    ...border(brand.saltFlat),
    ...radius(tokens.borderRadiusMedium),
    backgroundColor: brand.white,
    color: brand.bodyText,
    letterSpacing: 'normal',
    ':hover': { backgroundColor: brand.white, color: brand.bodyText, borderTopColor: brand.red, borderRightColor: brand.red, borderBottomColor: brand.red, borderLeftColor: brand.red },
  },
  personName: { fontWeight: tokens.fontWeightSemibold },
  personHint: { ...textStyle.small, fontWeight: tokens.fontWeightRegular, color: brand.slateGray },
});

/** Pick-a-person screen. It is explicitly not a sign-in (design 6.8): one click on a person acts as them. */
export function PersonaPicker() {
  const styles = useStyles();
  const select = usePersonaStore((s) => s.select);
  const personas = usePersonaStore((s) => s.personas);
  return (
    <div className={styles.page}>
      <Text as="h1" className={styles.title}>
        Pick who to be
      </Text>
      <AppMessageBar intent="warning" title="This is not a sign-in.">
        Choose a person to act as. No password is asked because these people and requests are made up.
      </AppMessageBar>
      {ROLES.map((role) => {
        const people = personas.filter((p) => p.role === role);
        const headingId = `persona-role-${role}`;
        const coordinators = role === 'ba' && people.length > 0 && people.every(isCoordinator);
        return (
          <section key={role} className={styles.group} aria-labelledby={headingId}>
            <div className={styles.groupHead}>
              <Text as="h2" id={headingId} className={styles.heading}>
                {coordinators ? 'Intake coordinator' : ROLE_LABEL[role]}
              </Text>
              <Text className={styles.can}>{coordinators ? COORDINATOR_CAN : ROLE_CAN[role]}</Text>
            </div>
            <ul className={styles.grid}>
              {people.map((p) => (
                <li key={p.id}>
                  <AppButton
                    className={styles.person}
                    aria-labelledby={`persona-${p.id}-name`}
                    aria-describedby={`persona-${p.id}-hint`}
                    onClick={() => select(p.id)}
                  >
                    <span id={`persona-${p.id}-name`} className={styles.personName}>
                      {p.displayName}
                    </span>
                    <span id={`persona-${p.id}-hint`} className={styles.personHint}>
                      {describe(p)}
                    </span>
                  </AppButton>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
