# ARCH-approved-sponsors: picking the sponsor from a list admins manage

> Status: PROPOSAL for the Director (D-64, O-35). Nothing is built until it is approved. Architect, 2026-12-13.
> Binding: `docs/design/HCI-RULES.md`, `docs/design/DESIGN-SYSTEM.md`, `.claude/skills/stack-conventions`, REQ D-12, D-28, D-33, D-58, D-62, D-64, O-35.
> Where this document says "recommended", the Director has not decided yet. Every open point is in section 10. The design in section 3 is written as if every recommendation were accepted, so it can be built once they are.

## 1. The request, and what exists today

### 1.1 The requirement as approved by the Director (quoted, not changed)
1. Admins manage a list of approved sponsors in the admin screen.
2. Each sponsor record holds: name, work email, department, title, and an active/inactive switch.
3. The submitter picks ONLY from that list when answering the sponsor question. No directory search and no typing someone in.
4. If their sponsor is not on the list they cannot continue: the screen tells them to contact the intake team to have the sponsor added; they can save the draft and come back.
5. An inactive sponsor stays on past requests that name them but can no longer be picked.
6. The existing directory person picker stays for mock testing only.
7. No change to who decides the detailed questions (domain experts, grounded in their sources).

Source: REQ D-64 and O-35 (Director, 2026-12-12 and 2026-12-13). Point 7 is met by this plan changing nothing about door questions, routing or who words questions.

### 1.2 What exists today (checked in the code)
| Piece | Where | What it does now |
|---|---|---|
| Sponsor question | `shared/src/definitions/seed/bank.ts`, `strat.sponsor` | Type `person`, required, in round 1 (`seed/views.ts`). Help ends: "Choose them from the directory, or type their name and work email." The only `person` question in the seed. |
| Answer shape | `shared/src/definitions/types.ts` `PersonAnswer` | `{ oid?, displayName, mail?, manual?: true }`; `manual` means "not checked against the directory" (D-33). |
| Field types | `shared/src/definitions/registries.ts` `FIELD_TYPES` | Closed list. Exhaustive `switch` or `Record<FieldType, …>` in: `engine/answers/validate.ts`, `backend/src/ai/jsonSchema.ts`, `ai/tasks/prefill.ts` (`typeNote`), `ai/tasks/doorDraft.ts`, `ai/sourceText.ts`, `backend/src/local/seed/scenarios/synthetic.ts`, `backend/src/usecases/admin/itemSchemas.ts`, `frontend/src/components/fields/registry.ts`, `components/admin/QuestionEditor.tsx` (`TYPE_NAMES`, `HAS_OPTIONS`), `NewQuestion.tsx`, `conditionModel.ts`, `fields/PhiCaption.tsx`. |
| Shape validation | `shared/src/engine/answers/validate.ts` 143-151 | `person`: a non-blank `displayName`; `oid`/`mail` strings; `manual` only `true`. Pure, no data. |
| Completeness | `engine/answers/complete.ts` `viewComplete` | Used by the browser renderer (`AppFormRenderer.tsx` 143), the AI page (`DescribeIdea.tsx` 151) and the server's `viewComplete` requirement (`engine/workflow/requirements.ts` 14). Options carry only `facts`. |
| Server writes | `backend/src/usecases/submissions/saveAnswers.ts` 66-82; `transition.ts`; `usecases/ai/decideSuggestion*.ts` | Shape-check with `validateAnswers`; extra block reasons hook already exists (`extraBlockReasons`, `workspace/guards.ts`). |
| Person control | `frontend/src/components/fields/AppPersonField.tsx` | WAI-ARIA combobox over `DirectoryClient.search` (2+ chars, 300 ms, 8 results), typed fallback with "Not checked against the directory". Directory from `DirectoryContext.tsx` (default `@platform`). |
| Directory | `shared/src/ports/platform.ts` `DirectoryClient`; mock `frontend/src/platform/mock/directory.ts` (11 made-up people, example.org); azure stub rejects (T32 parked) | Browser side only. The "Directory up/down" test switch is browser-only (`platform/mock/controls`). |
| Contacts | `shared/src/definitions/doors.ts` `Contact` `{name, email, role?}` | Only inside definitions, per door (door profile, requirement, document kind), admin-entered, shipped empty (D-58). **No app-wide "intake team" contact exists.** |
| Admin screens | `frontend/src/pages/Admin/*`, `/admin` routes in `router/routes.tsx` behind `AdminOnly`; nav `ADMIN_NAV` in `components/layout/RootLayout.tsx` | Request types and the definition editor only. |
| Authorization | `backend/src/http/routes.manifest.ts` (`auth` role gate) + `http/compose.ts` (`can()` from `shared/src/policy/policy.ts`) + matrix `shared/src/policy/matrix.ts` | Every admin route: `auth: ['admin']`, action `editDefinition`, `authorize: 'pipeline'`. The route sweep test reads the matrix. |
| Data | `backend/src/adapters/table/schema.ts`, `mappers/keys.ts` | One table, `pk`/`sk`, five GSIs; catalog lives at `pk CATALOG`. |
| AI prefill | `backend/src/ai/tasks/prefill.ts` rule 7, `jsonSchema.ts` 104-111 | The sponsor is a prefill target; the model returns a name with a quote; stored as a suggestion `{displayName, manual: true}`. Person answers never reach a prompt (`sourceText.ts` 41). |
| Capabilities | `shared/src/api/me.ts` `Capabilities`; local `backend/src/local/faults/capabilities.ts` | Config switches sent with `/api/me`. |
| Local test switches | `shared/src/api/localControls.ts`; `backend/src/local/controls/state.ts` | ai, virusCheck, uploads, scoring, directory. |
| Sample data | `backend/src/local/seed/*`; personas `backend/src/local/personas.ts` | Every seeded sponsor is typed: "Morgan Ellis" (`submitter.ts`, `ba.ts`, `review.ts`, `paging.ts`, `paths/drive.ts`, `smoke/run.ts`), "Riley Chen" (`SAM_MORE_INFO`); synthetic answers use "Pat Example". 38 paths in `seed/paths/catalog.ts`. The idea-box example (`seed/added.ts` 119) ends "Maria Gomez would be the sponsor." |

## 2. Settled by the requirement versus open
Settled (section 1.1): list-only picking, the five fields, blocking with a contact message plus save-and-return, inactive kept on past requests, directory picker for mock testing only.
Open (each in section 10, with a recommendation): Q1 how the mock directory picker is switched; Q2 inactive sponsor on a draft and on a sent request; Q3 who views and edits; Q4 the contact details in the message; Q5 how the question is expressed in the definition; Q6 how a sponsor is identified; Q7 sample data; Q8 AI prefill; Q9 migration; Q10 the picker's accessibility pattern; Q11 the new help wording.

## 3. The design (with the recommended options)

### 3.1 Data model (single table, no new GSI)
The approved list is **reference data for the whole app, not part of a definition** (rejected alternative in 4.1): a sponsor added today must be pickable on drafts that stay on an older definition version (D-28).

| Item | pk | sk | Attributes |
|---|---|---|---|
| Sponsor | `SPONSORS` | `SPONSOR#<sponsorId>` | `id`, `name`, `email` (as entered), `emailKey` (lower-case, trimmed), `department`, `title`, `active` (boolean), `sample?: true`, `createdAt`, `createdBy {oid, name}`, `updatedAt`, `updatedBy {oid, name}`, `version` (number) |
| Email guard (unique email) | `SPONSORS` | `EMAIL#<emailKey>` | `sponsorId` |
| Sponsor event (history) | `SPONSORS` | `EVT#<sponsorId>#<at>#<ulid>` | `sponsorId`, `kind` (`added`, `changed`, `deactivated`, `reactivated`), `fields` (names of changed fields, no values), `actor {oid, name}`, `at` |
| Intake contact setting | `SETTINGS` | `INTAKE_CONTACT` | `contact: Contact \| null`, `sample?: true`, `version`, `updatedAt`, `updatedBy` |

Access patterns: list = `Query pk=SPONSORS, sk begins_with SPONSOR#` (all pages; tens to hundreds of items); one sponsor = `Get`; history = `Query sk begins_with EVT#<id>#`. Writes are transactions: create = put sponsor (`notExists`) + put guard (`notExists`) + put event; update = update sponsor (`version` equals expected) + on an email change delete old guard (condition `sponsorId` matches) and put new guard (`notExists`) + put event. A duplicate email fails the guard and becomes a 409 `DUPLICATE_EMAIL`. **No delete**: "remove" is inactive, so a sponsor id named on any request always resolves. Keys go in `mappers/keys.ts` beside the rest. No TTL.

### 3.2 Shared types (`shared/`)
- `definitions/types.ts`: `FieldType` gains `'approvedSponsor'` (and `FIELD_TYPES` in `registries.ts`). Not in `CLOSED_FIELD_TYPES` (routing cannot read it); `answered` applies automatically.
- `PersonAnswer` gains optional `sponsorId?: string`, `title?: string`, `department?: string`. An approved-sponsor answer is `{ sponsorId, displayName, mail, title, department }`: a **snapshot** taken by the server from the record at the moment of choosing, so a past request reads the same after the record is edited or made inactive (requirement 5). In mock directory mode (Q1) the same question stores a plain `PersonAnswer` without `sponsorId`, exactly as today.
- `engine/answers/validate.ts`: `approvedSponsor` has the `person` shape check plus "`sponsorId`, when present, is a non-empty string". Shape only.
- `engine/answers/sponsor.ts` (new, pure): `interface SponsorFacts { activeIds: readonly string[]; directoryAllowed: boolean }` and `sponsorProblem(q, value, facts): string | undefined`:
  - no `sponsorId` and not `directoryAllowed` → `“‹displayName›” is not on the approved list. Choose your sponsor from the list.`
  - `sponsorId` not in `activeIds` → `‹displayName› is no longer an approved sponsor. Choose another sponsor from the list.`
- `EffectiveOptions` gains `sponsors?: SponsorFacts`. When given, `viewComplete` reports each visible `approvedSponsor` answer with a problem as `reason: 'invalid'` with that message. Without it, behaviour is exactly today's. No question id appears anywhere: the rule is keyed on the field type.
- `api/sponsors.ts` (new): `SponsorOptionDto {id, name, email, department, title}`; `SponsorListDto {items: SponsorOptionDto[]; contact: Contact | null}`; `AdminSponsorDto` (+ `active`, `sample?`, `updatedAt`, `updatedByName`, `version`); `AdminSponsorListDto {items; contact; contactVersion}`; `CreateSponsorRequest {name, email, department, title, active}`; `UpdateSponsorRequest` (same + `expectedVersion`); `SponsorHistoryDto {items: {kind, fields, byName, at}[]}`; `PutIntakeContactRequest {contact: Contact | null; expectedVersion}`.
- `api/me.ts`: `Capabilities.sponsorDirectoryForTesting?: true` (absent = false; optional so no existing builder changes).
- `api/localControls.ts`: switch `sponsorPicker: ['approvedList', 'directory']`, off value `approvedList`.
- `ports/sponsors.ts` (new): `SponsorStore { list(); get(id); create(input & {id}, actor, at); update(id, expectedVersion, patch, actor, at); history(id) }` and `SettingsStore { getIntakeContact(); putIntakeContact(contact, expectedVersion, actor, at) }`; contract test suites for the table adapter and the in-memory fake.
- `policy/matrix.ts` and `policy.ts`: actions `readSponsors` (any signed-in person: `[U, Y, Y, Y, Y, Y, Y]`) and `manageSponsors` (admin only: `[U, F, F, F, F, F, Y]`).

### 3.3 API (every write names its check)
| Method and path | Route id | Manifest `auth` | Policy action (pipeline `can`) | Body (Zod) | Returns |
|---|---|---|---|---|---|
| GET `/api/sponsors` | `sponsors.list` | `any` | `readSponsors` | none | `SponsorListDto`: **active only**, sorted by name, plus the intake contact |
| GET `/api/admin/sponsors` | `admin.sponsors.list` | `['admin']` | `manageSponsors` | none | `AdminSponsorListDto` (active and inactive) |
| POST `/api/admin/sponsors` | `admin.sponsors.create` | `['admin']` | `manageSponsors` | name, department, title: trimmed, 1-120; email: valid address, at most 254; active: boolean | 201 `AdminSponsorDto`; 409 `DUPLICATE_EMAIL` with the other sponsor's name |
| PUT `/api/admin/sponsors/{sponsorId}` | `admin.sponsors.update` | `['admin']` | `manageSponsors` | as create + `expectedVersion` | 200; 404; 409 `CONFLICT` (version) or `DUPLICATE_EMAIL` |
| GET `/api/admin/sponsors/{sponsorId}/history` | `admin.sponsors.history` | `['admin']` | `manageSponsors` | none | `SponsorHistoryDto` |
| PUT `/api/admin/settings/intake-contact` | `admin.settings.intakeContact` | `['admin']` | `manageSponsors` | `contact`: null or {name 1-120, email valid}; `expectedVersion` | 200 with the new version; 409 on version |

Each admin route is gated twice, as every admin route is today: the manifest role gate (403 before the body is read) and `can('manageSponsors', actor)` in the pipeline. The use-case records the actor on the item and the event. The route sweep proves 401 and 403 for every row.

Existing writes that change (no role change; rules added in the use-case):
- **PATCH `/api/submissions/{id}/answers`** (`saveAnswers`, any role allowed today): for each incoming `approvedSponsor` answer with a value, the server loads the sponsor by `sponsorId`. Missing or inactive → 400 field error with the 3.2 message. Active → the stored value is **rebuilt from the record** (the client's name and email are ignored, so they cannot be forged). Without a `sponsorId`: accepted only when `capabilities.sponsorDirectoryForTesting` is on.
- **POST `/api/submissions/{id}/transitions`**: for a transition whose from-stage has `kind: 'draft'` (today `submit`; no transition id is written in code), the use-case builds `SponsorFacts` from the store and passes them through `evaluateTransition` options to `viewComplete`, so an inactive or unlisted sponsor is a `REQUIREMENT_UNMET` reason. `transitionActions` (`usecases/submissions/response.ts`) passes the same facts, so the check page shows the reason before the click. Other transitions (respondInfo, staff steps) are not checked (Q2).
- **POST AI decision routes** (`decideSuggestion`, `decideSuggestionsBatch`): accepting a sponsor suggestion runs the same resolve as `saveAnswers`.
- **AI prefill job** (`usecases/ai/runJob.ts`): see 3.5.

### 3.4 Backend structure
| Piece | Responsibility |
|---|---|
| `adapters/table/mappers/sponsors.ts`, `repositories/TableSponsorRepository.ts`, `TableSettingsRepository.ts` (new) | Items and keys of 3.1; transactions; `ConflictError('sponsor')` / `('setting')` |
| `usecases/sponsors/*.ts` (new) | list (active only for everyone, all for admin), create, update, history, put contact; event writing |
| `usecases/submissions/sponsorFacts.ts` (new) | `loadSponsorFacts(deps)`, `resolveSponsorAnswers(def, incoming, deps)`: the single place that turns a chosen id into the snapshot or a field error |
| `functions/sponsors/list.ts`, `functions/admin/sponsors*.ts`, `functions/admin/sponsorSchemas.ts` (new) | One route per file, `defineRoute`, Zod schemas |
| `http/types.ts` | `HandlerDeps.sponsors: SponsorStore`, `settings: SettingsStore` |
| `http/compose.ts` | `sponsor` and `setting` as conflict entities |
| `local/deps.ts`, `local/faults/capabilities.ts`, `local/controls/state.ts` | Wiring; `sponsorDirectoryForTesting` true only when the local switch says `directory` |

Deployed composition (parked with T31-T34) sets `sponsorDirectoryForTesting` absent always; there is no test-controls route in a deployed build, so the directory mode cannot be turned on there.

### 3.5 AI prefill (recommended Q8 option b)
- The model's rule 7 is unchanged: it may return only a name **quoted from the description**. The approved list is **never sent to the model**.
- After the reply, `matchSponsor(name, sponsors)` (pure, `backend/src/ai/sponsorMatch.ts`): compare the trimmed, case-folded, whitespace-collapsed name with each **active** sponsor's name. Exactly one match → the suggestion value is that sponsor's snapshot (with `sponsorId`), shown on the usual card with its quote and Use / Edit / Dismiss. No match or more than one → no suggestion; the drop is counted with new reason `sponsorNotOnList` (`shared/src/ports/ai.ts` `AI_DROP_REASONS`). The question then stays a gap in the guided list, as any unanswered question does.
- In mock directory mode the old behaviour stays (a typed-name suggestion).
- AI never creates a sponsor and never writes the answer; a person must press Use (AI-1, AI-2). `mayReachModel` excludes `approvedSponsor` like `person`.

### 3.6 Frontend
| Piece | Responsibility |
|---|---|
| `services/sponsorService.ts`, `hooks/queries/useSponsors.ts` (new), `config/api.ts` | `useApprovedSponsors` (staleTime 5 min, key `SPONSORS_QUERY_KEY`), `useAdminSponsors`, `useCreateSponsor`, `useUpdateSponsor`, `useSponsorHistory`, `usePutIntakeContact` |
| `components/fields/SponsorContext.tsx` (new) | Like `DirectoryContext`: `{ source: { list(): Promise<SponsorListDto> }, directoryForTesting: boolean }`; default source is the service, default `directoryForTesting` false. Tests pass a fake |
| `components/fields/AppSponsorField.tsx` (new) | The control for `approvedSponsor` (one type, one control). In `directoryForTesting` it renders `AppPersonField` under the mock note. Loads the list through the source with TanStack Query |
| `components/fields/registry.ts` | `approvedSponsor: { Control: AppSponsorField, format: formatSponsor }`; `formatSponsor` = "Name · email" with `sponsorId`, else `formatPerson` (so old typed answers still read "(Not checked against the directory)") |
| `components/renderer/AppFormRenderer.tsx` | Optional prop `sponsorFacts?: SponsorFacts`, passed into `viewComplete`, so Continue, the error summary and Check and send are blocked with the message |
| `pages/Intake/IntakeForm.tsx`, `DescribeIdea.tsx` | Build facts from `useApprovedSponsors` (active ids) and the capability, **only while the request is in a stage of kind `draft`**; pass them to the renderer and to the AI page's own `viewComplete` |
| `components/layout/RootLayout.tsx` | Wraps the outlet in `SponsorProvider` with `directoryForTesting` from `useMe().capabilities`; adds nav item "Sponsors" (`/admin/sponsors`) to `ADMIN_NAV` |
| `pages/Admin/Sponsors.tsx`, `components/admin/sponsors/SponsorForm.tsx`, `IntakeContactPanel.tsx` (new); `router/routes.tsx` | The admin screen, behind `AdminOnly` |
| `platform/mock/controls/controlWords.ts`, `TestControls.tsx` | The "Sponsor picker" switch |

No new SCSS, no new library, no pixel literal outside `theme/`; wrappers `AppButton`, `AppBadge`, `AppMessageBar`, `AppRadioGroup`, `AppDisclosure`, `AppPanel`, admin `CommitInput`-style inputs as `RequestTypes.tsx` uses.

### 3.7 The sponsor field: states and exact wording
Label, "(required)", help and errors come from `AppFieldFrame` as for every field.

| State | What is shown (exact text) |
|---|---|
| Empty, list loaded | Combobox; under it the hint (in `aria-describedby`): "Type a name, title or department, or open the list. Only approved sponsors are listed." Button: "Show all approved sponsors". Below: disclosure "My sponsor is not on the list" (closed) |
| Loading | Status: "Loading the approved sponsors…" |
| List open, no text | Options in name order. Status: "‹n› approved sponsors. Type to narrow the list." ("1 approved sponsor.") |
| Typing | Filter on name, title, department, email (contains, case-insensitive), no minimum length, no debounce (the list is local). Status: "‹n› sponsors match." / "1 sponsor matches." |
| Option | Line 1 the name; line 2 "‹title›, ‹department› · ‹email›". Accessible name "‹name›, ‹title›, ‹department›, ‹email›" |
| No match | Status: "No approved sponsor matches “‹text›”. Check the spelling, or try their title or department." The contact message (below) is shown open, not folded |
| Empty list (no active sponsors) | "There are no approved sponsors yet." plus the contact message, open |
| List failed | Status: "The sponsor list could not be loaded." Button "Try again". Line: "Your answers are saved. You can come back and choose a sponsor later." |
| Chosen | Chip "‹name› · ‹title›, ‹department› · ‹email›" with icon button "Remove ‹name›" and ghost button "Change" (as the person field) |
| Chosen, no longer approved (draft) | The chip stays, followed by the text marker "No longer an approved sponsor"; the inline error "‹name› is no longer an approved sponsor. Choose another sponsor from the list." |
| Chosen another way (old typed or directory answer, mock mode off) | Chip as today with "(Not checked against the directory)"; the inline error "“‹name›” is not on the approved list. Choose your sponsor from the list." |
| Mock directory mode | Line above the old picker: "Directory search (mock testing only). Turn it off in Test controls to use the approved list." then `AppPersonField` unchanged |
| Read-only (staff, sent requests, check page) | `formatSponsor`; no marker for inactive (requirement 5: the name stays) |

**Contact message** (in the disclosure, and open in the no-match and empty states):
- Contact set: "Only sponsors on the approved list can be chosen. To have your sponsor added, contact ‹name› at ‹email›. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later." (‹email› is a `mailto:` link.)
- Contact not set: "Only sponsors on the approved list can be chosen. To have your sponsor added, contact the intake team. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later."
The form's own "Save and finish later" is the way out; the field adds no second save button (one primary per screen).

Server messages: field errors use the 3.2 messages; the submit refusal lists the same message, so the check page's reason and the inline error read alike.

### 3.8 Accessibility of the picker (recommended Q10 option a)
- Editable combobox with list autocomplete (WAI-ARIA APG pattern), the pattern `AppPersonField` already uses: `role="combobox"` on the input, `aria-autocomplete="list"`, `aria-expanded`, `aria-controls` the listbox, `aria-activedescendant` for the highlighted option; focus never leaves the input.
- Keys: Down Arrow opens the full list (or moves down), Alt+Down opens without moving, Up moves up (both wrap), Enter chooses, Escape closes, a second Escape clears the text, Tab leaves without choosing. "Show all approved sponsors" is a real button for people who do not know a list exists (Discoverability).
- Status messages in one polite live region; nothing is announced per keystroke except the count after the filter settles (one update per change).
- The error summary link focuses the combobox (`focusQuestion` already targets `[role="combobox"]`).
- Inactive and "not on the list" are said in text, never by colour alone; targets at least 24 px; no motion. axe in every state of 3.7.

### 3.9 The admin screen `/admin/sponsors` (admin only)
| Element | Exact text and behaviour |
|---|---|
| Title | "Approved sponsors" |
| Intro | "Submitters choose their sponsor from this list. Only active sponsors can be chosen. Inactive sponsors stay on requests that already name them." |
| Primary action | "Add a sponsor" (hidden while the form is open; the form's "Save sponsor" is then the one primary) |
| Find | Input "Find a sponsor"; `AppRadioGroup` "Show": "All" (default), "Active", "Inactive" |
| Table | Hidden caption "Approved sponsors"; columns Name, Title, Department, Work email, Status, Last changed, and an "Edit" button (accessible name "Edit ‹name›"). Status: `AppBadge` "Active" (success) or "Inactive" (neutral). Sample records: `AppBadge` "Sample" (info) with title "Made-up sample data for local testing." Last changed: "‹date› by ‹name›" |
| Empty list | "No sponsors yet. Submitters cannot send a request until at least one sponsor is added." |
| No match | "No sponsors match “‹text›”." / "No inactive sponsors." / "No active sponsors." |
| Form | Heading "Add a sponsor" or "Edit ‹name›". Fields "Name", "Work email" (hint "Each sponsor needs a different email."), "Department", "Title", "Status": "Active: submitters can choose this sponsor" / "Inactive: stays on requests that already name this sponsor, but cannot be chosen". Buttons "Save sponsor", "Cancel". Disclosure "Changes to ‹name›" loads the history on open: "Added by ‹name›, ‹date›", "Changed ‹fields› by ‹name›, ‹date›", "Made inactive by ‹name›, ‹date›", "Made active again by ‹name›, ‹date›" |
| Field errors | "Enter the sponsor's name." · "Enter a work email, for example name@example.org." · "Enter the department." · "Enter the title." · "Use 120 characters or fewer." · "‹email› is already used by ‹other name›. Each sponsor needs a different email." |
| Conflict | `AppMessageBar` warning, title "Someone else changed this sponsor since you opened it." text "Their version is shown now. Make your change again." |
| Done (polite status) | "‹name› added." · "‹name› saved." · "‹name› is now inactive. Drafts that name them cannot be sent until another sponsor is chosen." · "‹name› is active again." |
| Contact panel | Heading "Who submitters contact to add a sponsor". Unset: "Not set. Submitters are told to contact the intake team, with no name or email." Fields "Name or team" (hint "For example, Intake team"), "Email". Buttons "Save contact", "Remove contact". Errors "Enter a name or team." · "Enter an email address, for example intake@example.org." Done: "Contact saved." · "Contact removed." |

No confirmation on deactivate: it is reversible (Tolerance), and the done message says the effect. HCI traceability: Perceptibility (status in words, who and when), Feedback (errors beside the box), Synthesizability (history), Constraints (no delete), Consistency (same table and form pattern as Request types).

### 3.10 Local mock, test switch and sample data
- **Test switch** "Sponsor picker" (server-side, `LOCAL_CONTROL_VALUES.sponsorPicker`): values "Approved list" (default) and "Directory search (mock testing only)". About text: "Changes how the sponsor question is answered on this local run. The approved list is how the app works for real. Directory search is the old picker, kept for testing only." "Turn all off" returns it to Approved list. The browser-only "Directory up/down" switch stays and matters only in directory mode.
- **Sample sponsors** (all made up, `sample: true`, fixed ids so seed code can name them), created when the sponsor list is empty, before the scenarios run:

| id | Name | Title | Department | Work email | After seeding |
|---|---|---|---|---|---|
| `sample-sponsor-morgan-ellis` | Morgan Ellis | Chief Nursing Officer | Nursing Administration | morgan.ellis@example.org | Active |
| `sample-sponsor-maria-gomez` | Maria Gomez | Director of Nursing Informatics | Nursing Informatics | m.gomez@example.org | Active (matches the idea-box example) |
| `sample-sponsor-marcus-lee` | Marcus Lee | Director of Pharmacy | Pharmacy | marcus.lee@example.org | Active |
| `sample-sponsor-priya-raman` | Priya Raman | Chief Data Officer | Data Science | p.raman@example.org | Active |
| `sample-sponsor-daniel-okafor` | Daniel Okafor | Chair of Surgery | Surgery | d.okafor@example.org | Active |
| `sample-sponsor-hannah-berg` | Hannah Berg | Chief Compliance Officer | Compliance | h.berg@example.org | Active |
| `sample-sponsor-riley-chen` | Riley Chen | Vice President, Facilities | Facilities | riley.chen@example.org | Made inactive at the end of the seed, as Ada Park |

  Names and emails reuse the existing mock directory and seed names; all are invented, example.org only.
- **Sample intake contact** (labelled sample): "Intake team (sample)", intake.team@example.org. A deployed build ships it empty.
- **Seed order** (`seed/index.ts`): bootstrap → `ensureSampleSponsors` and the sample contact → scenarios → path scenarios → deactivate Riley Chen (only if this run created it) → sample draft.
- **Scenario answers**: every `{displayName, manual: true}` sponsor becomes `sampleSponsorAnswer('morgan-ellis')` (a snapshot built from the fixed record) in `submitter.ts`, `ba.ts`, `review.ts`, `paging.ts`, `paths/drive.ts`, `smoke/run.ts`; `SAM_MORE_INFO` keeps Riley Chen (chosen while active). `synthetic.ts` returns the Morgan Ellis snapshot for `approvedSponsor`.
- **Personas**: none is a sponsor and none changes. Ada Park (admin) is the only one who can open the sponsor screen.
- **The 38 paths** keep working: they open requests by title, and every seeded request still sends because its sponsor was active when sent. Specific checks: P01 (Noor picks from the list), P02 (AI suggests Maria Gomez, matched), P04 (Sam reaches the sponsor step), P05 (blocked only by the AI follow-up, as before; its sponsor is active), P06 (Riley Chen is now inactive; the name stays and Sam can still reply, see Q2), P36 (note gains the sponsor switch).
- **New paths**: P39 "Send a draft whose sponsor is no longer approved" (sam-ortiz, edit, new draft "Quiet-hours lighting on inpatient units", round 1 complete, sponsor Riley Chen saved while active); P40 "Add, edit and make a sponsor inactive; set who submitters contact" (ada-park, new screen `sponsors`); P41 "Your sponsor is not on the list: read what to do and save for later" (noor-haddad, newRequest, note: type a name not on the list, for example "Taylor").

### 3.11 Migration of existing sample requests (recommended Q9 option a)
- After the build, a local reset rebuilds all sample data on the approved list (D-62: the data is mock data for the feedback cycle). Nothing in the cloud holds data yet.
- A local store that is not reset keeps working: its published version 1 still has `strat.sponsor` of type `person`, so its requests and drafts behave as today; sent requests keep their typed names. An admin who changes the answer type in the editor and publishes gets a new version; an existing draft moved to it with "Move to another version" (D-28) passes shape checks, then is blocked at Check and send with "“‹name›” is not on the approved list. Choose your sponsor from the list." No answer is rewritten silently.

## 4. Alternatives considered
### 4.1 Where the list lives
- **(chosen) App-wide reference data in the table.** Changes take effect at once on every draft.
- *Options list inside the definition (on the question).* Rejected: versioned with publish, so a sponsor added after a draft started could not be picked on that draft (D-28), and every change would need a publish.
- *The directory with an "approved" group (Graph).* Rejected for now: Graph is parked (T32), and the Director asked for an admin-managed list.

### 4.2 How the question says "approved list" (Q5)
- **(recommended) A new field type `approvedSponsor`**, answer = `PersonAnswer` plus `sponsorId` and a snapshot. One type, one control (HCI Affordances); one registry entry (the documented extension point); the rule keys on the type, never on `strat.sponsor`.
- *A source setting on `person` (`personSource: 'directory' | 'approvedList'`).* Rejected: one field type would render two different controls, breaking "one field type renders as one fixed control, everywhere"; and a cloud definition could still choose the directory, against requirement 3.
- *A `singleChoice` whose options are filled at run time.* Rejected: choice options are definition data an admin publishes; dynamic options would break the linter, routing type checks and D-28.

### 4.3 Where "on the list and active" is enforced
- **(chosen) Shape in `validate.ts`; list rule in a separate pure function fed with facts**, used by both the browser and the server. Keeps `validateAnswer` pure and lets upgrades and sent requests pass shape checks.
- *Inside `validateAnswer` with data.* Rejected: every caller (upgrade, doors, carried values) would need the list, and a sent request would turn invalid when a sponsor retires.

### 4.4 AI (Q8)
- *(a) Drop the sponsor from prefill.* Simple, but loses a correct suggestion when the description names an approved sponsor.
- **(b, recommended) Match the quoted name to an active record after the reply; never send the list.**
- *(c) Send the list to the model to choose from.* Rejected: names leave the app for no gain (D-58 spirit, `aiExcluded`), and it invites a confident wrong pick.

### 4.5 Other rejected ideas
- Delete instead of inactive: breaks requirement 5. No delete is built.
- A confirmation dialog on deactivate: reversible action, so a done message is enough.
- Showing admins how many drafts name a sponsor: needs a scan of submissions; not built (could be a later GSI).

## 5. Risks
| Risk | Effect | Mitigation |
|---|---|---|
| The list is empty or incomplete at go-live | No submitter can send (requirement 4) | Admin empty-state text says so; contact message; sample data locally; a go-live checklist item (PM) |
| No contact set | Message has no name or email | Generic wording still names "the intake team"; admin panel says "Not set" |
| A sponsor retires while many drafts name them | Those drafts block at Check and send | Inline error with the fix; done message tells the admin the effect |
| Two sponsors share a name | AI match ambiguous; picker confusing | AI suggests nothing on ambiguity; options show title, department, email; email is unique |
| Directory mode left on locally | Testers see the old picker | Test controls count "n on"; the mock note sits above the picker; deployed build cannot turn it on |
| Snapshot goes stale (title changes) | Past request shows the old title | Intended: it records who was named then; admin list shows the current record |
| Adding a field type touches many exhaustive switches | Compile breaks mid-build | Task AS-1 updates every switch in one task, with behaviour identical to `person` until later tasks |
| Sponsor emails readable by every signed-in person | Work emails of sponsors exposed to staff app users | Same data the directory shows; Q3 lets the Director restrict |
| Seed runs real use-cases | Seed fails if sponsors are created after scenarios | Fixed order in 3.10, covered by `seed.test.ts` |

## 6. Test plan
- **Shared:** `validate` shape cases for `approvedSponsor`; `sponsorProblem` (active, inactive, no id with and without `directoryAllowed`); `viewComplete` with and without `sponsors`; lint accepts the type and rejects it in computed routing; a test fails if `engine/answers/sponsor.ts` holds a question-id literal; matrix rows for `readSponsors` and `manageSponsors`.
- **Adapters:** sponsor and settings contract suites run against the table adapter (in-memory `ItemTable`) and the fake: create, duplicate email 409, update with stale version 409, email change frees the old email, history order, list paging past one page.
- **Routes (security surface):** for each of the six new routes: 401 without a persona, 403 for submitter, BA and reviewer on admin routes, 400 per Zod rule, success shape written, 409 cases, 500 path. `GET /api/sponsors` never returns inactive records or `sample`/audit fields to non-admins. The route sweep includes the new rows.
- **Submission rules:** save with an active id stores the server snapshot even when the client sent another name; inactive or unknown id 400 with the message; no id 400 unless the switch is on; submit refused with the reason when the sponsor became inactive after saving; respondInfo on a request with an inactive sponsor succeeds; `transitionActions` reports the reason; accepting an AI sponsor suggestion follows the same rules.
- **AI:** `matchSponsor` cases (case and spaces, inactive ignored, two matches none); prefill with "Maria Gomez would be the sponsor." yields a suggestion with `sponsorId`; unknown name yields `sponsorNotOnList` drop; the request to the model contains no sponsor name from the list.
- **Frontend:** `AppSponsorField` every state of 3.7 with exact texts; keyboard walk (open, filter, arrows, Enter, Escape twice, Tab); axe per state; mock mode renders `AppPersonField`; renderer blocks Continue and Check and send with `sponsorFacts`; Intake pages pass facts only in a draft stage; admin page: access (non-admin sees "This page is not available to you."), add, duplicate email beside the box, edit, deactivate message, conflict bar, history, contact panel, keyboard walk, axe; standing-notices and density tests pass.
- **Seed:** `seed.test.ts` (sponsors before scenarios, Riley inactive at the end, contact sample), `paths.test.ts` resolves 41 paths, smoke run passes.
- **Browser QA (qa-tester):** P01, P02 (with key), P04, P05, P06, P36, P39, P40, P41 at 1440x900 and 400% zoom; VoiceOver smoke of the picker; cognitive walkthrough of "sponsor not on the list" (will they see the message, know what to do, find Save and finish later).

## 7. Task breakdown for builders
Every builder loads `.claude/skills/stack-conventions` and `docs/design/DESIGN-SYSTEM.md`. Tests first. No new SCSS, no new dependency, no pixel value outside `theme/`, no real names or emails, no question-id literal outside seed and seed tests. Never read `.env` or `secrets.enc.env`; never touch ports 8000, 3001, 5173; never run `npm run local:reset`.

| Id | Goal | Files owned | Wave | Acceptance criterion (the tests) |
|---|---|---|---|---|
| AS-1 | Add the `approvedSponsor` type and its pure rule, with every exhaustive switch updated so all workspaces still compile | `shared/src/definitions/types.ts`, `registries.ts`, `shared/src/engine/answers/validate.ts`, `complete.ts`, `effective.ts`, `index.ts`, `sponsor.ts` (new), `sponsor.test.ts` (new), `answers.test.ts`; `backend/src/ai/jsonSchema.ts`, `ai/tasks/doorDraft.ts`, `ai/sourceText.ts`, `backend/src/usecases/admin/itemSchemas.ts`; `frontend/src/components/admin/QuestionEditor.tsx`, `NewQuestion.tsx`, `conditionModel.ts`, `frontend/src/components/fields/PhiCaption.tsx` | 1 | Shared cases of section 6; `TYPE_NAMES.approvedSponsor` = "Approved sponsor (from the list)"; backend treats it as `person` everywhere (not sent to AI, name-only schema); `npm run typecheck` at the root passes except `frontend/src/components/fields/registry.ts`, `backend/src/ai/tasks/prefill.ts` and `backend/src/local/seed/scenarios/synthetic.ts`, which AS-8, AS-6 and AS-7 own (listed as the only expected errors); all existing tests pass |
| AS-2 | Shared API types, ports and policy | `shared/src/api/sponsors.ts` (new), `shared/src/ports/sponsors.ts` (new), `ports/index.ts`, `ports/ports.test.ts`, `shared/src/policy/matrix.ts`, `policy.ts`, `matrix.test.ts` | 1 | Types of 3.2; `can('manageSponsors')` admin only, `can('readSponsors')` any signed-in; matrix test encodes both rows; ports test lists `SponsorStore`, `SettingsStore` |
| AS-3 | Table storage and contract suites | `backend/src/adapters/table/mappers/keys.ts`, `mappers/sponsors.ts` (new), `mappers/mappers.test.ts`, `repositories/TableSponsorRepository.ts`, `TableSettingsRepository.ts` (new), `repositories/sponsors.contract.test.ts` (new), an in-memory fake beside the other fakes | 2 | Keys exactly as 3.1 (table comment updated); contract cases of section 6 pass for adapter and fake; no GSI added (`schema.test.ts` unchanged) |
| AS-8 | Sponsor field, context, service and hooks | `frontend/src/components/fields/AppSponsorField.tsx`, `SponsorContext.tsx`, `AppSponsorField.test.tsx` (new), `fields/registry.ts`, `fields/index.ts`, `fields/registry.test.tsx`; `frontend/src/services/sponsorService.ts`, `hooks/queries/useSponsors.ts` (new), `config/api.ts`; Gallery entry in `pages/Gallery/*` | 2 | Every state and text of 3.7 and key of 3.8 with a fake source; mock mode shows the note and `AppPersonField`; `formatSponsor` cases; registry test covers the type; axe clean; Gallery shows the field |
| AS-11 | Sponsor picker test switch and capability | `shared/src/api/localControls.ts`, `shared/src/api/me.ts`, `backend/src/local/controls/state.ts`, `state.test.ts`, `backend/src/local/faults/capabilities.ts`, `faults.test.ts`, `frontend/src/platform/mock/controls/controlWords.ts`, `TestControls.tsx`, `TestControls.test.tsx` | 2 | Switch values, default and "Turn all off" as 3.10; capability true only when `directory`; texts of 3.10; onCount counts it |
| AS-4 | Sponsor and contact API, wired locally | `backend/src/usecases/sponsors/*` (new), `backend/src/functions/sponsors/list.ts`, `functions/admin/sponsors*.ts`, `functions/admin/sponsorSchemas.ts` (new) and their tests, `backend/src/http/routes.manifest.ts`, `routes.registry.ts`, `compose.ts`, `http/types.ts`, `backend/src/local/deps.ts`, `deps.test.ts` | 3 | Route cases of section 6 (401, 403, 400 per rule, 409, success, 500); manifest rows exactly as 3.3; route sweep passes; events written with actor; inactive never in `GET /api/sponsors` |
| AS-9 | Forms use the facts; provider and nav | `frontend/src/components/renderer/AppFormRenderer.tsx`, `renderer/renderer.test.tsx`, `frontend/src/pages/Intake/IntakeForm.tsx`, `DescribeIdea.tsx`, `IntakeForm.test.tsx`, `KeyboardWalk.test.tsx`, `GuidedAiIntake.test.tsx`, `AiMode.test.tsx`, `components/layouts/GuidedLayout.test.tsx`, `components/layout/RootLayout.tsx`, `frontend/src/test/renderWithProviders.tsx`, `test/fakeSubmissionApi.ts` | 3 | Inactive or unlisted sponsor blocks Continue, error summary and Check and send with the 3.2 message in a draft; not blocked in `moreInfo`; facts absent when the list fails; admin nav shows "Sponsors"; the Intake tests pass with the sponsor chosen from the fake list; `standingNotices` passes unchanged |
| AS-10 | Admin sponsors screen | `frontend/src/pages/Admin/Sponsors.tsx`, `Sponsors.test.tsx`, `SponsorsKeyboard.test.tsx` (new), `pages/Admin/index.ts`, `frontend/src/router/routes.tsx`, `components/admin/sponsors/SponsorForm.tsx`, `IntakeContactPanel.tsx` (new), `frontend/src/test/fakeSponsorAdminApi.ts` (new) | 3 | Every text and state of 3.9; access refused for non-admins; duplicate email and conflict bodies shown as specified; keyboard walk; axe clean |
| AS-5 | Enforce the rule on answer writes and submit | `backend/src/usecases/submissions/sponsorFacts.ts` (new), `saveAnswers.ts`, `transition.ts`, `response.ts`, `backend/src/usecases/ai/decideSuggestion.ts`, `decideSuggestionsBatch.ts`, and their tests | 4 | Submission-rule cases of section 6; from-stage kind `draft` decides, no transition id literal; client-sent names ignored |
| AS-6 | AI matching | `backend/src/ai/tasks/prefill.ts`, `backend/src/ai/sponsorMatch.ts` (new), `backend/src/usecases/ai/runJob.ts`, `shared/src/ports/ai.ts`, and tests | 4 | AI cases of section 6; prompt version bumped to `prefill@3`; drop reason `sponsorNotOnList` counted in history metadata |
| AS-7 | Sample data, help text and paths | `shared/src/definitions/seed/bank.ts`, `seed/seed.test.ts`; `backend/src/local/seed/sampleSponsors.ts` (new), `seed/index.ts`, `seed.test.ts`, `scenarios/submitter.ts`, `ba.ts`, `review.ts`, `paging.ts`, `paths.ts`, `synthetic.ts`, their tests, `seed/paths/drive.ts`, `paths/catalog.ts`, `backend/src/local/smoke/run.ts` | 5 | `strat.sponsor` type `approvedSponsor` with the help approved in Q11; seed cases of section 6; 41 paths resolve; no manual sponsor remains in seed code; every name and email of 3.10 and nothing else |
| AS-12 | Documents | `docs/design/DESIGN-SYSTEM.md` (field table, sponsor field, admin screens), `docs/demo/TEST-GUIDE-use-cases.html` (P36, P39 to P41) | 6 | Text matches the built screens |
| AS-13 | Browser QA (qa-tester, read-only) | `docs/qa/QA-approved-sponsors.md` | 6 | Section 6 browser checklist, each item with evidence |

**Waves:** wave 1 AS-1, AS-2 (disjoint). Wave 2 AS-3, AS-8, AS-11 (disjoint). Wave 3 AS-4, AS-9, AS-10 (disjoint: backend http and local wiring; renderer, Intake and layout; Admin pages and router). Wave 4 AS-5, AS-6 (disjoint use-case files). Wave 5 AS-7. Wave 6 AS-12, AS-13. Root typecheck must be green from the end of wave 5 onward; within waves 1 to 4 only the three files named in AS-1 may fail typecheck (AS-8 fixes the registry in wave 2; AS-6 fixes `prefill.ts` in wave 4; AS-7 fixes `synthetic.ts` in wave 5). If the PM prefers green after every wave, move `prefill.ts` and `synthetic.ts` into AS-1 (a one-line `case`) and let AS-6 and AS-7 own them later.

## 8. Contradictions with existing requirement rows and documents
1. **D-12** "Person field: University directory search": superseded for the sponsor by D-64 point 3. The PM should mark D-12 as amended.
2. **D-33** "Sponsor not found or directory down: typed name and email, stored as not checked": contradicts D-64 points 3 and 4 (no typing; cannot continue). It survives only in mock directory mode.
3. **Integrations** "Microsoft Graph directory search for the person field (executive sponsor)": no longer needed for the sponsor; Graph is needed only if Q6 option (b) is chosen.
4. **Users and access rules**: the Admin row lists "edit and publish definitions" but not managing sponsors; **Data entities** lacks "Approved sponsor" and "Intake contact". Both need a row.
5. **D-58** puts contacts inside definitions (per door). The intake contact here is an app-wide setting outside definitions (Q4). Not a conflict with D-58's rule (admin-configured, shipped empty), but a new place.
6. **Seed help text of `strat.sponsor`** ("Choose them from the directory, or type their name and work email.", from `ARCH-guided-ai-intake` Q5, now in `bank.ts`) is wrong once the list is required. New wording in Q11.
7. **D-64** says "The sample name in the idea-box example text stays until then." With Maria Gomez in the sample list the text can stay and still work; if the Director prefers no named person in the example, it must change.
8. **HCI "Learned helplessness: no silent failures and no dead ends"** against D-64 point 4 ("cannot continue"). Mitigated: the block says why and what to do, and the draft is saved. The Director accepted this in O-35.
9. **`DESIGN-SYSTEM.md`** person-field row and the `AppPersonField` header ("Nobody is blocked") describe the old behaviour; AS-12 updates the design system; the person field itself stays for mock mode.
10. **`ARCH-guided-ai-intake.md`** walkthrough step 6 ("Existing: directory, typed fallback") is out of date.
11. Pre-existing: `CLAUDE.md` mentions a fluentui MCP server; `DESIGN-SYSTEM.md` and the skill say no MCP. This plan used none.

## 9. Verified and assumed
**Verified by reading code:** every path in 1.2; the exhaustive switches listed; `viewComplete` call sites; `saveAnswers` validation order; `transitionActions` and `extraBlockReasons`; manifest and pipeline gating; matrix rows for admin actions; single-table keys; prefill rule 7 and the `{displayName, manual}` conversion; the browser-only directory switch; door `Contact` type; seed sponsor values and the 38-path catalog; `Capabilities` literals in five frontend fakes (hence the optional field).
**Assumed:** the in-memory `ItemTable` used in backend tests supports transactions with conditions as the table adapter does (the existing repositories rely on it); the list stays small enough (hundreds) for a single-partition query and client-side filtering; the cloud composition root (parked) will mirror `local/deps.ts`.

## 10. Questions for the Director
Each has options, a recommendation and why. Nothing here is decided until you answer.

**Q1. How is "directory picker for mock testing only" switched?** (a) Per environment, with a local test switch: the cloud always uses the approved list and has no switch; a local run has a "Sponsor picker" switch in Test controls, default **Approved list**, with "Directory search (mock testing only)" as the other value. **Recommended:** testers see the real behaviour by default, and nothing in a deployed build can turn the directory on. (b) Per admin setting stored in the app. Cost: an admin could turn the directory on in the cloud, against point 3. (c) Per question in the definition (`person` versus `approvedSponsor` chosen by the admin). Cost: same risk; and the local default would depend on the definition. Sub-question: should `A person` (directory) stay in the admin's answer-type list in a deployed build? Recommended: keep it (other future questions may name a person), but no seeded question uses it.

**Q2. What happens when a chosen sponsor becomes inactive?** Draft: (a) the answer stays, marked "No longer an approved sponsor"; sending is blocked with "‹name› is no longer an approved sponsor. Choose another sponsor from the list." **Recommended:** nothing disappears silently and the fix is in view. (b) Clear the answer automatically. Cost: silent loss (Learned helplessness). (c) Let it be sent. Cost: breaks point 5 ("can no longer be picked"). Sent request: (a) unchanged; the name stays everywhere, the submitter can still reply to the analyst, staff steps are not blocked. **Recommended:** point 5. (b) Also block the reply to an analyst (respondInfo) until a new sponsor is chosen. Cost: a request already with the intake team gets stuck on a list change.

**Q3. Who may view and edit the list?** (a) Edit: Admin only (`manageSponsors`, checked in every admin handler). View the full list with inactive and history: Admin only. Any signed-in person reads the active list (name, email, department, title) for the picker (`readSponsors`). **Recommended:** matches today's admin screens and keeps one gate. (b) Admin and BA edit. Cost: a second role on admin screens. (c) A new Azure AD group "Sponsor managers". Cost: another O-2-style group to create. Also say whether the picker should hide emails from submitters (recommended: show them, to tell people apart).

**Q4. Does the "contact the intake team" message use admin-configured contact details?** (a) A new app-wide setting "Who submitters contact to add a sponsor" (name or team, email) on the sponsor admin screen, shipped empty; when empty the message says "contact the intake team" with no name or email; locally a labelled sample contact (example.org). **Recommended:** follows D-58 (admin-configured, never in code) and there is no app-wide contact today. (b) Reuse a door's contacts (for example Innovation's door profile). Cost: door contacts live in definitions and mean something else. (c) No contact details, generic text only. Cost: the submitter must find the team themselves.

**Q5. How is the sponsor question expressed in the form definition?** (a) A new answer type "Approved sponsor (from the list)" (`approvedSponsor`); the answer is a person answer plus the sponsor's id and a snapshot of name, email, title and department. **Recommended:** one type, one control; schema-driven; no question id in code. (b) A source setting on the existing person type. Cost: one type with two controls; a definition could pick the directory in the cloud. (c) A choice question filled at run time. Cost: breaks how options, routing checks and versions work.

**Q6. How is an approved sponsor identified?** (a) The app's own id per record, email unique (case-insensitive), no link to the directory. **Recommended:** works now without Graph; email stops duplicates. (b) The directory object id, records created by picking from the directory. Cost: needs Graph (parked T32) and an Azure permission. (c) Email as the key. Cost: an email change becomes a new sponsor and breaks the link from past requests. Optional later: an empty `oid` field reserved for when Graph arrives.

**Q7. Sample data.** (a) The seven made-up sponsors of 3.10 (example.org, six active, Riley Chen inactive after seeding), a labelled sample contact, every seeded request switched to a listed sponsor, one new draft with the inactive sponsor, and three new paths (P39 to P41); no persona changes. **Recommended:** every path still works after a reset and each new rule can be seen. (b) Sponsors only, no inactive one and no new paths. Cost: point 5 and the block cannot be seen without setting them up by hand. (c) No sample sponsors. Cost: nobody can send a request locally until an admin adds one.

**Q8. AI prefill of the sponsor.** (a) Stop suggesting a sponsor. (b) Suggest only when the name quoted from the description matches exactly one active sponsor; the list is never sent to the AI; otherwise no suggestion; the person still presses Use. **Recommended:** keeps a useful suggestion, AI cannot invent a sponsor, no extra names leave the app. (c) Send the list to the AI to choose. Cost: names sent to the AI and a risk of a confident wrong pick.

**Q9. Migration of existing sample requests.** (a) Rebuild the local sample data with a reset after the build; a store that is not reset keeps its old version as it is, and drafts moved to a new version are blocked at sending until a listed sponsor is chosen. **Recommended:** the data is mock data (D-62), the cloud holds none, nothing is rewritten silently. (b) A one-off conversion that matches typed names to listed sponsors. Cost: code that runs once, and guesses on names. (c) Leave everything, including new drafts on the old version. Cost: point 3 is not met on those drafts.

**Q10. The picker's accessibility pattern.** (a) The editable combobox with a filtered list, a "Show all approved sponsors" button, and every state worded as in 3.7 and 3.8 (WAI-ARIA combobox, keyboard, polite counts, contact message in text). **Recommended:** same pattern as the current person field, works for long lists, discoverable for first-time users. (b) A select-only dropdown. Cost: no filtering on a long list; a new wrapper. (c) Radio buttons listing every sponsor. Cost: unusable past a handful of sponsors.

**Q11. New help text for the sponsor question** (definition text, in `bank.ts`). (a) *"Why we ask: the intake team needs a named person who is responsible for the idea and can speak for it. Example: the director of your unit. Choose them from the list of approved sponsors. If they are not on it, contact the intake team to have them added."* **Recommended.** (b) Keep the first two sentences only. (c) Your own wording.
