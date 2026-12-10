---
name: intake
description: Use at the very start of a new feature or project, before any architecture or code. Runs a structured requirements interview with the Director and writes a requirements doc. Use when the Director describes something to build but the scope, constraints, or success criteria are not yet pinned down.
---

# Intake — requirements interview

The Director has described something to build. Before anyone designs or codes it,
your job (as PM) is to extract everything the team will need, so a fresh subagent
with no memory of this conversation can still build the right thing.

Interview the Director. Ask in small batches — two or three questions at a time,
not a wall of twenty. Stop asking once you can write each section below with
real answers, not guesses. If the Director doesn't know an answer, record it as
an explicit open question rather than inventing one.

## Cover these

1. **Outcome** — what does success look like for a user? What can they do after
   this ships that they couldn't before?
2. **Scope** — the must-haves for v1, and explicitly what's *out* of v1.
3. **Users & access** — who uses this, and who is allowed to see or change what?
   (This drives the authorization model — which Azure AD roles/groups gate each
   action in the Lambda handlers. Get it concrete: name the roles.)
4. **Data** — what entities exist and how do they relate?
5. **Constraints** — stack locks, deadlines, compliance, things that must not
   change, performance bars that are real (not aspirational).
6. **Integrations** — external services, APIs, auth providers, existing code to
   build on.
7. **Done** — how will the Director judge it's finished and acceptable?

## Output

Write `docs/requirements/REQ-<slug>.md`:

```
# REQ-<slug>

## Outcome
## In scope (v1)
## Out of scope (v1)
## Users & access rules
## Data entities
## Constraints
## Integrations
## Definition of done
## Open questions   ← unresolved items, each tagged with who can answer it
```

Then present a tight summary to the Director and ask for sign-off
(**GATE 0**). Do not start architecture until they approve. If open questions
block the design, get them answered first.
