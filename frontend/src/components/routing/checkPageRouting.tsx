/**
 * What the check page adds when the answers route the request: "Check these answers" (C2) and the routing summary above
 * the answers, a Send button that names where the request goes (or how many checks are left), and the reason Send waits
 * while a check has no answer. Built from the definition's domains and rules; the shared engine runs on the answers on
 * screen, so it recomputes whenever one changes.
 */
import { useContext, type ComponentType } from 'react';
import type { AnswerMap } from '@intake/shared/engine/answers/types';
import { AppAnswerChecks } from './AppAnswerChecks.tsx';
import { AppRoutingSummary } from './AppRoutingSummary.tsx';
import {
  AnswerChecksContext,
  checksHoldReason,
  checksNow,
  checksSendLabel,
  openChecks,
  type AnswerChecksState,
  type CheckPageRouting,
} from './CheckPageRoutingContext.ts';
import { routingSendLabel, summarizeRouting, type RoutingPreviewDefinition } from './summarizeRouting.ts';

type BlockProps = { answers: AnswerMap; onChange: (questionId: string) => void };

// One block component per preview, so it keeps its place (and the focus inside it) when only the kept checks change.
const blocks = new WeakMap<RoutingPreviewDefinition, ComponentType<BlockProps>>();

function blockFor(preview: RoutingPreviewDefinition): ComponentType<BlockProps> {
  let Block = blocks.get(preview);
  if (!Block) {
    Block = function RoutingBlock({ answers, onChange }: BlockProps) {
      const state = useContext(AnswerChecksContext);
      const checks = state ? checksNow(state.questions, answers) : [];
      return (
        <>
          {state && checks.length > 0 ? (
            <AppAnswerChecks checks={checks} definition={state.questions} answers={answers} kept={state.kept} onChange={onChange} onKeep={state.keep} onUndo={state.undo} />
          ) : null}
          <AppRoutingSummary summary={summarizeRouting(preview, answers)} onChange={onChange} />
        </>
      );
    };
    blocks.set(preview, Block);
  }
  return Block;
}

/** `checks`: which checks are kept; without it no check holds Send (the check block reads the same state from `AnswerChecksContext`). */
export function checkPageRoutingFor(preview: RoutingPreviewDefinition, checks?: Pick<AnswerChecksState, 'questions' | 'kept'>): CheckPageRouting {
  const open = (answers: AnswerMap): number => (checks ? openChecks(checksNow(checks.questions, answers), checks.kept).length : 0);
  return {
    Block: blockFor(preview),
    sendLabel: (answers) => checksSendLabel(open(answers)) ?? routingSendLabel(summarizeRouting(preview, answers)),
    holdReason: (answers) => checksHoldReason(open(answers)),
  };
}
