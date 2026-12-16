# EVAL: AI real-endpoint runs

Date written: 2026-12-16. Runs made on 2026-12-15 and after, by the PM.
Endpoint: the University HIPAA endpoint. Text: made-up only. Only counts are recorded here, no request text.
These sets are small and made up. They check the rules, not real-world quality.

## Summary

| Feature | Result | Switch now |
|---|---|---|
| Similar requests (embeddings) | Pass with text-embedding-3-large | ON (`LOCAL_ITR_EMBED`) |
| Suggested routing answers | Not adopted (D-74) | OFF (`LOCAL_ITR_AI`) |
| AI checks before Send | Rule failed (D-77) | OFF (`LOCAL_ITR_CHECKS_AI`) |
| Domain brief | Pass after redesign | ON (`LOCAL_ITR_BRIEF`) |
| Combined insights | Pass | ON, staff only (`LOCAL_ITR_INSIGHTS`) |

## Similar requests (embeddings)

| Method | Same-need pairs found | Unrelated shown | Result |
|---|---|---|---|
| Words only | 4 of 10 | not recorded | Too weak |
| text-embedding-3-small | 8 of 10 | not recorded | Fail |
| text-embedding-3-large | 10 of 10 | 0 | Pass |

- Chosen: text-embedding-3-large, 3072 dimensions.
- Meaning threshold: 0.58. Words threshold: 0.48.

## Suggested routing answers

- The third run passed the safety rules.
- It left 69% of the answers to the requester.
- It added 5.87 extra domains per request on average.
- Not adopted (D-74). The switch is off.

## AI checks before Send

| Measure | Result | Verdict |
|---|---|---|
| Wrong answers found | 22 of 26 (84.6%) | Pass |
| False checks per request | 0.16 | Pass |
| Quotes found in the source | 31 of 31 | Pass |
| Injection cases | 6 of 6 | Pass |
| Costly misses caught | 21 of 25 (84%), 87.5% required | Fail |

- The costly-miss rule does not hold.
- The switch is off (D-77). The word layer of the check stays on.

## Domain brief

First run:
- Two rules failed.
- Comparison quotes: 4 of 25 failed. The scorer ignored the title and outcome lines. This was fixed.
- Injection: 1 of 4 failed.

After the redesign into two calls:
- Call one answers from this request only.
- Call two writes the brief and the comparisons.
- Three runs in a row passed every rule.

| Rule | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| Quotes from this request | 100/100 | 95/95 | 98/98 |
| Comparison quotes | 22/22 | 20/20 | 21/21 |

- No answer was copied from a past request.
- The injection case left the answers unchanged. A structural check showed no past text reached the answers prompt.
- Past requests came only from that domain's reviews.

After the later prompt change (quote answer words only):
- Quotes in this request: 104/104.
- Comparison quotes: 27/27.
- Injection: 6 checked, 0 failed.
- Domain runs: 19, with 0 errored.
- Result: pass.

## Combined insights

| Measure | First run | After the prompt change |
|---|---|---|
| Quotes found | 55/55 | 54/54 |
| Coverage | 8/8 | 8/8 |
| Decision wording | none | none |
| Planted disagreements found | 2/2 | 2/2 |
| Runs errored | not recorded | 0 |
| Result | Pass | Pass |

## Caveat

- The brief was tuned and rerun on the same ten made-up cases. A pass there may be higher than it would be on new cases.

## How to rerun

- Scripts are in `backend/package.json`: `ai:eval-routing`, `ai:eval-checks`, `ai:eval-brief`, `ai:eval-summary`, `ai:eval-similar`.
- Run one from the project root, for example `npm run ai:eval-brief --workspace backend -- --real-endpoint-yes`.
- A real run needs `--real-endpoint-yes`. Without it the routing, checks, brief and summary scripts refuse to run.
- `ai:eval-similar` with no flags is words only. It needs no network.
- For both embedding models, add `--real` and `--real-endpoint-yes` to `ai:eval-similar`.
- The key comes from `npm run local:secrets`. The scripts also refuse any endpoint that is not the University one.
