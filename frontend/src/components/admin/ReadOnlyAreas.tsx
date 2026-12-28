/**
 * Workflow and Rubric, read in plain language. These two areas are not editable in this version: each says so
 * once, in words, at the top, and shows what the definition holds. There is no code box.
 */
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import type { Definition, Requirement, Stage } from '@intake/shared/definitions/types';
import { intakeRoleLabel } from '@intake/shared/policy/roleLabel';
import { brand } from '../../theme/colors.ts';
import { density, textStyle } from '../../theme/density.ts';
import { AppMessageBar } from '../common/index.ts';
import { border, pad, radius } from '../common/styles.ts';
import { describeCondition } from './conditionModel.ts';

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section },
  heading: { ...textStyle.heading },
  list: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  item: { ...border(brand.saltFlat), ...radius(tokens.borderRadiusMedium), ...pad(density.pad.rowV, density.pad.rowH), backgroundColor: brand.white, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight, ...textStyle.body },
  name: { fontWeight: tokens.fontWeightSemibold },
  note: { ...textStyle.small, color: brand.slateGray, margin: 0 },
  inner: { margin: 0, paddingLeft: density.pad.cardH },
});

const STAGE_KIND: Readonly<Record<Stage['kind'], string>> = { draft: 'Being written', active: 'In progress', terminal: 'Finished' };

const roleText = (r: string, def: Definition): string => (r === 'ba' ? `the ${intakeRoleLabel(def).toLowerCase()}` : r === 'admin' ? 'an administrator' : r === 'submitter' ? 'the submitter' : r.startsWith('domain:') ? `the ${r.slice(7)} reviewers` : r);

function requirementText(r: Requirement, def: Definition): string {
  if ('viewComplete' in r) return `“${def.views.find((v) => v.id === r.viewComplete)?.title ?? r.viewComplete}” is complete`;
  if ('routingDetermined' in r) return 'routing is decided';
  if ('minRoutedDomains' in r) return `at least ${r.minRoutedDomains} domain${r.minRoutedDomains === 1 ? ' is' : 's are'} routed`;
  if ('allRoutedSignedOff' in r) return 'every routed domain has signed off';
  if ('noOpenMisrouteFlags' in r) return 'no misroute flag is open';
  if ('followUpsAnswered' in r) return 'follow-up questions are answered';
  return describeCondition(r.condition, { questions: new Map(def.questions.map((q) => [q.id, q] as const)) });
}

export function WorkflowView({ definition: def }: { definition: Definition }) {
  const styles = useStyles();
  const stageName = (id: string): string => def.workflow.stages.find((s) => s.id === id)?.label ?? id;
  return (
    <div className={styles.root}>
      <AppMessageBar intent="info" title="The workflow is shown here to read. It cannot be edited yet." />
      <Text as="h3" className={styles.heading}>
        Stages ({def.workflow.stages.length})
      </Text>
      <ul className={styles.list}>
        {def.workflow.stages.map((s) => (
          <li key={s.id} className={styles.item}>
            <span className={styles.name}>
              {s.label}
              {s.id === def.workflow.initial ? ' (where a request starts)' : ''}
            </span>
            <span>
              {STAGE_KIND[s.kind]}. With {s.owner === 'routedDomains' ? 'the routed domain reviewers' : roleText(s.owner, def)}. {s.queue ? 'It has a work queue.' : ''}
            </span>
            {s.whatHappensNext ? <span className={styles.note}>{s.whatHappensNext}</span> : null}
          </li>
        ))}
      </ul>
      <Text as="h3" className={styles.heading}>
        Steps between stages ({def.workflow.transitions.length})
      </Text>
      <ul className={styles.list}>
        {def.workflow.transitions.map((t) => (
          <li key={t.id} className={styles.item}>
            <span className={styles.name}>{t.label}</span>
            <span>
              From {t.from.map(stageName).join(' or ')} to {typeof t.to === 'string' ? stageName(t.to) : 'the stage it came from'}, by {t.roles.map((r) => roleText(r, def)).join(' or ')}.
            </span>
            {t.requires.length > 0 ? (
              <ul className={styles.inner}>
                {t.requires.map((r, i) => (
                  <li key={i}>Needs: {requirementText(r, def)}</li>
                ))}
              </ul>
            ) : null}
            <span className={styles.note}>
              {t.reason === 'required' ? 'A reason is required.' : t.reason === 'optional' ? 'A reason is optional.' : 'No reason is asked.'} {t.undoable ? 'It can be undone.' : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RubricView({ definition: def }: { definition: Definition }) {
  const styles = useStyles();
  const qLabel = (id: string): string => def.questions.find((q) => q.id === id)?.label ?? id;
  return (
    <div className={styles.root}>
      <AppMessageBar intent="info" title="The rubric is shown here to read. It cannot be edited yet." />
      {def.rubrics.length === 0 ? <p>This request type has no rubric.</p> : null}
      <ul className={styles.list}>
        {def.rubrics.map((r) => (
          <li key={r.id} className={styles.item}>
            <span className={styles.name}>
              {r.domain === 'overall' ? 'Overall' : (def.domains.find((d) => d.id === r.domain)?.label ?? r.domain)} ({r.status === 'sample' ? 'sample, not approved' : 'approved'})
            </span>
            <span>
              Scores from {r.scale.min} to {r.scale.max}.
            </span>
            <ul className={styles.inner}>
              {r.criteria.map((c) => (
                <li key={c.id}>
                  {c.label}: {c.guidance} Weight {Math.round(c.weight * 100)}%.{c.evidenceQuestionIds.length > 0 ? ` Looks at: ${c.evidenceQuestionIds.map(qLabel).join('; ')}.` : ''}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
