# QA: test guide vs running local app

Scope: docs/demo/TEST-GUIDE-use-cases.html, paths P01 to P68, sample data as reset. Read-only: GET API routes, persona switching and page reads only. No data was changed.

Verdicts: MATCH 57, GUIDE WRONG 1, APP NOT READY 0, NOT CHECKED 10 (total 68).

## All 68 paths

| Id | Person | Request | Stage found | Step's button, available? | Verdict | Checked by |
|---|---|---|---|---|---|---|
| P01 | Noor Haddad | New request, form | none (no request yet) | Start the questions | NOT CHECKED | none (form flow is screen-only) |
| P02 | Noor Haddad | New request, AI mode | none | Draft answers with AI | NOT CHECKED | none (AI route excluded by rule) |
| P03 | Noor Haddad | Empty lists | none | n/a; Home list empty | MATCH | API (/api/submissions returns 0 items; 9 request types) |
| P04 | Sam Ortiz | Voice notes for nursing shift handoff | Draft | Send: unavailable (required answers empty) | MATCH | API |
| P05 | Jamie Doe | Sorting patient portal messages by topic | Draft | Send: unavailable (names 'What would the AI do in this idea?') | MATCH | API |
| P06 | Sam Ortiz | Linen cart tracking tags | Waiting for you | Send my answers: unavailable until a response is typed | MATCH | API |
| P07 | Sam Ortiz | Voice notes for nursing shift handoff | Draft | file 'sample-brief.pdf' clean and downloadable | MATCH | API |
| P08 | Sam Ortiz | Lobby music playlist scheduler | Withdrawn | no actions offered | MATCH | API |
| P09 | Bea Lin | Personal parking space reservations | Not taken forward (disqualified, reason recorded) | undo not probed | MATCH | API (stage and disqualification only) |
| P10 | Bea Lin | Wayfinding kiosk for the east tower | With a business analyst (unassigned) | Request more information: available | MATCH | API (assignment control not probed) |
| P11 | Bea Lin | Supply par-level reminders | With a business analyst | Request more information: available; 3 carried answers suggested | MATCH | API |
| P12 | Bea Lin | Sepsis alert tuning assistant | Being assessed | Send to domain review: unavailable; routing has 1 item pending (Innovation decision) | MATCH | API |
| P13 | Reviewer Dana Cho (Security) | Visitor badge printing for the east lobby | In domain review | Sign off: available | MATCH | API |
| P14 | Mo Tanaka (Security + Compliance) | Visitor badge printing for the east lobby | In domain review | Sign off (Security and Compliance): available | MATCH | API |
| P15 | Bea Lin | Visitor badge printing for the east lobby | In domain review | 2 clean files downloadable; 1 'infected' file with the exact guide text, not downloadable | MATCH | API |
| P16 | Bea Lin | Shift swap request board | In domain review (1 misroute flag open) | Back to assessment: available; Keep/Remove not probed | MATCH | API |
| P17 | Bea Lin | Visitor badge printing for the east lobby | In domain review | Send to governance: unavailable (Security, Compliance, AI not signed off) | MATCH | API |
| P18 | Bea Lin | Equipment loan tracking tool | In domain review | Send to governance: available | MATCH | API |
| P19 | Bea Lin | Parking permit renewal form | With governance | Record decision: unavailable until decision and date answered | MATCH | API |
| P20 | Reviewer Dana Cho (Security) | Lost-and-found log | In domain review (needs another look) | Sign off: available | MATCH | API |
| P21 | Sam Ortiz | Staff recognition nomination page | Decided | decision approved with conditions; submitter view shows domain sign-offs | MATCH | API |
| P22 | Jamie Doe | Overnight printing service for forms | Decided | decision declined, EAC, 2026-03-31 | MATCH | API |
| P23 | Sam Ortiz | Badge reader for the supply room | Decided | stage Decided (decision value not re-read) | MATCH | API |
| P24 | Jamie Doe | Meeting room booking screens | Decided | decision deferred, EAC, 2026-10-31 | MATCH | API |
| P25 | Ada Park (admin) | Staff recognition nomination page | Decided | Reopen: available | MATCH | API |
| P26 | Reviewer Dana Cho (Security) | Badge reader for the supply room | Decided (Security review closed) | Sign off: unavailable (closed); IRQ status update not probed | NOT CHECKED | API (closed state only) |
| P27 | Reviewer Dana Cho (Security) | Supply reorder dashboard | In domain review | Sign off: unavailable ('Security sign-off needs: Inherent Risk Questionnaire (IRQ) completed') | MATCH | API (screen label 'Sign-off is blocked:' not seen) |
| P28 | Reviewer Dev Patel (Data) | Supply reorder dashboard | In domain review | Sign off: unavailable until EDW intake questions answered | MATCH | API |
| P29 | Bea Lin | Vendor scheduling app | In domain review | Send to governance: unavailable (no HECVAT; attachments list empty) | MATCH | API |
| P30 | Bea Lin | Vendor invoice portal | In domain review | sample-hecvat.xlsx clean and downloadable | MATCH | API |
| P31 | Bea Lin | Vendor survey tool | In domain review | no attachments; waiver not probed | NOT CHECKED | API (waiver card not read) |
| P32 | Bea Lin | Courier tracking service | In domain review | no attachments; 'Kept outside the app' record not probed | NOT CHECKED | API (record not read) |
| P33 | Sam Ortiz | Gift shop online orders | Being assessed | no actions for submitter; Lean Business Case card not probed | NOT CHECKED | API (stage only) |
| P34 | Bea Lin | Volunteer roster app | In domain review | Back to assessment: available; 'Out of date' card not probed | NOT CHECKED | API (stage and one action only) |
| P35 | Ada Park (admin) | Request type editor | n/a | n/a (admin editor is UI-only) | NOT CHECKED | none (types list returns 9 types) |
| P36 | Sam Ortiz | Test controls | n/a | n/a (test switches not touched) | NOT CHECKED | none (page not opened) |
| P37 | Reviewer Dev Patel (Data) | Supply reorder dashboard | In domain review | Sign off: unavailable ('Data sign-off needs: EDW intake questions answered') | MATCH | API (screen text listing the empty questions not seen) |
| P38 | Bea Lin | Vendor appointment kiosk | In domain review | Send to governance: unavailable; only blocker 'HECVAT for Security attached and its result recorded' | MATCH | API |
| P39 | Sam Ortiz | Quiet-hours lighting on inpatient units | Draft | Send: unavailable with exact message 'Riley Chen is no longer an approved sponsor. Choose another sponsor from the list.' | MATCH | API |
| P40 | Ada Park (admin) | Sponsors | n/a | 7 sponsors; Riley Chen inactive; contact 'Intake team (sample)' | MATCH | API |
| P41 | Noor Haddad | Sponsor not on the list | none | n/a (typing screen is UI-only) | NOT CHECKED | API (contact text matches guide) |
| P42 | Bea Lin | Vendor agreement for a visitor badge kiosk (LGL-2026-0001) | With a business analyst | Confirm routing: present; Send to domain review: unavailable until confirmed; Legal routed | MATCH | API and screen |
| P43 | Bea Lin | Compliance check for a poster printing tool (CMP-2026-0003) | With a business analyst | Add Compliance...: present; Send to domain review: unavailable; Compliance not routed | MATCH | API and screen |
| P44 | Reviewer Lena Fox (Legal) | Software licence for a room booking tool | In domain review | Sign off: available | MATCH | API |
| P45 | Bea Lin | Data sharing terms for a parking app | With governance | Record decision: available; Legal signed | MATCH | API |
| P46 | Jamie Doe | Service terms for a shuttle tracker | Decided | no actions; decision shown | MATCH | API |
| P47 | Jamie Doe | Security review of a lab label printer | Draft | action label is 'Send' (API), unavailable until the named question is answered | GUIDE WRONG | API (screen label not seen) |
| P48 | Reviewer Dana Cho (Security) | Security reviewer queue | In domain review | queue lists 'Security review of a visitor sign-in tablet' | MATCH | API |
| P49 | Reviewer Dev Patel (Data) | Monthly supply usage extract | In domain review | Sign off: available | MATCH | API |
| P50 | Bea Lin | Security review of a room sensor hub | With a business analyst | Send to domain review: unavailable until routing confirmed; Security routed | MATCH | API |
| P51 | Reviewer Dana Cho (Security) | Security review of a visitor sign-in tablet | In domain review | Sign off: available | MATCH | API |
| P52 | Bea Lin | Compliance check for a training tracker | With a business analyst | Send unavailable until confirmed; Compliance routed | MATCH | API |
| P53 | Reviewer Cal Reyes (Compliance) | Compliance check for a staff survey tool | In domain review | Sign off: available | MATCH | API |
| P54 | Bea Lin | Design review for a supply tracking service | With a business analyst | Send unavailable until confirmed; Architecture routed | MATCH | API |
| P55 | Reviewer Art Nakamura (Architecture) | Design review for a hallway display network | In domain review | Sign off: available | MATCH | API |
| P56 | Bea Lin | Volunteer shift sign-up application | With a business analyst | Send unavailable until confirmed; Applications routed | MATCH | API |
| P57 | Reviewer Pia Olsen (Applications / Portfolio) | Cafeteria menu application | In domain review | Sign off: available | MATCH | API |
| P58 | Bea Lin | Draft reply helper for the front desk | With a business analyst | Send unavailable until confirmed; AI routed | MATCH | API |
| P59 | Reviewer Rae Kim (AI) | Meeting notes summary helper | In domain review | Sign off: available | MATCH | API |
| P60 | Bea Lin | Plan the move of the storage room | With a business analyst | Send unavailable until confirmed; Project Management routed | MATCH | API |
| P61 | Reviewer Lee Ortiz (Project Management) | Plan new visitor parking signs | In domain review | Sign off: available | MATCH | API |
| P62 | Bea Lin | Weekly clinic wait time report (EDW) | With a business analyst | Send unavailable until confirmed; Data routed | MATCH | API |
| P63 | Bea Lin | Room cleaning status lights (INN-2026-0013) | With a business analyst | Start assessment: visible and available; 1 carried answer still suggested | MATCH | API and screen |
| P64 | Bea Lin | Night-shift meal pre-order page (INN-2026-0057) | Being assessed | Confirm routing: visible; Send to domain review: unavailable until confirmed | MATCH | API and screen |
| P65 | Reviewers Rae Kim, Pia Olsen, Dev Patel, Ira Quinn, Lee Ortiz | Discharge-day reminder texts (INN-2026-0001) | In domain review | Sign off: available for all five domains | MATCH | API (screen not seen) |
| P66 | Bea Lin | Campus shuttle schedule display (INN-2026-0058) | In domain review | Send to governance: available; EAC option present | MATCH | API and screen |
| P67 | Ada Park (admin) | Prior-authorization status board (INN-2026-0004) | With governance | Record decision: available; Security, Data, PM signed off | MATCH | API (decision fields not read) |
| P68 | Sam Ortiz | Prior-authorization status board | With governance | submitter sees no actions; decision shown after P67 only | MATCH | API (post-P67 state not checked to avoid changing data) |

## GUIDE WRONG

- P47 (Security draft will not send). Current guide: "press Send to the intake team." The app's action is labelled "Send" (from the API). Corrected: "press Send." Confirm the on-screen label before the Director relies on it.

## APP NOT READY

None found. Every guide step that the API showed as blocked was blocked by a documented requirement, not by a defect.

## Not checked

- Screen not opened (API only, 63 paths): labels, banners and buttons on most pages were not read on screen; the verdicts above rest on the API responses.
- Screen checked: P42, P43, P63, P64, P66 (heading, stage, button presence and disabled state). Not opened: all other paths.
- P01, P02, P41: form and AI flows (AI route excluded by rule, no typing). P36, P35: test switches and admin editor (UI-only; not touched).
- P26 (IRQ status update), P31 (waiver card), P32 (kept-outside record), P33 and P34 (Lean Business Case card), P67 decision fields and P68 after P67 (would change data).
- P37 and P28: the screen text that lists the empty EDW questions was not read; the API gives only a generic reason.
- P27: the 'Sign-off is blocked:' label was not seen on screen.
- P23: decision value not re-read (stage Decided confirmed).
- P63 note: the catalog text says the carried answers are confirmed, but the data has one still suggested; the guide's own line ('One carried answer then needs Confirm') matches the data, so no change proposed.

## Data changes

None. Only GET requests were sent to the API. In the browser, I picked a person and used Open as links and page navigation. No Send, Confirm, Record, Start, Sign off or save button was pressed. The browser tab I opened (not the pre-existing New Tab) is closed at the end.
