# UI Innovation Brief

Instructions for Claude Code. Goal: redesign this app so it feels purpose-built and current, not like a template with a chat box added. Researched December 2026.

## App context (owner fills in; if blank, infer from the repo and confirm)

- App name and purpose:
- Main users:
- The one task they do most often:
- Where they use it (desktop, phone, wall display, bedside):
- Handles patient data (yes/no):
- Brand colors, fonts or logo to keep:

## 1. How to work

Do these phases in order. Stop where it says STOP.

1. **Audit.** Read the repo. Report the framework, UI library, styling, main screens, data flow, and the 5 biggest usability problems. Change nothing.
2. **Concepts.** Propose 3 clearly different directions. For each give: the main idea in one sentence, the layout as an ASCII wireframe, type and color choices, the signature interaction, which patterns from section 3 it uses, and its main risk. Recommend one. **STOP for approval.**
3. **Design file.** Write `DESIGN.md` with the approved tokens and rules. Reference it from `CLAUDE.md` with `@DESIGN.md`.
4. **One screen.** Build only the most-used screen, with realistic sample data and every state in section 6. Take screenshots at 390, 768 and 1440 px in light and dark. Critique them against section 7, fix, then **STOP for approval.**
5. **Roll out** screen by screen, one commit per screen. Do not break existing behavior, routes or API contracts.

Work on a new branch. Never use real patient data in samples, screenshots or tests.

## 2. Core idea: delegate, supervise, correct

The user states an outcome. The system proposes a plan, does the work visibly, and returns an editable result. Chat is one input method, not the main screen.

- The primary surface is structured work: records, timelines, queues, documents.
- The assistant sits beside or inside that work and knows what is selected.
- Results appear as usable components, not paragraphs.
- Everything remains usable by hand if the AI is slow, wrong or offline.

## 3. Pattern menu

Pick 3 or 4 that serve the main task. Do not build all of them.

| Pattern | What it does | Use when | Avoid when |
|---|---|---|---|
| **Generated components** | The agent answers with a chart, form, table or card | Answers are data or need input | A sentence is enough |
| **Editable plan** | Shows steps before running; user edits, removes or approves | The task has several steps | It has one step |
| **Dry run** | Shows what would change without changing it | Bulk or risky writes | Read-only work |
| **Approval card** | Pauses with the exact action and values shown | Sending, deleting, ordering, paying | Actions are easy to undo |
| **Action trail with undo** | Lists what the agent did, with rollback | Routine reversible actions | An action cannot be reversed; use approval |
| **Evidence view** | Selecting a claim opens the exact source passage beside it | Users must trust or verify | There is no source; then say so |
| **Command bar** | One shortcut to search, navigate and ask | Frequent expert users | It would be the only way to find a feature |
| **Attention queue** | Background agents surface only items needing a person | Monitoring and triage | Everything needs review |
| **Point and ask** | Select an item, then type or say "why is this high?" | Dense screens | Touch targets are tiny |
| **Voice with visual confirmation** | Speech in, structured preview on screen, user confirms | Hands are busy | Shared or noisy space with private data |

Rule: **approve before irreversible actions, undo after reversible ones.** Too many approval prompts train users to click without reading.

## 4. Generated UI: safe architecture

The model chooses from our components. It never writes code that runs in the browser.

1. Create a registry of 6 to 10 components, such as `MetricCard`, `TrendChart`, `DataTable`, `IntakeForm`, `Timeline`, `ComparisonView`, `ApprovalCard`, `SourceList`.
2. Give each a Zod schema for its props. Mirror it in Pydantic if the backend is Python.
3. The agent returns `{ component, props, sources }` as a tool call.
4. Validate on the server and again on the client. On failure, show plain text, never a broken component.
5. Stream with a skeleton matching the final size, so the layout does not jump.
6. User edits return to the agent as structured state, not as a chat sentence.

Never use `dangerouslySetInnerHTML` or evaluate model output.

**Protocols: only add one if it solves a real need**

- **None:** typed tool calls are enough when we own both frontend and backend. Start here.
- **AG-UI:** a standard event stream between agent and frontend. Consider it for multiple agent frameworks or clients.
- **A2UI:** declarative UI descriptions with web and native renderers. Consider it if native mobile must render the same agent output.
- **MCP Apps:** sandboxed interactive views inside hosts such as Claude or ChatGPT. Consider it if our tool must appear there.

## 5. Stack

Keep the existing stack if it works. Do not rewrite frameworks for looks.

- **New React app:** Vite or Next.js, TypeScript, Tailwind CSS, shadcn/ui on Base UI.
- **Agent screens:** AI Elements from shadcn/ui. Do not use the older Vercel AI Elements package; it was scheduled for deprecation at the end of November 2026.
- **Chat runtime:** assistant-ui if we need threads, branching and streaming.
- **LangGraph:** use `interrupt()` for approvals and `Command(resume=...)` to continue. Use a durable checkpointer in production, not the in-memory one.
- **Existing Material UI app:** keep it and re-theme fully (type, shape, density, color, elevation) before considering migration.

**Check current docs before installing or using any API.** Do not rely on memory for versions.

**Browser features**

| Feature | Use |
|---|---|
| Container queries, `:has()`, nesting | Freely |
| View transitions within a page | Yes; the app must work without them |
| Anchor positioning, scroll-driven animation | Behind `@supports`, with a fallback |
| View transitions between pages | Enhancement only |

## 6. Visual direction and states

**Make deliberate choices**

- Choose type for the subject and audience. Use at most two families, and tabular numerals for data.
- Define color in OKLCH as semantic tokens: surface, text, border, accent, success, warning, danger, AI-generated.
- Give AI-generated content one consistent marker, always with a text label.
- Pick a density suited to the job. Expert tools can be dense; patient screens should not be.
- Have one memorable signature element. Keep everything else quiet.

**Do not use these defaults**

- Purple or blue gradients, glowing orbs, sparkle icons on every AI feature
- Cream background with serif headings and terracotta accent
- Near-black background with a single acid-green accent
- Rows of three identical rounded cards with icons
- Glass blur behind text people need to read
- Fade-and-slide-up on every section, or hover lift on every card
- An empty chat box as the home screen

**Motion** must explain a change: where something came from, what updated, what is in progress. Keep interface transitions around 150 to 250 ms. Respect `prefers-reduced-motion`.

**Every AI screen needs these states:** empty with useful starting points, loading, streaming, waiting for approval, partial result, low confidence, no source found, error with retry, offline, and stopped by user.

**Confidence:** do not show an invented percentage. Show what the answer is based on, what is missing, and what to check. Show a number only if it is calibrated and measured.

## 7. Acceptance checks

- [ ] A new user can complete the main task without instructions
- [ ] The main task takes fewer steps than before; report both counts
- [ ] The app works with AI turned off
- [ ] Users can stop the agent at any time and keep partial work
- [ ] Every irreversible action shows exact values before approval
- [ ] WCAG 2.1 AA: 4.5:1 text contrast, full keyboard use, visible focus, labels, no meaning by color alone
- [ ] Streaming text is announced sensibly to screen readers, not word by word
- [ ] Automated axe check passes, plus a manual keyboard pass
- [ ] No layout shift while results stream
- [ ] No horizontal scroll at 390 px
- [ ] None of the banned defaults in section 6 appear
- [ ] Existing tests pass

## 8. If the app is used in healthcare

- Accessibility is a requirement. For organizations receiving HHS funding, the WCAG 2.1 AA date is May 11, 2027 (15 or more employees) or May 10, 2028 (fewer than 15). Confirm with compliance.
- Always show patient identity on screens where an action can be taken, and repeat it on approval cards.
- Show the time and source system of clinical data. Mark stale data clearly.
- Separate recorded facts from AI interpretation, both visually and in words.
- The AI may draft. A qualified person approves anything clinical.
- Never hide an alert, allergy or abnormal value inside a collapsed or generated view.
- Keep patient data out of URLs, logs, analytics, browser storage and toast messages.
- Voice: do not read private information aloud by default in shared rooms.
- Record who approved what, when, and what the AI originally suggested.

## 9. First message to respond with

Complete phase 1 (audit), then phase 2 (three concepts), then stop. Ask at most 3 questions, only if the repo cannot answer them.
