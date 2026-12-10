# PLAN-<slug>

> From: docs/architecture/ARCH-<slug>.md

## Execution order
Tasks listed in dependency order. Tasks with disjoint "owns" sets and no
dependency on each other may be dispatched to parallel builders.

| id | depends on | owns files | parallel-safe with | acceptance criterion |
|----|-----------|-----------|--------------------|----------------------|
| T1 | —         |           |                    |                      |
| T2 | T1        |           |                    |                      |

## Gates
- GATE 1 (architecture) approved: <yes/no, date>
- GATE 2 (pre-merge) approved: <pending>

## Status log
- <date> — <what happened>
