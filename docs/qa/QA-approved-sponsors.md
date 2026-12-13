# QA: approved sponsors (AS-13, ARCH-approved-sponsors)

QA tester, 2026-12-13. Read-only review of the uncommitted change against `docs/architecture/ARCH-approved-sponsors.md` sections 3.2 to 3.10 and section 6. No source, test or config was edited. No git writes. `.env` and `secrets.enc.env` not read. No AI drafting button pressed. Ports 8000, 3001 and 5173 not started, stopped or restarted (the existing local mock on 5173 was used). `local`, `local:reset` and `local:smoke` not run.

## Verdict: PASS (with conditions)

No blocker and no major finding. Four minor findings (section 4). The browser walk covered the picker, the admin screen and P39 with the keyboard checks listed below. Several section 6 browser items were not checked (section 6, "not checked"), so this PASS covers the walked scope only. Director to decide whether the unchecked items are needed before GATE 2.

Reasons, in order:
1. `npm run verify` exits 0; all five workspaces green.
2. Authorization is enforced in the pipeline and in the use-cases for every sponsor route; 401 and 403 are tested for all six routes.
3. In the browser, the admin screen, the duplicate-email message, deactivation, history, edit and the contact validation all behaved as ARCH 3.9 states. A submitter is refused at `/admin/sponsors`.
4. P39 blocks Check and send with the 3.2 reason and unblocks after an active sponsor is chosen; the picker search, no-match message, "Show all approved sponsors", "My sponsor is not on the list" and keyboard selection work.

## 1. Verify run

Command: `npm run verify` at the repo root (`<project folder>`). Log: `<scratch file>`.

**Exit code: 0.**

| Workspace / step | Result |
|---|---|
| lint, typecheck (all workspaces), lint:definitions | passed |
| test:tools | 2 files, 32 tests passed |
| shared | 29 files, 1127 tests passed |
| backend | 103 files passed, 9 skipped (112); 1070 tests passed, 236 skipped (1306) |
| frontend | 101 files, 1008 tests passed |
| infra | 1 file, 1 test passed |
| build:all incl. scan:sentinel | passed ("sentinel scan clean") |

Note: the skipped counts are as reported by vitest; not investigated.

## 2. Code review

| Check | Result | Evidence |
|---|---|---|
| Every sponsor write route checks `manageSponsors`; public list checks `readSponsors` | **Pass** | `backend/src/http/routes.manifest.ts` (six sponsor rows, `action` as ARCH 3.3); `backend/test/sponsors/manifest.test.ts` pins them. Pipeline `can` plus `requireSponsorAction` in each use-case (`backend/src/usecases/sponsors/write.ts`, `list.ts`) |
| Policy matrix rows | **Pass** | `shared/src/policy/matrix.ts` (`readSponsors` `[U,Y,Y,Y,Y,Y,Y]`, `manageSponsors` `[U,F,F,F,F,F,Y]`); `shared/src/policy/policy.ts` rules |
| 401 and 403 per route | **Pass** | `backend/test/sponsors/sponsors.api.test.ts` lines 27-54: 401 for all six routes; 403 for every admin route as submitter (sam), BA (bea) and reviewer (dana), including with a bad body; "nothing was written by a refused caller". Route sweep (`backend/test/authz/routeSweep.test.ts`, `sponsorFixtures.ts`) includes the new rows |
| Question-id or transition-id literals outside seed code | **Pass** | New logic keys on field type `approvedSponsor` (`shared/src/engine/answers/sponsor.ts`, `backend/src/usecases/submissions/sponsorFacts.ts`). `'submit'` appears only in tests, pre-existing `supported.ts`, and seed fixtures. `'strat.sponsor'` appears in tests and `backend/src/local/smoke/run.ts:226` (local tooling, existing literal, not new logic) |
| Real-looking names or emails not at example.org | **Pass with note** | All added emails are example.org (`Maria.Gomez@Example.org`, `Sam.Example@Example.org`, case variants only). One test fixture uses `a@x.test` (`shared/src/engine/answers/answers.test.ts:54`); made-up, not a real domain, but not example.org. Minor, finding 4 |
| Sponsor list or emails sent to the AI | **Pass** | `mayReachModel` excludes `approvedSponsor` (`backend/src/ai/sourceText.ts`, `backend/src/ai/tasks/doorDraft.ts`). `buildPrefillRequest` receives no list; `sponsorsToMatch` runs only on the reply (`backend/src/usecases/ai/runJob.ts`). The type note tells the model "never guess a name" (`prefill.ts:79`) |
| Client-sent sponsor names trusted by the server | **Pass** | `resolveSponsorAnswer` rebuilds the snapshot from the record and ignores client `displayName`/`mail` (`sponsorFacts.ts`). Test `submissionRules.api.test.ts` covers the forged name |
| Raw Fluent components where an `App*` wrapper exists | **Pass** | There is no `AppInput`, `AppField` or `AppText` wrapper in `frontend/src/components/common/index.ts`; raw `Input`, `Field`, `Text`, `Spinner` in sponsor screens match existing admin code (`pages/Admin/RequestTypes.tsx`). Wrappers used: AppBadge, AppButton, AppDisclosure, AppMessageBar, AppRadioGroup, AppPanel, AppFieldFrame, AppPersonField |
| New SCSS or CSS files | **Pass** | `git status` shows no `.scss` or `.css` file added or changed |
| Pixel literal outside theme | **Minor** | `frontend/src/components/fields/AppSponsorField.tsx:64` `...pad('0px', '0px')`. Finding 3 |
| Role gate on the screen | **Pass** | `frontend/src/router/routes.tsx:38` `<AdminOnly><Sponsors /></AdminOnly>`; nav item only in `ADMIN_NAV` (`RootLayout.tsx:18`) |

## 3. Browser checklist (ARCH section 6)

Browser: Claude in Chrome, own tab (closed at the end). Viewport about 1512 by 821 (not exactly 1440 by 900). Personas switched on `/local/controls`. No dialogs were triggered. Only made-up example.org text typed.

State changes made in the mock during the walk (for the Director): created "Test Sponsor One" (email test.one@example.org, title "Test Title Two", department "Test Department"), now **inactive**; the intake contact was briefly set to an invalid value and restored to "Intake team (sample)" / intake.team@example.org; P39's draft now names **Hannah Berg** (chosen by keyboard), not Priya Raman as it did when I started.

| # | Item | What I did | What I saw (exact text) | Result |
|---|---|---|---|---|
| B1 | Admin screen content | Ada Park opened `/admin/sponsors` | Title "Approved sponsors"; intro "Submitters choose their sponsor from this list. Only active sponsors can be chosen. Inactive sponsors stay on requests that already name them."; "Add a sponsor"; "Find a sponsor"; radio "All / Active / Inactive"; table rows with "Active"/"Inactive" and "Sample" badges; "Last changed" "October 14, 2026 by Ada Park" | Pass |
| B2 | Contact panel, set | Viewed panel | "Who submitters contact to add a sponsor"; "Name or team" = "Intake team (sample)"; "Email" = "intake.team@example.org"; buttons "Save contact", "Remove contact" | Pass |
| B3 | Contact panel, invalid email | Typed "not-an-email", Save contact | "Enter an email address, for example intake@example.org." | Pass |
| B4 | Admin add | Add a sponsor: Name "Test Sponsor One", email "test.one@example.org", department "Test Department", title "Test Title", Save sponsor | Status: "Test Sponsor One added."; new row Active, "December 13, 2026 by Ada Park" | Pass |
| B5 | Duplicate email message | Add with "M.Gomez@example.org" (case variant of Maria Gomez's email) | Beside the box (alert): "M.Gomez@example.org is already used by Maria Gomez. Each sponsor needs a different email."; no row created | Pass (case-insensitive duplicate detected) |
| B6 | Edit | Edit Test Sponsor One, title "Test Title" to "Test Title Two", Save sponsor | Status: "Test Sponsor One saved."; row shows "Test Title Two" | Pass |
| B7 | Make inactive | Edit, Status "Inactive", Save sponsor | Status: "Test Sponsor One is now inactive. Drafts that name them cannot be sent until another sponsor is chosen."; row "Inactive" | Pass |
| B8 | History | Opened "Changes to Test Sponsor One" | "Added by Ada Park, December 13, 2026" and "Made inactive by Ada Park, December 13, 2026" (edit of title not shown in this list, see finding 5) | Pass with note (finding 5) |
| B9 | Make active again | Not done | | Not checked (time) |
| B10 | Find a sponsor filter, Active/Inactive radios | Not done | | Not checked |
| B11 | Empty list and no-match text on admin screen | Not done | | Not checked |
| B12 | Conflict bar (stale version) | Not done | | Not checked (covered by `Sponsors.test.tsx` per unit tests only) |
| B13 | Submitter opening `/admin/sponsors` | As Sam Ortiz, navigated to `/admin/sponsors` | Title "[MOCK] Not available"; text "This page is not available to you." plus "Go to your start page" | Pass |
| B14 | Picker: options and hint | P39 draft, Step 5 "Sponsor", clicked Change | Hint "Type a name, title or department, or open the list. Only approved sponsors are listed."; "Show all approved sponsors"; disclosure "My sponsor is not on the list" | Pass |
| B15 | Picker search | Typed "maria" | "1 sponsor matches."; option "Maria Gomez" / "Director of Nursing Informatics, Nursing Informatics · m.gomez@example.org" | Pass |
| B16 | No-match message | Typed "zzqx" | "No approved sponsor matches “zzqx”. Check the spelling, or try their title or department."; contact message shown open: "Only sponsors on the approved list can be chosen. To have your sponsor added, contact Intake team (sample) at intake.team@example.org. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later." | Pass |
| B17 | "Show all approved sponsors" | Cleared text, clicked the button | "6 approved sponsors. Type to narrow the list." Six options in name order (Daniel Okafor, Hannah Berg, Marcus Lee, Maria Gomez, Morgan Ellis, Priya Raman). Inactive Riley Chen and Test Sponsor One not listed | Pass |
| B18 | Choose an active sponsor | Clicked Priya Raman | "Priya Raman · Chief Data Officer, Data Science · p.raman@example.org" with "Change" | Pass |
| B19 | P39 blocked (before) | Opened P39 as Sam Ortiz, Check step | "There is a problem"; "Who is the executive sponsor or primary stakeholder responsible for this initiative?: Riley Chen is no longer an approved sponsor. Choose another sponsor from the list."; "Send to the intake team is unavailable until one question is answered correctly." | Pass |
| B20 | P39 chip marker (before) | Step 5 | Chip "Riley Chen · Vice President, Facilities, Facilities · riley.chen@example.org", "Change", text marker "No longer an approved sponsor" | Pass for marker; inline error sentence not seen on step 5 (finding 1) |
| B21 | P39 unblocked after active choice | Chose Priya Raman, opened Check | Check page lists "Priya Raman · p.raman@example.org"; "There is a problem" and the sponsor error are gone. Send not pressed | Pass |
| B22 | Keyboard-only picker | Focused "Change" with script focus, Enter; then Down, Down | Combobox `aria-expanded` false then true; `aria-activedescendant` moved to "Hannah Berg, Chief Compliance Officer …" | Pass |
| B23 | Keyboard: Escape | Escape once | `aria-expanded` false; focus stays in the combobox | Pass. Second Escape (clear text) not verified because the field was empty |
| B24 | Keyboard: Enter chooses | Down Down Enter | Step 5 shows "Hannah Berg · Chief Compliance Officer, Compliance · h.berg@example.org" with "Change" | Pass |
| B25 | Keyboard: Tab leaves without choosing | Not done | | Not checked |
| B26 | "My sponsor is not on the list" (P41) | As Noor Haddad, Form mode (not AI), Step 5, opened the disclosure, typed "Taylor" | "No approved sponsor matches “Taylor”. Check the spelling, or try their title or department."; contact message shown: "Only sponsors on the approved list can be chosen. … contact Intake team (sample) at intake.team@example.org. You cannot send this request until your sponsor is on the list. Your answers are saved, so you can come back and finish later." Screenshot reviewed: text readable, link visible | Pass (cognitive walk: the message says what to do and that answers are saved; "Save and finish later" is the way out, visible) |
| B27 | P01, P02 (AI path), P04, P05, P06, P36 | Not walked | | Not checked (time). P02 needs the AI drafting button, which is out of scope for this run |
| B28 | 400% zoom and 1440 by 900 | Not done | | Not checked |
| B29 | VoiceOver smoke | Not done (no screen reader) | | Not checked |
| B30 | axe in each state | Not run (no axe injection in browser) | | Not checked. Unit axe tests are in the frontend suite (passed in verify) |
| B31 | Sample data on the screen | Seen in B1 | Seven sponsors; Riley Chen inactive, "December 8, 2026 by Ada Park" | Pass |

Keyboard coverage is partial: B22 to B24 cover open, arrows, Enter and Escape; Tab (B25) and the second Escape were not walked.

## 4. Findings

Numbered; severity blocker, major or minor. No blocker or major found.

**1. minor: P39 Step 5 does not show the inline sponsor error sentence.**
- Where: `frontend/src/components/fields/AppSponsorField.tsx` (chosen, no longer approved state, ARCH 3.7); screen P39, Step 5 "Sponsor".
- What: the chip and the marker "No longer an approved sponsor" show, but the sentence "Riley Chen is no longer an approved sponsor. Choose another sponsor from the list." is not on the field. It appears only on the Check page ("There is a problem").
- Steps: sign in as Sam Ortiz on `/local/controls` (P39 link), open `…/edit?step=5`, read the page text.
- Expected per ARCH 3.7: the inline error beside the chip. Confirm whether this is intended before fixing.

**2. minor: no browser evidence of the second Escape clearing text.** Not a defect found; logged so the walk is complete. Unit keyboard test `SponsorsKeyboard.test.tsx` covers the admin screen; the picker keyboard test is `AppSponsorField.test.tsx`.

**3. minor: raw pixel literal outside theme.**
- Where: `frontend/src/components/fields/AppSponsorField.tsx:64` `...pad('0px', '0px')`.
- Rule: no pixel literal outside `frontend/src/theme/`. Zero value only; low impact.

**4. minor: non-example.org address in a test fixture.**
- Where: `shared/src/engine/answers/answers.test.ts:54`: `mail: 'a@x.test'`.
- Made-up and not a real domain, but the brief asks for example.org only. Change to `example.org` for consistency.

**5. minor: history does not show a title change in the walked case.**
- Where: `backend/src/usecases/sponsors/write.ts` (`updateSponsor` records `fields` via the store); UI `frontend/src/components/admin/sponsors/SponsorForm.tsx` history list.
- Observed: after editing the title (B6), the history list in the disclosure showed only "Added by …" and "Made inactive by …". The edit that changed the title is not in the list (the edit happened before the inactive change, so the list should show "Changed …" between them).
- Steps: Ada Park, Sponsors, Edit "Test Sponsor One", change Title, Save; then Edit again and open "Changes to Test Sponsor One".
- Not verified in code whether `fields` for title is recorded. Director/PM to check. Could be the history disclosure was loaded before the list refreshed; re-check once.

Items checked and passing are in section 3, not repeated here.

## 5. Risks noted (not findings)

- `backend/src/usecases/submissions/sponsorFacts.ts` (`sponsorBlockReasons`) checks only the views listed in a transition's `requires`. For the seeded round 1 view this blocks P39 as expected. A custom definition that puts an approved-sponsor question outside the required view would not block a send after the sponsor is deactivated. Not reproduced; a test case for it would close the gap.
- Test coverage for 403 names only three personas (sam, bea, dana). The matrix denies all non-admins; the gap is small.

## 6. Not checked (summary)

- Browser: B9, B10, B11, B12, B25, B27 (P01, P02, P04, P05, P06, P36), B28 (400% zoom, 1440 by 900), B29 (VoiceOver), B30 (axe in browser). Reasons: time and scope; P02 needs the AI button, which I was not allowed to press. Directory mode (the "Sponsor picker" test switch) not walked.
- Seed checks (`seed.test.ts`, paths resolving 41) and the smoke run were not run separately; they are inside `npm run verify` (shared and backend suites passed).
- Real AI calls: none made.
