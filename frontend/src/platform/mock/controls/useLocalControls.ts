export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

import { LOCAL_CONTROL_OFF, type LocalControlsDto, type LocalControlSwitches } from '@intake/shared/api/localControls';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDirectorySimulation } from '../directory.ts';
import { usePersonaStore } from '../personaStore.ts';
import { controlsService } from './controlsService.ts';
import { localInfoService } from './pathsService.ts';

const KEY = ['local', 'controls'] as const;

/** The server's switches. Waits until a person is picked (the server needs one). */
export function useLocalControls() {
  const signedIn = usePersonaStore((s) => s.personaId !== null);
  return useQuery({ queryKey: KEY, queryFn: controlsService.get, enabled: signedIn });
}

/** The read-only status lines: whether the AI key was found and whether the sample set-up is on. */
export function useLocalStatus() {
  const signedIn = usePersonaStore((s) => s.personaId !== null);
  return useQuery({ queryKey: ['local', 'status'], queryFn: localInfoService.status, enabled: signedIn });
}

/** The sample paths a tester can jump to. */
export function useLocalPaths() {
  const signedIn = usePersonaStore((s) => s.personaId !== null);
  return useQuery({ queryKey: ['local', 'paths'], queryFn: localInfoService.paths, enabled: signedIn });
}

export function useSetControl() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: controlsService.set,
    onSuccess: (data: LocalControlsDto) => qc.setQueryData(KEY, data),
  });
}

export function useTurnAllOff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: controlsService.allOff,
    onSuccess: (data: LocalControlsDto) => qc.setQueryData(KEY, data),
  });
}

/** How many switches are on. The directory switch lives in this browser, so the server's copy is not counted. */
export function countOn(switches: LocalControlSwitches, directoryDown: boolean): number {
  const server = (Object.keys(switches) as (keyof LocalControlSwitches)[]).filter((k) => k !== 'directory' && switches[k] !== LOCAL_CONTROL_OFF[k]).length;
  return server + (directoryDown ? 1 : 0);
}

/** The number for the banner link, or null before the server has answered. */
export function useOnCount(): number | null {
  const { data } = useLocalControls();
  const { down } = useDirectorySimulation();
  return data ? countOn(data.switches, down) : null;
}
