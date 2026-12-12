export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

/**
 * "Local test controls" (ARCH-local-mock 2.1): where a tester turns simulated failures on and off.
 * Reached only through `PlatformTestControls`; a deployed build has no such page.
 */
import { LOCAL_CONTROL_VALUES, type LocalControlId } from '@intake/shared/api/localControls';
import { Text, makeStyles, tokens } from '@fluentui/react-components';
import { useState } from 'react';
import { AppButton, AppCard, AppLink, AppMessageBar, AppRadioGroup } from '../../../components/common/index.ts';
import { usePageTitle } from '../../../components/layout/usePageTitle.ts';
import { density, textStyle } from '../../../theme/density.ts';
import { useDirectorySimulation } from '../directory.ts';
import { usePersonaStore } from '../personaStore.ts';
import { CONTROL_WORDS } from './controlWords.ts';
import { useLocalControls, useLocalPaths, useLocalStatus, useSetControl, useTurnAllOff } from './useLocalControls.ts';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', rowGap: density.gap.section, maxWidth: density.width.read },
  now: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
  about: { ...textStyle.small },
  status: { ...textStyle.body, minHeight: density.size.control },
  facts: { ...textStyle.body, listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  paths: { listStyleType: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', rowGap: density.gap.inline },
  path: { display: 'flex', flexDirection: 'column', rowGap: density.gap.tight },
  pathLine: { ...textStyle.small, color: tokens.colorNeutralForeground2 },
});

const IDS = Object.keys(LOCAL_CONTROL_VALUES) as LocalControlId[];

const labelOf = (id: LocalControlId, value: string): string => CONTROL_WORDS[id].options[value]?.label ?? value;

export function TestControls() {
  usePageTitle('Local test controls');
  const styles = useStyles();
  const controls = useLocalControls();
  const setControl = useSetControl();
  const allOff = useTurnAllOff();
  const directory = useDirectorySimulation();
  const localStatus = useLocalStatus();
  const localPaths = useLocalPaths();
  const selectPerson = usePersonaStore((s) => s.select);
  const personaId = usePersonaStore((s) => s.personaId);
  const [status, setStatus] = useState('');
  const [problem, setProblem] = useState('');

  const current = (id: LocalControlId): string | undefined => (id === 'directory' ? (directory.down ? 'down' : 'up') : controls.data?.switches[id]);

  const change = (id: LocalControlId, value: string) => {
    setProblem('');
    if (id === 'directory') {
      directory.setDown(value === 'down');
      setStatus(`${CONTROL_WORDS[id].name} is now ${labelOf(id, value)}.`);
      return;
    }
    setControl.mutate(
      { switch: id, value },
      {
        onSuccess: () => setStatus(`${CONTROL_WORDS[id].name} is now ${labelOf(id, value)}.`),
        onError: () => {
          setStatus('');
          setProblem(`We could not change ${CONTROL_WORDS[id].name}. The old value is still on. Try again.`);
        },
      },
    );
  };

  const turnAllOff = () => {
    setProblem('');
    directory.setDown(false);
    allOff.mutate(undefined, {
      onSuccess: () => setStatus('All switches are off.'),
      onError: () => {
        setStatus('');
        setProblem('We could not turn the switches off. Try again.');
      },
    });
  };

  return (
    <div className={styles.page}>
      <h1>Local test controls</h1>
      <Text>
        These switches only simulate failures on this local run. They change nothing in a real system, and all sample data is not real.
        A server restart turns every switch off.
      </Text>
      <div role="status" className={styles.status}>
        {status}
      </div>
      {problem ? <AppMessageBar intent="error" title="That did not work.">{problem}</AppMessageBar> : null}
      {controls.isError ? <AppMessageBar intent="error" title="We could not read the switches.">Is the local server running? Reload to try again.</AppMessageBar> : null}
      <AppButton onClick={turnAllOff}>Turn all off</AppButton>
      <AppCard title="This local run" headingLevel={2}>
        {localStatus.data ? (
          <ul className={styles.facts} aria-label="This local run">
            <li>{`AI key found: ${localStatus.data.aiKeyFound ? 'yes' : 'no'}`}</li>
            <li>{`Sample set-up of IT-domain requirements: ${localStatus.data.sampleSetup ? `on${localStatus.data.sampleSetupVersion !== undefined ? ` (version ${localStatus.data.sampleSetupVersion})` : ''}` : 'off'}`}</li>
          </ul>
        ) : localStatus.isError ? (
          <Text>We could not read the status of this local run.</Text>
        ) : (
          <Text>Reading the status...</Text>
        )}
      </AppCard>
      <AppCard title="Jump to a sample path" headingLevel={2}>
        <Text className={styles.about}>Each link switches to the person who tries that path, then opens the screen. Run the data reset to bring a path back to its start.</Text>
        {localPaths.data && localPaths.data.items.length > 0 ? (
          <ul className={styles.paths} aria-label="Sample paths">
            {localPaths.data.items.map((p) => (
              <li key={p.id} className={styles.path}>
                <Text>{`${p.id}: ${p.title}`}</Text>
                {p.requestTitle ? <Text className={styles.pathLine}>{`Request: ${p.requestTitle}`}</Text> : null}
                {p.note ? <Text className={styles.pathLine}>{p.note}</Text> : null}
                <AppLink to={p.link} onClick={() => (personaId === p.persona.id ? undefined : selectPerson(p.persona.id))}>{`Open as ${p.persona.name}`}</AppLink>
              </li>
            ))}
          </ul>
        ) : localPaths.isError ? (
          <Text>We could not read the sample paths. Is the local server running?</Text>
        ) : localPaths.data ? (
          <Text>There are no sample paths in this data. Run the data reset to add them.</Text>
        ) : (
          <Text>Reading the sample paths...</Text>
        )}
      </AppCard>
      {controls.data ? null : controls.isError ? null : <Text>Reading the switches...</Text>}
      {controls.data ? IDS.map((id) => {
        const words = CONTROL_WORDS[id];
        const value = current(id);
        return (
          <AppCard key={id} title={words.name} headingLevel={2}>
            <Text className={styles.about}>{words.about}</Text>
            <AppRadioGroup
              label={words.name}
              options={LOCAL_CONTROL_VALUES[id].map((v) => {
                const o = words.options[v];
                return { value: v, label: o?.label ?? v, ...(o?.hint ? { hint: o.hint } : {}) };
              })}
              value={value}
              onChange={(v) => change(id, v)}
            />
            <Text className={styles.now}>{value ? `${words.name} is now: ${labelOf(id, value)}` : ''}</Text>
          </AppCard>
        );
      }) : null}
    </div>
  );
}
