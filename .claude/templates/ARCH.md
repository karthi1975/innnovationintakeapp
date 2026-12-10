# ARCH-<slug>

> Source requirements: docs/requirements/REQ-<slug>.md

## Problem & scope
What we're building. What we are explicitly NOT building in this iteration.

## Approach
The design in prose. Include a component / data-flow sketch (ASCII or mermaid).

## Key decisions (ADRs)
### ADR-1: <decision title>
- Options considered: <A>, <B>
- Chosen: <A>
- Why: <reasoning>
- Reverse if: <the signal that would make us change our mind>

## Data model (DynamoDB)
| Table | pk / sk | GSIs (index → key, for which access pattern) | Authorization (who reads / writes — role/group) |
|-------|---------|----------------------------------------------|-------------------------------------------------|
|       |         |                                              |                                                 |

## API surface
| Route (method) | Handler file | Tables used | Extra grants (Secrets / Bedrock / events) | Authorized roles |
|----------------|--------------|-------------|-------------------------------------------|------------------|
|                |              |             |                                           |                  |

## Task breakdown
| id | goal | owns files | acceptance criterion |
|----|------|-----------|----------------------|
| T1 |      |           |                      |

## Risks & open questions
- 
