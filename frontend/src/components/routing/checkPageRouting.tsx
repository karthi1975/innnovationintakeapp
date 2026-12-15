/**
 * What the check page adds when the answers route the request: the routing summary above the answers, and a Send
 * button that names where the request goes. Built from the definition's domains and rules; the shared engine runs
 * on the answers on screen, so it recomputes whenever one changes.
 */
import { AppRoutingSummary } from './AppRoutingSummary.tsx';
import type { CheckPageRouting } from './CheckPageRoutingContext.ts';
import { routingSendLabel, summarizeRouting, type RoutingPreviewDefinition } from './summarizeRouting.ts';

export function checkPageRoutingFor(preview: RoutingPreviewDefinition): CheckPageRouting {
  return {
    Block: ({ answers, onChange }) => <AppRoutingSummary summary={summarizeRouting(preview, answers)} onChange={onChange} />,
    sendLabel: (answers) => routingSendLabel(summarizeRouting(preview, answers)),
  };
}
