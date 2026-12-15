# ARCH-domain-request-types: question sets for the eight domain request types

> Addition to `ARCH-innovation-intake-app.md` (base ARCH) and `ARCH-door-requirements.md` (ARCH-door). Nothing here replaces them.
> Requirements: REQ decisions D-3, D-7, D-56, D-62, D-64, D-65; open questions O-6, O-18 to O-27.
> Inputs read: every file in `docs/reference/` (all PDF pages, all 15 HECVAT sheets for structure only, both workbook sheets including the "Graphic" image and the cell comments, the routing-rules .docx); `shared/src/definitions/{types.ts, seed/*, library/*}`; `shared/src/lint/*`; `backend/src/usecases/admin/{bootstrap,importLibrary,draft,shared}.ts`; `backend/src/usecases/submissions/{supported,transition}.ts`; the frontend pages that read fixed ids (`IntakeForm.tsx`, `IdeaStart.tsx`, `DescribeIdea.tsx`, `Governance.tsx`, `RespondToInfo.tsx`, `requestExport.ts`); `backend/src/local/{personas.ts, seed/sampleDoors.ts}`.
> Status: DRAFT for the Director (GATE 1). Author: architect. Date: 2026-12-14.
> Privacy: no person's name, ID or email from any reference file appears here. No HECVAT question text appears here.

## 0. Words used

| Word | Meaning here |
|---|---|
| **from the document** | The document itself ties this question (or the questionnaire it belongs to) to this domain. |
| **mapping not confirmed** | No document says this question belongs to this domain. The PM or the architect chose it. Shown as a proposal. |
| **no source** | No document supplies a question. Nothing is invented. |
| **choice** | An answer type, option, required flag, page or order that the source does not give. The architect chose it. |
| round1 | The page the requester fills in (view id `round1`). |
| round2 | The page the business analyst (BA) fills in during triage (view id `round2`). |

## 1. Result in one table

| Type (id) | Questions (round1 + round2) | Status | Main source |
|---|---|---|---|
| EDW (`edw`) | 21 + 1 = 22 | **From the document** (18 EDW questions + the Data routing criterion). 3 mapping not confirmed (the common opening questions). | `EDW Intake.pdf` |
| Security (`security`) | 54 + 2 = 56 | **From the document** (53 IRQ questions: 51 new + 2 mapped to title and description; the 9 requester/contact fields are filled by the app, §3.2; + the Security routing criterion). 2 mapping not confirmed (sponsor, risk class). | `UU Catalog Item - IRQ.pdf`, `IRQ-questions.md` |
| Applications Portfolio (`applications`) | 30 + 3 = 33 | **From the document** (LBC sections). 15 of them reuse existing question ids under a mapping that is a proposal (R-D9). | `UUH Lean-Business-Case w Example_20251210.pdf` |
| Architecture (`architecture`) | 3 + 10 = 13 | **Mapping not confirmed.** Only the 2 routing criteria are from a document. Its named instrument "Quote/RFP" is a document to attach, not questions. | Routing rules; `Innovation Intake Questions.pdf` §4 |
| Compliance (`compliance`) | 3 + 6 = 9 | **Mapping not confirmed.** Only 2 routing criteria are from a document. Its named instruments "HECVAT & policy review" hold no questions for the app. | Routing rules; Innovation §6 |
| Legal (`legal`) | 3 + 3 = 6 | **Mapping not confirmed.** 2 routing criteria from a document; 1 question whose wording names legal. Its named instrument "Contract" is a document to attach. | Routing rules; Innovation §6 |
| AI (`ai`) | 5 + 3 = 8 | **Mapping not confirmed.** 1 routing criterion from a document. Its named questionnaire "AIQ" was not supplied. | Routing rules; Innovation §5, §6; D-54 |
| Project Management (`projectManagement`) | 3 + 17 = 20 | **Mapping not confirmed.** 1 routing criterion (hours) from a document. Its named instrument "NPP > Projects > Demand Requests" was not supplied. | Routing rules; Innovation §4, §5, §8 |

New question objects needed: **51** (IRQ only). Every other question is reused by its existing id.

## 2. The documents

| Document | What it is | Domain(s) it serves, with evidence | Usable questions |
|---|---|---|---|
| `EDW Intake.pdf` (2 pp.) | A short list of triage questions from the EDW team, in 5 headings. p1 says they "could apply to both innovation initiatives and standard data requests"; p2 says they decide "which team or process should engage with the customer". | EDW / Data: title "EDW Intake Questions". Workbook "Graphic" names the domain "EDW"; workbook sheet 2 cell F9 names the Data domain's instrument "DGQ". Whether this PDF **is** the DGQ is not stated (O-21). | 18 (already library item `edw-intake`: 16 asked, 2 mapped to `strat.problem` and an AI question) |
| `IRQ-questions.md` + `UU Catalog Item - IRQ.pdf` (9 pp.) | The Inherent Risk Questionnaire, a ServiceNow form of the Information Security Office. p1: it "helps in determining the security risk of this Information System". | Security: workbook sheet 2 cell B9 lists "IRQ, PCI, HECVAT" for Security; the cell comment on B9 says "Post acquisition". | 51 asked + 2 mapped (Information system, description) + 9 requester/contact fields (§3.2) |
| `HECVAT416.xlsx` | EDUCAUSE vendor questionnaire, version 4.1.6, completed by a vendor. 15 sheets: 8 vendor sheets (START HERE, Organization, Product, Infrastructure, IT Accessibility, Case-Specific, AI, Privacy), 3 evaluation sheets, Analyst Reference, Questions, Auto Responses, backend scoring. 331 scored question rows. | Security (B9), Compliance (C9 "HECVAT & policy review"; comment: "HECVAT is performed pre-acquisition for self hosting deployments"), Portfolio (G9 "LBC/SAFE PP, HECVAT"). Its AI and Privacy sheets touch AI and privacy, but no document assigns them to a domain. | 0 to ask (copyright; vendor fills it in). Used as a document to attach plus a recorded result (library `required-documents`). |
| `UUH Lean-Business-Case w Example_20251210.pdf` (4 pp.) | SAFe Lean Business Case template with a worked example. | Applications Portfolio: workbook G9 "LBC/SAFE PP"; `Intake Processes` p1 "Applications" box shows "LBC: Lean Business Case, Scope / Cost / Benefit, Requirements". | 24 template sections, of which 20 are questions (4 are filled by the system or governance) |
| `Innovation Intake Questions.pdf` (4 pp.) | The 59-question Innovation form in 8 sections, each question tagged with group 1, 2 or 3. Grouping key item 5: "Department Approver checkmark & comments field: Apps, Arch, Info Sec, Innovation, AI, EDW, Informatics". | Innovation (already the Innovation type). **No section is assigned to a domain.** Section titles contain domain words only in §4 "Technical Feasibility & Architecture" and §6 "Security, Compliance & Governance". | 59 (all already in the bank) |
| `IT Domain Routing Rules (1).docx` (1 p.) | One criterion per domain. Opening line: a project that meets a domain's criteria "should be routed through that IT group's additional discovery questions". | All nine, one rule each, named by domain. | 0 new; the criteria are the 15 existing `fact.*` questions |
| `Intake Flow (2).xlsx` | Sheet "Inovation Intake Flow": one column per domain with routing rule (row 5), **Data Gathering Requirements** (row 9), AI bot marks (rows 11-15), governance bodies (row 19), next steps (rows 25-29). Sheet "Graphic": an image with a one-line purpose per domain. | Row 9 by domain: Security "IRQ, PCI, HECVAT"; Compliance "HECVAT & policy review"; Legal "Contract"; Architecture "Quote/RFP"; Data "DGQ"; Portfolio "LBC/SAFE PP, HECVAT"; Innovation "IQ"; AI "AIQ"; Project Management "NPP>Projects>Demand Requests". | 0 questions. Names the instruments; PCI, policy review, DGQ, AIQ, SAFE PP and NPP were **not supplied**. |
| `Intake Processes-working draft.pdf` (1 p.) | Diagram of current intake paths (Applications, I&O, EDW, AI) and an "Unified Roadmap - under development". | The roadmap lists **request types: NPP, C-Suite Generation, Innovation, AI, Internal & External, EDW**. EDW goes to governance body DG; Applications via LBC. | 0 |
| `Innovation Approach.pdf` (2 pp.) | Innovation practice scope, objectives, stages, structure options. p1: "BA & CMIO to augment submittal with IT time & cost estimates"; p2: "resource time is estimated by the BA role". | Innovation; supports the BA answering effort and hours (Project Management). | 0 |
| `Innovation Workflow.pdf` (1 p.) | Diagram: idea sources, augmentation, "Analysis BOTS" for Architecture, Platform, Security, Compliance, Experience, ROI; TISG/DEC gates. | Six analysis areas (O-18). | 0 |

**What the documents say about the design itself.** The routing rules (.docx, opening line) and the workbook (row 9, "Data Gathering Requirements") describe each domain's questions as **follow-up discovery after routing**, which is the door model of ARCH-door. The working draft lists a **different set of request types** (NPP, C-Suite Generation, Innovation, AI, Internal & External, EDW) from D-65 (one per domain). D-65 stands; the conflict is listed for the Director (§7, Q10). The design below keeps both uses possible: every new question set is also a library item that can serve as a door in Innovation.

## 3. Questions per type

Columns: **id** (existing id reused, or *new*), **label** as in the source (where the app label differs, the app label follows in brackets), **type**, **req** (required: Y/N; "src" = the source marks it; "seed" = the existing question already has it), **page**, **source**, **status**.

### 3.0 Common opening questions (in every type, round1, first)

| id | label (app) | type | req | source | status |
|---|---|---|---|---|---|
| `basics.title` | What is a short title for your idea? | shortText | Y seed | added.ts (D-1); the app's title field (`supported.ts` `TITLE_QUESTION_ID`) | mapping not confirmed; **required by the app** (title of every request) |
| `basics.description` | Describe your idea in a few sentences. | longText | Y seed | added.ts (D-1) | mapping not confirmed |
| `strat.sponsor` | Who is the executive sponsor or primary stakeholder responsible for this initiative? | approvedSponsor | Y seed | Innovation Intake Questions p1 §1 (group 1); D-64 | mapping not confirmed |

Choice: the labels keep the word "idea", because reuse by id keeps one wording (§7, Q6). Exception: in Security, the IRQ supplies these two rows (§3.2), so their status there is "from the document".

The workflow pages `infoResponse` (`info.response`) and `governanceDecision` (`gov.body`, `gov.decision`, `gov.conditions`, `gov.date`) are reused unchanged in every type and are not counted above.

### 3.1 EDW (`edw`): 21 round1 + 1 round2

Source: `EDW Intake.pdf`. Ids, types and options are those of library item `edw-intake` (ARCH-door §4.1; types and options there are already flagged as proposals, O-21). The PDF gives no required flags, so none is required (choice, same as the library).

| # | id | label (source) | type | req | page | source | status |
|---|---|---|---|---|---|---|---|
| 1 | `strat.problem` | What business need or problem are you trying to solve? (app: "What problem or unmet need does this idea address?") | longText | Y seed | round1 | p1 Business Need & Scope | from the document; reuse of the bank id is a choice (same meaning) |
| 2 | `door.inScope` | What is the scope of the project? | longText | N | round1 | p1 | from the document |
| 3 | `door.usersSupported` | How many users, departments, or business areas will this solution support? | longText | N | round1 | p1 | from the document |
| 4 | `door.customerLocation` | Is the customer internal or external to UHealth? | singleChoice Internal/External/Both (choice) | N | round1 | p1 | from the document |
| 5 | `door.needsData` | Do you need data? | yesNo | N | round1 | p1 Data Requirements | from the document |
| 6 | `door.needsUHealthData` | Do you need UHealth data? | yesNo, shown when 5 = Yes (choice) | N | round1 | p1 | from the document |
| 7 | `door.dataSources` | What is the source of the data (e.g., Epic, PACS, external vendor, other)? | multiChoice Epic/PACS/External vendor/Other+text; shown when 5 = Yes (choice) | N | round1 | p1 | from the document |
| 8 | `door.accessDuration` | How long will you need access to the data? | shortText; shown when 5 = Yes | N | round1 | p1 | from the document |
| 9 | `door.historicalData` | Will you need access to historical data? | yesNo; shown when 5 = Yes | N | round1 | p1 | from the document |
| 10 | `door.dataPurpose` | What are you looking to accomplish with the data? | multiChoice, the 4 options of the PDF (multi vs single is a choice) | N | round1 | p1 Solution Type | from the document |
| 11 | `door.deliverInEpic` | Does the solution need to be delivered within Epic? | yesNo | N | round1 | p1 | from the document |
| 12 | `door.realTime` | Do you require a real-time data solution (e.g., FHIR)? | yesNo | N | round1 | p1 | from the document |
| 13 | `basics.usesAI` | Is there an AI or machine learning component? (app: "Do you expect this idea to use artificial intelligence?") | yesNo | Y seed | round1 | p1 Research & Innovation | from the document; reuse of the id is a choice (in Innovation it was context `fact.usesAI`, which a type without facts cannot show) |
| 14 | `door.researchOrGrant` | Is this request related to research or an upcoming grant? | yesNo | N | round1 | p1 | from the document |
| 15 | `door.irbApproved` | Do you have an approved IRB? | yesNo; shown when 14 = Yes (choice) | N | round1 | p1 | from the document |
| 16 | `door.thirdPartySharing` | Will data be shared with a third party? | yesNo | N | round1 | p1 Data Sharing & Compliance | from the document |
| 17 | `door.dataLocation` | Where will the data be stored, accessed, or processed? | longText | N | round1 | p1 | from the document |
| 18 | `door.retainForRetirement` | Are you retiring an existing system and need to retain data for compliance or regulatory purposes? | yesNo | N | round1 | p2 | from the document |
| R | `fact.newNonPublicDataAccess` | Will this read or write non-public data beyond any access that already exists? | yesNo | Y seed | round2 | Routing Rules .docx, "Data" | from the document (the Data criterion) |

Only the 18 PDF rows are added: `basics.aiPurpose` (the Innovation follow-up to `basics.usesAI`) is left out, because the EDW PDF has no such question. Order is the PDF's.

### 3.2 Security (`security`): 54 round1 + 2 round2

Source: `UU Catalog Item - IRQ.pdf` (pages below) and its transcription `IRQ-questions.md`. Wording, options and required marks (`*` on the form) are the form's. New ids use the prefix `irq.`; option ids are the camelCase of the option label (choice). Sections (one per IRQ heading, with the form's own lead-in sentence as the section intro) and one page per section (`pageGroup`) are choices.

**Not asked (choice):** the 5 Requester fields (Name, uNID, Primary email, Department org id, Assessment date) are known to the app (the signed-in requester, the directory department, the date sent). The email and department fields under Department head and IT support are filled by the person picker. Reason: never ask what the app holds (base ARCH, "Nothing is asked twice").

| # | id | label (source) | type, options | req | src page | status |
|---|---|---|---|---|---|---|
| 1 | `basics.title` | Information System | shortText | Y src | p2 | from the document (mapping of ARCH-door §4.4) |
| 2 | `basics.description` | Information System Description ("Provide a brief description relating to the business functionality that this system supports.") | longText | Y src | p2 | from the document (§4.4) |
| 3 | `irq.departmentHead` *new* | Department Head for the Information System | person, `aiExcluded` | N | p2 | from the document |
| 4 | `irq.itSupport` *new* | IT Support for the Information System | person, `aiExcluded` | Y src | p2 | from the document |
| 5 | `irq.entities` *new* | Which entities will utilize this information system? | multiChoice: Campus; Hospitals and Clinics; Health Sciences | Y src | p3 | from the document |
| 6 | `irq.importance` *new* | Importance of information system | singleChoice: Not important … Critically important (5) | Y src | p3 | from the document |
| 7 | `irq.recoveryTime` *new* | Recovery time | singleChoice: 1 - Shortest Recovery Time, 2, 3, 4, 5 - Longest Recovery Time | Y src | p3 | from the document |
| 8 | `irq.recoveryPoint` *new* | Recovery point objectives | singleChoice: 1 - Shortest Recovery Point … 5 - Longest Recovery Point | Y src | p3 | from the document |
| 9 | `irq.administrators` *new* | Number of administrators | singleChoice: 0 - 4; 5 - 10; 11+ | Y src | p3 | from the document |
| 10 | `irq.signedContract` *new* | Do you have a signed contract with the vendor? | yesNo | Y src | p3 | from the document |
| 11 | `irq.inProduction` *new* | Is this information system currently in production? | yesNo | Y src | p3 | from the document |
| 12 | `irq.interfaces` *new* | Does this information system interface with other systems? | yesNo | Y src | p4 | from the document |
| 13 | `irq.onUniversityProperty` *new* | Is the information system physically located in a building on University (Hospital/Campus/etc.) property? | yesNo | Y src | p4 | from the document |
| 14 | `irq.dataEntry` *new* | How is data/information entered into this information system? | multiChoice: API; Manual entry; Other | Y src | p4 | from the document |
| 15 | `irq.userCount` *new* | Select the approximate number of users who will access this information system | singleChoice: 1 - 25; 26 - 100; 101 - 5,000; 5,001 - 10,000; 10,001+ | Y src | p4 | from the document |
| 16 | `irq.userTypes` *new* | Select all the types of users who access this information system | multiChoice: the 6 options of the form | Y src | p4 | from the document |
| 17 | `irq.architecture` *new* | What type of architecture does this information system employ? If it is more than one type, please select the highest level of exposure of access | singleChoice: the 5 options of the form | Y src | p4-5 | from the document |
| 18 | `irq.recordCount` *new* | Select the approximate number of individual data records stored on this information system | singleChoice: 0 - 499; 500 - 10,000; 10,001 - 100,000; 100,001+ | Y src | p5 | from the document |
| 19-24 | `irq.restrictedPii`, `irq.restrictedPhi`, `irq.restrictedPci`, `irq.restrictedFinancial`, `irq.restrictedDonor`, `irq.restrictedAuthentication` *new* | PII - Personally Identifiable Information; PHI - Protected Health Information; PCI - Payment Card Industry Data; Financial Information; Donor Information; Authentication Information | yesNo each; section intro is the form's "restricted data" sentence | Y src | p5 | from the document |
| 25-31 | `irq.sensitiveIp`, `irq.sensitiveDnpaai`, `irq.sensitiveEmployee`, `irq.sensitiveStudent`, `irq.sensitiveLitigation`, `irq.sensitiveContracts`, `irq.sensitiveBuilding` *new* | Intellectual Property; DNPAAI - Designated Non-Public Academic Activity Information; Employee Information; Student Information; Current Litigation Materials; Contracts; Physical Building and Utilities Detail Documentation | yesNo each; section intro is the form's "sensitive data" sentence | Y src | p5-6 | from the document |
| 32-35 | `irq.encryptAtRest`, `irq.transmitOutside`, `irq.cloudService`, `irq.sensitiveInNonProd` *new* | Does the information system encrypt data at rest?; Does the information system transmit University data outside the University network?; Is this a cloud service?; Is restricted or sensitive data in any development, testing, or QA environments? | yesNo each | Y src | p6 | from the document |
| 36-43 | `irq.regContractual`, `irq.regCui`, `irq.regFedramp`, `irq.regFerpa`, `irq.regFisma`, `irq.regHipaa`, `irq.regPciDss`, `irq.regOther` *new* | Contractual obligations; CUI; FedRAMP/GovRAMP; FERPA; FISMA; HIPAA; PCI DSS; Other | yesNo each; section intro "Is the information system subject to any of the following?" | Y src | p6-7 | from the document |
| 44 | `irq.maintainedBy` *new* | Who maintains the information system? | singleChoice: IT Support Contact (see IT Support Information at top); UIT/ITS; Vendor; Other | Y src | p7 | from the document |
| 45 | `irq.configuredBy` *new* | Who configures the information system? | singleChoice: same 4 options | Y src | p7 | from the document |
| 46 | `irq.operatingSystems` *new* | What operating system(s) does the information system use? | multiChoice: the 9 options of the form | Y src | p7-8 | from the document |
| 47 | `irq.systemKind` *new* | What kind of information system is this? | singleChoice: Software as a service (SaaS); Other; On-premise system; Medical device (form order) | Y src | p8 | from the document |
| 48 | `irq.outsourcedDevelopment` *new* | Is the software development for this information system being outsourced? | yesNo | Y src | p8 | from the document |
| 49-53 | `irq.usesSso`, `irq.createsLogs`, `irq.environmentsSeparated`, `irq.backupsPerRequirements`, `irq.backupsInPlace` *new* | Does the information system use the University's single sign-on (SSO)?; Does this information system create logs?; Are test, development, and production environments physically, logically, or virtually separated?; Are backups maintained per regulatory or contractual requirements?; Are backups in place? | yesNo each | Y src | p8-9 | from the document |
| — | `strat.sponsor` | (common) | approvedSponsor | Y seed | — | mapping not confirmed |
| R1 | `fact.existingServiceScope` | Is this work within the scope of an existing service? | yesNo | Y seed | round2 | Routing Rules .docx "Security" | from the document (Security criterion) |
| R2 | `sec.riskClass` | What is the anticipated security risk classification? | longText | Y seed | round2 | Innovation p3 §6 | mapping not confirmed (wording says "security") |

**No source:** PCI (workbook B9 names it; not supplied). **Not a question:** HECVAT (a document the vendor fills in; library `required-documents`, §4.6). The 4 short labels ("CUI", "FISMA", …) may raise the `id-like-label` lint warning; the section intro gives them their context (choice: accept the warning).

### 3.3 Applications Portfolio (`applications`): 30 round1 + 3 round2

Source: `UUH Lean-Business-Case w Example_20251210.pdf`. LBC-only fields are library item `lbc-fields` (ARCH-door §4.1). Fields the template shares with Innovation questions reuse those ids, following the existing LBC document template (`lbc.ts` `LBC_TEMPLATE_SECTIONS`); that mapping is a proposal for Portfolio (R-D9), so the **heading** is from the document while the **id chosen** is mapping not confirmed. All on round1 (choice: the LBC p1 says the project owner, with an IT helper, writes it; O-24 open).

| # | id | LBC heading (app label where different) | type | req | LBC page | status |
|---|---|---|---|---|---|---|
| 1 | `basics.title` | Lean Business Case for <short name of project> | shortText | Y seed | p1 | from the document; id mapping not confirmed |
| 2 | `basics.description` | (common; no LBC heading) | longText | Y seed | — | mapping not confirmed |
| 3 | `strat.sponsor` | (common; no LBC heading; LBC has Project Owners instead) | approvedSponsor | Y seed | — | mapping not confirmed |
| 4 | `lbc.owners` | Project Owners | longText, `aiExcluded` | N | p1 | from the document |
| 5 | `lbc.stakeholders` | Key Stakeholders | longText, `aiExcluded` | N | p1 | from the document |
| 6 | `lbc.hypothesis` | Project Description | longText | N | p1 | from the document |
| 7 | `lbc.outcomeHypothesis` | Business Outcome Hypothesis | longText | N | p1 | from the document |
| 8 | `lbc.leadingIndicators` | Leading Indicators | table, 4 columns as the example, max 6 rows (choice) | N | p1 | from the document |
| 9 | `door.inScope` | In Scope | longText | N | p1 | from the document |
| 10 | `door.outOfScope` | Out of Scope | longText | N | p1 | from the document |
| 11-12 | `ops.reliability`, `tech.scalability` | Nonfunctional Requirements | longText | Y seed | p1 | from the document; ids mapping not confirmed |
| 13 | `lbc.mvpFeatures` | Minimum Viable Product (MVP) Features | longText | N | p1 | from the document |
| 14 | `lbc.additionalFeatures` | Additional Potential Features | longText | N | p1 | from the document |
| 15 | `basics.beneficiaries` | Which Internal and/or external customers are affected, and how? | longText | Y seed | p2 | from the document; id mapping not confirmed |
| 16-18 | `tech.integrations`, `tech.archAlignment`, `strat.areas` | What is the potential impact on solutions, programs and services? | longText, longText, multiChoice | Y seed | p2 | from the document; ids mapping not confirmed |
| 19-21 | `ops.support`, `ops.maintenance`, `ops.ownership` | What is the potential impact on operations? | longText, longText, singleChoice | Y seed | p2 | from the document; ids mapping not confirmed |
| 22 | `lbc.mvpCost` | MVP Cost | moneyRange | N | p2 | from the document |
| 23-24 | `fin.capex`, `fin.opex` | Estimated Implementation Cost (the LBC allows a range; the reused ids are single amounts) | money | Y seed | p2 | from the document; ids mapping not confirmed |
| 25-27 | `fin.savings`, `fin.revenue`, `fin.roi` | Forecasted Returns / Type of Return | longText | Y seed (`fin.roi` N) | p3 | from the document; ids mapping not confirmed |
| 28 | `fin.alternatives` | In-house or Outsourced Development | longText | Y seed | p4 | from the document; id mapping not confirmed |
| 29 | `lbc.sequencing` | Sequencing and Dependencies | longText | N | p4 | from the document |
| 30 | `lbc.notes` | Other Notes and Comments | longText | N | p4 | from the document |
| R1-R3 | `fact.isApplication`, `fact.hasIntegration`, `fact.featureWorkOnUniversityApps` | Is this an application? / Does this have an integration? / Is there feature work on university applications? | yesNo | Y seed | round2 | Routing Rules .docx "Applications" | from the document |

Not questions (filled by the app): Funnel Entry Date (system: sent date), Analysis Summary (the confirmed committee summary), Go / No-Go (the governance decision), Attachments (system). **No source:** "SAFE PP" (workbook G9; not supplied). HECVAT: a document (§4.6).

### 3.4 Architecture (`architecture`): 3 round1 + 10 round2

Workbook E9 names "Quote/RFP" for Architecture: a document (library `architecture.quote`, §4.6), not questions. The Innovation §4 questions are proposed because the section title contains "Architecture" and the Graphic says Architecture "evaluates alignment with enterprise architecture, standards, and technology roadmaps"; no document assigns the section. Round2 because the source tags them groups 2/3 (BA groups).

| id | label | type | req | source | status |
|---|---|---|---|---|---|
| `fact.existingSolution` | Is there an existing solution? | yesNo | Y seed | Routing .docx "Architecture" | from the document |
| `fact.requiresDesign` | Does this work require design? | yesNo | Y seed | Routing .docx "Architecture" | from the document |
| `tech.effort` | What is the estimated development effort and timeline? (if known) | longText | Y seed | Innovation p2 §4 | mapping not confirmed |
| `tech.maturity` | What is the maturity level of the technology? | singleChoice Prototype/Emerging/Proven | Y seed | p2 §4 | mapping not confirmed |
| `tech.integrations` | What systems will this need to integrate with? (e.g., EHR, devices, middleware) | longText | Y seed | p2 §4 | mapping not confirmed |
| `tech.archAlignment` | How well does this align with current enterprise architecture and platforms? | longText | Y seed | p2 §4 | mapping not confirmed (closest to the Graphic wording) |
| `tech.scalability` | What are the expected scalability requirements? | longText | Y seed | p2 §4 | mapping not confirmed |
| `tech.techDebt` | Will this introduce or reduce technical debt? | longText | Y seed | p2 §4 | mapping not confirmed |
| `tech.infrastructure` | What infrastructure is required? (cloud, on-prem, edge, hybrid) | multiChoice | Y seed | p2 §4 | mapping not confirmed |
| `tech.dataRequirements` | What are the data requirements? (volume, latency, interoperability) | longText | Y seed | p2 §4 | mapping not confirmed |

Workbook comment on E3 asks whether the EAC covers network engineering, cabling and server provisioning: open, not used.

### 3.5 Compliance (`compliance`): 3 round1 + 6 round2

Workbook C9 names "HECVAT & policy review": HECVAT is a document (§4.6); "policy review" is **no source**. The §6 questions below are proposed because the Graphic says Compliance "reviews regulatory requirements and compliance obligations". §6 is split by wording (choice): risk classification to Security, legal review to Legal, AI explainability to AI.

| id | label | type | req | source | status |
|---|---|---|---|---|---|
| `fact.existingServiceScope` | Is this work within the scope of an existing service? | yesNo | Y seed | Routing .docx "Compliance" | from the document |
| `fact.selfHosted` | Will the solution be self hosted? | yesNo | Y seed | Routing .docx "Compliance" | from the document |
| `sec.phi` | Will this involve Protected Health Information (PHI)? | yesNoDescribe | Y seed | Innovation p3 §6 | mapping not confirmed |
| `sec.regulatory` | Are there regulatory considerations? (FDA, CMS, ONC, etc.) | longText | Y seed | p3 §6 | mapping not confirmed |
| `sec.dataClassification` | What are the data classification and governance requirements? | longText | Y seed | p3 §6 | mapping not confirmed |
| `sec.auditability` | Does the solution support auditability? | longText | Y seed | p3 §6 | mapping not confirmed |

### 3.6 Legal (`legal`): 3 round1 + 3 round2

Workbook D9 names "Contract": a document (library `legal.contract`, §4.6). The Graphic says Legal "assesses legal risks, contracts, privacy, and policy implications".

| id | label | type | req | source | status |
|---|---|---|---|---|---|
| `fact.existingServiceScope` | Is this work within the scope of an existing service? | yesNo | Y seed | Routing .docx "Legal" | from the document |
| `fact.hasAgreement` | Is there an agreement (contract) involved? | yesNo | Y seed | Routing .docx "Legal" | from the document |
| `sec.legalComplexity` | How complex will legal and privacy review be? | longText | Y seed | Innovation p3 §6 | mapping not confirmed (wording names legal) |

### 3.7 AI (`ai`): 5 round1 + 3 round2

Workbook I9 names "AIQ": **no source** (not supplied). The Graphic says AI "evaluates opportunities and risks related to AI/ML, including governance and responsible use".

| id | label | type | req | page | source | status |
|---|---|---|---|---|---|---|
| `basics.usesAI` | Do you expect this idea to use artificial intelligence? | yesNo | Y seed | round1 | added.ts (D-54), not a reference document | mapping not confirmed |
| `basics.aiPurpose` | What would the AI do in this idea? (shown on Yes) | longText | Y seed when shown | round1 | added.ts (D-54) | mapping not confirmed |
| `fact.usesAI` | Is the solution anticipated to use artificial intelligence? (carried from `basics.usesAI`) | yesNo | Y seed | round2 | Routing .docx "AI" | from the document |
| `risk.aiReliance` | Does it rely on AI or automation? If so, describe risks. | yesNoDescribe | Y seed | round2 | Innovation p3 §5 Clinical Risk | mapping not confirmed |
| `sec.aiExplainability` | If AI is involved, how will explainability be handled? (shown when the previous is Yes) | longText | Y seed | round2 | Innovation p4 §6 | mapping not confirmed |

### 3.8 Project Management (`projectManagement`): 3 round1 + 17 round2

Workbook J9 names "NPP>Projects>Demand Requests": **no source** (not supplied; the Innovation form's group 4 "NPP questions" is marked "not yet defined/coordinated", p1). The Graphic says PM "assesses effort, resourcing, dependencies, and project intake/prioritization". The second PM criterion, "more than 1 IT domain involved", is computed, not asked (§4.3). Rows marked **core** match the Graphic wording; the rest are the PM's first pass with no document link.

| id | label | type | req | source | status |
|---|---|---|---|---|---|
| `fact.estimatedHours` | What is the estimated number of hours of work? | number (hours) | Y seed | Routing .docx "Project Management"; Innovation Approach p2 ("resource time is estimated by the BA role") | from the document |
| `tech.effort` **core** | What is the estimated development effort and timeline? (if known) | longText | Y seed | Innovation p2 §4 | mapping not confirmed |
| `risk.delivery` **core** | What risks exist related to timeline, resources, or dependencies? | longText | Y seed | p3 §5 Delivery Risk | mapping not confirmed |
| `risk.unprovenTech`, `risk.performance` | Technical Risk (2) | longText | Y seed | p3 §5 | mapping not confirmed (PM first pass) |
| `risk.adverseOutcomes`, `risk.misuse`, `risk.aiReliance` | Clinical Risk (3) | longText, longText, yesNoDescribe | Y seed | p3 §5 | mapping not confirmed (PM first pass) |
| `risk.adoptionResistance`, `risk.changeMgmt` | Organizational Risk (2) | longText | Y seed | p3 §5 | mapping not confirmed (PM first pass) |
| `risk.financial` | Financial Risk (1) | longText | Y seed | p3 §5 | mapping not confirmed (PM first pass) |
| `ops.support`, `ops.ownership`, `ops.maintenance`, `ops.reliability`, `ops.dr`, `ops.vendorLockIn` | Operational Impact & Sustainability (6) | longText; `ops.ownership` singleChoice | Y seed | p4 §8 | mapping not confirmed (PM first pass) |

## 4. Shape of each definition

### 4.1 Fixed ids the app needs (finding)

The screens and use-cases read these ids directly, so a type that uses other ids does not work without code changes:

| Fixed id | Read by |
|---|---|
| `basics.title` | `backend/src/usecases/submissions/supported.ts` (request title) |
| view `round1` | `frontend/src/pages/Intake/IntakeForm.tsx`, `hooks/queries/useDraftResumes.ts`, `components/export/requestExport.ts` |
| view `infoResponse` | `frontend/src/pages/Submission/RespondToInfo.tsx` |
| view `governanceDecision`; `gov.body`, `gov.decision`, `gov.conditions`, `gov.date` | `frontend/src/pages/Governance/Governance.tsx`; `transition.ts` (`governanceBodyFor`) |
| stages `draft`, `moreInfo`, `triage`, `domainReview`, `governance`, `decided` | Home, Queue, Governance, Workspace pages |
| transition ids | `SUPPORTED_TRANSITIONS` (12 ids) and `transition.ts` |
| `basics.ideaNarrative` + a `prefill` AI task | `DescribeIdea.tsx` (the "let AI draft" way in, offered by `IdeaStart.tsx` for **every** type) |

So the smallest working design **reuses the Innovation skeleton ids**. This is also the reuse the Director asked for.

### 4.2 Composition (data only; adding the next type is one spec entry)

```
DomainTypeSpec = { typeId, domainId, round1: QuestionId[], round2: QuestionId[], exampleAnswers }   // shared/src/definitions/seed/domainTypes.ts
composeDomainDefinition(spec): Definition                                                           // shared/src/definitions/seed/composeDomain.ts (pure)
```

- **Question pool** (read-only, by id): `BASICS_QUESTIONS`, `BANK_QUESTIONS`, `FACT_QUESTIONS`, `INFO_QUESTIONS`, `GOVERNANCE_QUESTIONS`, and the questions of library items `door-shared`, `edw-intake`, `lbc-fields` and the new `security-irq-questions`, with `scope` set to `'request'` (as `importLibrary` already does for a view import).
- The composer copies **no wording**. It changes only two things, both mechanical: `scope: 'request'` for library questions, and it **drops a `carryForward` (or its `describeFrom`) whose source question is not in the type** (for example `sec.phi` in Compliance has no `basics.involvesPHI` to carry from).
- **Sections:** the sections the chosen questions point to (from `SECTIONS` and the library items), nothing else.
- **Global question order:** first appearance in round1, then round2, then `info.response`, then `gov.*`. Every condition in §3 reads an earlier question.
- **Views:** `round1` (questions = `spec.round1`, layout = Innovation's round1 layout object), `round2` (BA; `spec.round2`; context round1; layout = Innovation's round2 layout object), `infoResponse` and `governanceDecision` (Innovation's view objects unchanged).
- **Domains:** exactly one, the `DOMAINS` object for `spec.domainId` (EDW uses `data`, so the existing `domain:data` reviewers review it).
- **Routing:** Innovation's `RULES` entry for that domain, unchanged (§4.3). `derivedFacts` is `[]`, except Project Management, which keeps `routing.otherDomainsRouted` for its rule.
- **Workflow:** `domainWorkflow()` (§4.4), the same for all eight.
- **Rubrics:** `[]` (no source). **AI tasks:** `[]` (§4.5). **Door requirements:** none in version 1 (§4.6).
- **Routing examples:** two per type, met and not met, from `spec.exampleAnswers`, run by the linter at publish.

### 4.3 Routing inside a domain type

| Option | What happens | For | Against |
|---|---|---|---|
| **R1 (recommended)** Own domain only, with its documented rule | The type's one domain is routed when its criterion (`fact.*` in round2) is met. Not met: Send to domain review is refused with the rule's reason; the BA overrides the routing (existing power) or disqualifies. | Reuses the rule objects verbatim; the facts' help text ("it decides … review") stays true; follows the .docx. | A requester who picked the domain may be told the criterion is not met. |
| R2 Own domain always routed (`{const: true}`) | Facts become information only. | Never refused. | The facts' help text becomes wrong unless copied with new text. |
| R3 Own domain plus the other eight, BA decides manually | Cross-domain review (for example an EDW request also to Security). | Matches "a single opportunity may require input from multiple IT domains" (Graphic). | No document gives criteria without the Innovation facts; more to build and test. Later, data only. |

Project Management in R1: with one domain, "more than 1 IT domain involved" is 0, so only "more than 80 hours" can route it.

### 4.4 Workflow (smallest that passes the linter and uses only supported ids)

Built in `workflow.ts` from Innovation's `STAGES` and `TRANSITIONS` objects by id; only `from`, `to` and `requires` change where `assessment` and `round3` do not exist.

| Stages (reused as is) | `draft`, `triage` (BA edits `round2`), `moreInfo`, `domainReview`, `governance`, `decided`, `disqualified`, `withdrawn`. Dropped: `assessment`. |
|---|---|
| Unchanged transitions | `submit` (needs `round1` complete), `withdraw`, `respondInfo`, `toGovernance`, `recordDecision` |
| Changed `from`/`to` | `requestInfo` and `disqualify` from `triage` only; `sendToDomains` from `triage`, requires `round2` complete + routing determined + at least 1 domain routed, effects compute routing and open reviews; `backToTriage` from `domainReview` to `triage`; `reopen` to `triage` |
| Dropped | `startAssessment`, `backToAssessment` |

Who answers: requester on round1, BA on round2 (in triage), the type's domain reviewers sign off, the BA records the governance decision (governance bodies DEC, EAC, TISG, AAC, DG, reused). Authorization is unchanged: the existing policy matrix in the handlers applies by role and routed domain; no new write path. Alternative (not recommended): end at domain sign-off without governance, which needs a new transition id and code.

Lint check by design: one draft stage (initial); every stage reachable; every non-final stage reaches a final one; `sendToDomains` opens reviews into `domainReview`, which allows sign-off; every view non-empty (each round2 has at least one routing fact).

### 4.5 AI

No AI task is configured for the eight types in version 1 (`aiTasks: []`): no document supplies a narrative question or a rubric for them. Because `IdeaStart.tsx` offers "let AI draft the answers" for every type, the type listing gains a flag and the screen offers that way in only when the type's published definition has a `prefill` task (task T5). Innovation is unchanged. Every AI result elsewhere stays a suggestion a person confirms.

### 4.6 Documents (HECVAT, contract, quote/RFP, LBC document, IRQ tracker)

These are door requirements in the library (`required-documents`, `lbc-document`, `security.irq`), inactive with undecided settings. Version 1 of the eight types carries **none**: an inactive requirement shows nothing, and activating one needs the Director's settings (O-19 to O-27). Requesters can still attach files with the existing attachments area. Once the routing option (§4.3) is chosen, a later step can extend the local sample set-up (`sampleDoors.ts`, D-62) to these types: HECVAT for Security, Compliance and Applications; Contract for Legal; Quote/RFP for Architecture; the LBC document for Applications (Q11). Importing both the IRQ questions and the IRQ tracker into one type would ask the IRQ twice (ARCH-door §4.4 item 6); the Security type uses the questions only.

### 4.7 Key decisions

| ADR | Chosen | Rejected | Reverse if |
|---|---|---|---|
| T1 Reuse the Innovation skeleton ids | Same view, stage, transition and governance ids | New ids per type (needs code in 6+ screens) | Screens are made id-independent |
| T2 Compose from a pool by id in a pure shared function | `composeDomainDefinition` + specs | Hand-written copies (duplication); Admin import through the local seed only (many draft edits, harder to test) | Director wants the types only in local data (then run the same specs through the admin use-cases, like `sampleDoors.ts`) |
| T3 IRQ questions as a new library item | `security-irq-questions` (door-scoped, inactive `questions` requirement for `security`) | Inline in the Security spec | Never: the library item also lets Innovation use the IRQ as a door if O-22 says so |
| T4 Routing R1 | §4.3 | R2, R3 | Director picks otherwise (data only) |

## 5. Seeding and publishing locally

1. `REQUEST_TYPE_CATALOG` (`catalog.ts`): for each type to be published, `publishedVersion: 1` and a description from the Graphic purpose line plus "Draft question set from the reference documents, for feedback." (the suffix is a choice). Purpose lines: EDW "Evaluates data needs, availability, and integration with the Enterprise Data Warehouse."; Security "Assesses security risks, access, and controls."; Compliance "Reviews regulatory requirements and compliance obligations."; Legal "Assesses legal risks, contracts, privacy, and policy implications."; Architecture "Evaluates alignment with enterprise architecture, standards, and technology roadmaps."; Applications Portfolio "Assesses impact on existing applications, reuse opportunities, and portfolio alignment."; AI "Evaluates opportunities and risks related to AI/ML, including governance and responsible use."; Project Management "Assesses effort, resourcing, dependencies, and project intake/prioritization."
2. `DOMAIN_TYPE_DEFINITIONS` (composed) are added to `DEFAULT_SEED.definitions` in `bootstrap.ts` for the ids listed in `PUBLISH_ON_SEED` (one array in `domainTypes.ts`). Bootstrap already lints each one and publishes it as version 1 when the catalog entry has no published version, and never overwrites.
3. `npm run local:reset` then gives: Innovation v1 (plus its sample set-up), and the listed types startable at v1. Types not in `PUBLISH_ON_SEED` stay "Not available yet".
4. Recommendation: publish **all eight** for the feedback cycle (Q1). Alternative: only EDW, Security and Applications Portfolio (the three with a domain document).
5. Stays unpublished / inactive: every door requirement; the IRQ tracker; rubrics and AI tasks for the eight types; NPP (removed by D-65).
6. A store bootstrapped before this change keeps its old catalog descriptions (bootstrap never overwrites); `local:reset` refreshes them. Seed scenarios stay Innovation-only.

## 6. Tasks for builders

Every task: `npm run verify` passes; existing tests stay green except the three named catalog assertions; `INNOVATION_DEFINITION` is deep-equal to before (snapshot); no file contains a real name, ID or email (the existing email-shape scan); no HECVAT question text.

| id | goal | owns files | depends | acceptance criterion |
|---|---|---|---|---|
| T1 ∥ | IRQ questions as a library item | `shared/src/definitions/library/irqQuestions.ts` (new), `library/index.ts` (register), `library/library.test.ts` (additions) | — | 51 `irq.*` questions with ids, labels, types, options (form order), required flags and sections exactly as §3.2; persons `aiExcluded`; one door view; one `questions` requirement for `security`, inactive, all settings `null`; applying the item to Innovation v1 as a door lints with 0 errors |
| T2 ∥ | Type listing says whether AI drafting is offered | `shared/src/api/types.ts`, `backend/src/usecases/types.ts`, `backend/src/usecases/types.test.ts`, `frontend/src/pages/Intake/IdeaStart.tsx` (+ its test) | — | `GET /api/types` returns `aiDraft: true` only when the published definition has a `prefill` task and `basics.ideaNarrative`; Innovation true; a type without it: IdeaStart shows only the form way in [test] |
| T3 | Compose the eight definitions | `shared/src/definitions/seed/{domainTypes.ts, composeDomain.ts}` (new), `seed/workflow.ts` (export `STAGES`, `TRANSITIONS`, add `domainWorkflow()`), `seed/index.ts`, `seed/domainTypes.test.ts` (new) | T1 | For each of the 8 specs: `lintDefinition` with the routing example runner gives 0 errors; round1/round2 lists equal §3 in order; every question object equals its pool object except `scope` and dropped carry-forward; 2 routing examples pass (met / not met); workflow stage and transition ids are a subset of Innovation's and of `SUPPORTED_TRANSITIONS`; composing a ninth spec in the test needs no code |
| T4 | Catalog and bootstrap publish the types | `seed/catalog.ts`, `seed/seed.test.ts`, `backend/src/usecases/admin/bootstrap.ts`, `bootstrap.test.ts`, `backend/src/usecases/types.test.ts` (expectations only; after T2) | T3, T2 | Fresh bootstrap publishes Innovation and every `PUBLISH_ON_SEED` type at v1; the rest stay `null`; a second run publishes nothing; descriptions as §5; `GET /api/types` lists them startable |
| T5 | One domain type end to end over the use-cases | `backend/test/types/domainTypes.test.ts` (new) | T2, T4 | Legal: requester answers round1 and sends; BA answers round2; criterion not met ⇒ `sendToDomains` 409 with the rule's reason; BA override ⇒ 200; the Legal reviewer signs off; a Security reviewer cannot sign off (403); the requester cannot write round2 (403); governance decision recorded ⇒ `decided`. Security: send refused until every required IRQ question is answered. EDW is reviewed by `domain:data` |
| T6 | (QA) Walkthrough of the eight types in the local app | `docs/qa/WALKTHROUGH-domain-types.md` | T5 | Each type started, sent, reviewed and decided by the local personas; findings with severity and HCI rule; wording issues ("your idea" on non-Innovation types) listed |

Parallel: T1 ∥ T2 (disjoint files); then T3; then T4; then T5; then T6.

## 7. Questions for the Director (most blocking first)

| # | Question | Recommendation |
|---|---|---|
| Q1 | Publish all eight types for feedback, or only EDW, Security and Applications Portfolio (the ones with a domain document)? | All eight, each labelled "Draft question set … for feedback". |
| Q2 | In a domain type, is the type's own domain reviewed only when its routing rule is met (BA can override), or always? (§4.3) | Only when met, BA override (R1). |
| Q3 | Who answers: the requester for the EDW, IRQ and LBC questions, and the BA for the Innovation-form questions and routing facts? | Yes, as designed (follows each source's own audience; O-19, O-24). |
| Q4 | Security: ask the IRQ in the app (it is also a ServiceNow form), or only track it? (O-22) | Ask it in the app for the mock. |
| Q5 | Project Management: only the 3 rows the documents support (hours, effort, delivery risk), or the PM's first pass of 17 BA questions as built? | Ship the 17 for the feedback round, each labelled "mapping not confirmed"; trim to the 3 if the PM owners do not want the rest (a one-line spec change). |
| Q6 | The opening questions say "your idea" in every type. Keep one wording (reuse), or allow a per-type wording (for example "Information system" in Security)? | Keep for the mock; decide after feedback. |
| Q7 | Compliance and Legal: is the split of the "Security, Compliance & Governance" questions in §3.5-3.6 right? | As proposed. |
| Q8 | Can the owners supply the missing questionnaires: PCI (Security), policy review (Compliance), DGQ (Data), AIQ (AI), SAFE PP (Portfolio), NPP (Project Management)? Is the EDW Intake the DGQ? (O-21) | Ask each owner; until then those parts stay "no source". |
| Q9 | AI drafting ("describe it and let AI draft") for the eight types: off, or on (it needs a narrative question no document supplies)? | Off for now. |
| Q10 | The working draft lists request types NPP, C-Suite Generation, Innovation, AI, Internal & External, EDW; D-65 chose one per domain. Keep D-65? | Keep D-65; the library items also work as doors in Innovation. |
| Q11 | After Q2: switch on sample documents locally for the domain types (HECVAT, Contract, Quote/RFP, LBC document), like the Innovation sample set-up? | Yes, as a follow-up task. |
| Q12 | EDW: should any EDW question be required? The PDF marks none. | Make "Do you need data?" required; others optional. |
| Q13 | Keep the governance step (DEC, EAC, TISG, AAC, DG) for domain types? The workbook says routing to bodies "is governed by each charter". | Keep (no code needed). |

## 8. Corrections to the PM's first-pass mapping

| PM said | The documents say |
|---|---|
| Legal ← nothing | Workbook D9 names a **Contract** for Legal; the routing rule names an agreement; Innovation §6 has "How complex will legal and privacy review be?"; Graphic: "legal risks, contracts, privacy". |
| Compliance ← all of Innovation §6 | Workbook C9 names **HECVAT & policy review** for Compliance, not §6. §6 also covers security, legal and AI by its wording. Kept as a split proposal. |
| Architecture ← Innovation §4 | Workbook E9 names **Quote/RFP**, a document. §4 is only linked by its title. |
| Project Management ← §5 + §8 + hours | Workbook J9 names **NPP > Projects > Demand Requests** (not supplied). Only hours is from a document; the Graphic supports effort, resourcing and dependencies, not operations. |
| AI ← the AI questions of the Innovation form | Workbook I9 names **AIQ** (not supplied). `basics.usesAI`/`basics.aiPurpose` come from D-54, not a document. |
| Security ← IRQ (+ HECVAT with a vendor) | Confirmed (B9), but B9 also names **PCI** (not supplied), and its comment says the IRQ is "post acquisition". |
| EDW ← EDW Intake | Workbook F9 names **DGQ** for Data; the PDF is not called DGQ (O-21). The PDF says its questions fit both innovation and standard data requests, which supports a standalone EDW type. |
| Applications ← LBC | Confirmed (G9 "LBC/SAFE PP, HECVAT"; working draft "Applications" box). SAFE PP not supplied. |
| (all) separate request types | The routing .docx and workbook row 9 describe domain questions as discovery **after routing** (doors); the working draft lists a different type list (Q10). |

## 9. Traceability

| Item | Where |
|---|---|
| D-65 eight types filled from the documents | §1, §3, T1-T4 |
| No assumptions; citations; "no source"; choices flagged | §0, §3 (every row), §7 |
| Reuse by id; next type is data only | §4.2, ADR T2, T3 acceptance |
| D-62 local mock, labelled sample content | §5 (labelled descriptions), §4.6 |
| D-64 approved sponsor | §3.0 `strat.sponsor` |
| Authorization in handlers | §4.4 (unchanged matrix), T5 403 checks |
| Privacy (no names, IDs, emails) and HECVAT copyright | header, §2, every task's criteria |
