/**
 * heldWords: what words left under a key that is not open are about, said in one sentence, and the step that opens them again (QA round 6).
 * The key names the step (`add:legal`, `decide:security:out`, `foot:step:requestInfo` ...). Where that step can no longer be opened (the
 * domain was routed by someone else, the flag is resolved) the step is null: the page then shows the words to copy.
 */
import type { MisrouteFlagView, RoutingDomainRow } from '@intake/shared/api/workspace';
import type { OpenStep } from './openStep.ts';

export interface HeldContext {
  rows: readonly Pick<RoutingDomainRow, 'domain' | 'label' | 'routed' | 'mode' | 'override' | 'manualDecision'>[];
  /** An add may be made now, and a decision may be changed now. */
  canAdd: boolean;
  canChange: boolean;
  /** The domains the shown kept check could add. */
  checkDomains: readonly { id: string; label: string }[];
  /** The open flags. */
  flags: readonly Pick<MisrouteFlagView, 'id' | 'domain' | 'domainLabel'>[];
  /** The steps of the foot that can open now: transition id to its label. */
  footSteps: Readonly<Record<string, string>>;
  undo: boolean;
  requester: string;
}

export interface HeldLine {
  key: string;
  sentence: string;
  /** What opens it again; null when its step is not there any more. */
  step: OpenStep | null;
}

const say = (what: string): string => `Your reason for ${what} is not sent.`;

export function heldLine(key: string, c: HeldContext): HeldLine {
  const [kind = '', a = '', b = ''] = key.split(':');
  const row = c.rows.find((r) => r.domain === a);
  const name = row?.label ?? c.checkDomains.find((d) => d.id === a)?.label ?? c.flags.find((f) => f.domain === a)?.domainLabel ?? a;
  const route = (step: Extract<OpenStep, { kind: 'routing' }>['step'], ok: boolean): OpenStep | null => (ok ? { kind: 'routing', step } : null);
  switch (kind) {
    case 'add':
      return { key, sentence: say(`adding ${name}`), step: route({ kind: 'add', domains: [a] }, c.canAdd && row?.routed === false) };
    case 'settle':
      return { key, sentence: say(`adding ${name}`), step: route({ kind: 'settle', domains: [a] }, c.canAdd && c.checkDomains.some((d) => d.id === a)) };
    case 'decide': {
      const out = b === 'out';
      const manual = row?.mode === 'manual';
      const what = manual ? (out ? `not routing to ${name}` : `routing to ${name}`) : out ? `removing ${name}` : `adding ${name}`;
      return { key, sentence: say(what), step: route({ kind: 'decide', domain: a, routed: !out }, c.canChange && row !== undefined && (out ? row.routed !== false : row.routed !== true)) };
    }
    case 'clear': {
      const byHand = row !== undefined && (row.mode === 'manual' ? row.manualDecision : row.override) !== undefined;
      return { key, sentence: say(`taking back the change to ${name}`), step: route({ kind: 'clear', domain: a }, c.canChange && byHand) };
    }
    case 'flag': {
      const flag = c.flags.find((f) => f.id === a);
      const resolution = b === 'keep' ? 'keep' : 'remove';
      return { key, sentence: say(`${resolution === 'keep' ? 'keeping' : 'removing'} ${flag?.domainLabel ?? name}`), step: route({ kind: 'flag', flagId: a, resolution }, flag !== undefined) };
    }
    case 'foot': {
      if (a === 'undo') return { key, sentence: say('undoing the last step'), step: c.undo ? { kind: 'foot', key: 'undo' } : null };
      const label = c.footSteps[b];
      const sentence = b === 'requestInfo' ? `Your message to ${c.requester} is not sent.` : say(label === undefined ? 'this step' : `\u201C${label}\u201D`);
      return { key, sentence, step: label === undefined ? null : { kind: 'foot', key: `step:${b}` } };
    }
    default:
      return { key, sentence: say('a step'), step: null };
  }
}
