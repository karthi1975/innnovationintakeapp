export const __LOCAL_ONLY_DO_NOT_DEPLOY__ = '__LOCAL_ONLY_DO_NOT_DEPLOY__';

// In-memory local test controls (ARCH-local-mock §2.1). Every switch is off at start and the state
// is lost on restart; `reset()` turns all off.
import {
  LOCAL_CONTROL_OFF,
  LOCAL_CONTROL_VALUES,
  type LocalControlId,
  type LocalControlsDto,
  type LocalControlSwitches,
  type LocalControlValue,
} from '@intake/shared/api/localControls';

export interface LocalControls {
  get<K extends LocalControlId>(id: K): LocalControlValue<K>;
  set<K extends LocalControlId>(id: K, value: LocalControlValue<K>): void;
  reset(): void;
  snapshot(): LocalControlsDto;
}

export const CONTROL_IDS = Object.keys(LOCAL_CONTROL_VALUES) as LocalControlId[];

export function isControlId(id: string): id is LocalControlId {
  return Object.hasOwn(LOCAL_CONTROL_VALUES, id);
}

export function isControlValue<K extends LocalControlId>(id: K, value: string): value is LocalControlValue<K> {
  return (LOCAL_CONTROL_VALUES[id] as readonly string[]).includes(value);
}

export function createLocalControls(): LocalControls {
  let state: LocalControlSwitches = { ...LOCAL_CONTROL_OFF };
  return {
    get: (id) => state[id],
    set(id, value) {
      if (!isControlValue(id, value)) throw new Error(`"${String(value)}" is not a value of switch "${id}".`);
      state = { ...state, [id]: value };
    },
    reset() {
      state = { ...LOCAL_CONTROL_OFF };
    },
    snapshot() {
      return { switches: { ...state }, onCount: CONTROL_IDS.filter((id) => state[id] !== LOCAL_CONTROL_OFF[id]).length };
    },
  };
}
