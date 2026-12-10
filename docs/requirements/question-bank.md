# Question bank (v0, transcribed)

Source: `docs/reference/Innovation Intake Questions.pdf`. Wording is the source's; ids, types and the "routing fact" column are proposals for review. This file is the human-readable input for the typed definition that will live in `shared/src/definitions/`.

**Groups (from the source's key):** 1 submitter basics · 2 BA disqualifying · 3 BA deeper · 4 NPP (not yet defined) · 5 department approver checkmark and comments (Apps, Arch, Info Sec, Innovation, AI, EDW, Informatics).

**Proposed types:** `longText`, `shortText`, `singleChoice`, `multiChoice`, `yesNoDescribe` (yes/no plus a describe box shown on yes), `person`, `money`.

**Counts:** 59 questions in 8 sections. Group 1: 1 question. Group 2: 25. Group 3: 41. Eight questions are tagged both 2 and 3. Group 4 and group 5: none defined in the source.

## 1. Strategic & Organizational Alignment (Should we pursue this?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| strat.priorities | How does this idea align with organizational strategic priorities (clinical, digital, or operational)? | 2 | longText | |
| strat.problem | What problem or unmet need does this idea address? | 2 | longText | Likely belongs in round 1 too |
| strat.sponsor | Who is the executive sponsor or primary stakeholder responsible for this initiative? | 1 | person | Only group 1 question in the source |
| strat.regulatoryTrends | How does this idea align with regulatory or payer trends (e.g., value-based care)? | 3 | longText | |
| strat.areas | Which areas will this impact? | 3 | multiChoice | IT, Clinical, Operations, Other (+ text) |
| strat.category | How would you categorize this innovation? | 2 | singleChoice | Incremental improvement; Transformational / disruptive; Commercialization opportunity; Modernization; New vendor solution |
| strat.relativePriority | How does this idea compare to other initiatives in terms of strategic priority? | 3 | longText | |

## 2. Clinical & Patient Value (Does it improve care?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| clin.evidence | What evidence supports the clinical effectiveness of this solution? (e.g., studies, pilots, benchmarks) | 3 | longText | |
| clin.quality | What impact is expected on quality measures? (e.g., HEDIS, CMS scores, readmissions, LOS) | 2 | longText | |
| clin.safety | Will this introduce any patient safety risks or reduce existing risks? Please describe. | 2 | longText | |
| clin.patientExperience | How will this improve the patient experience? | 2 | longText | |
| clin.providerExperience | How will this impact provider experience or burnout? | 2 | longText | |
| clin.populationHealth | What is the expected impact on population health outcomes? | 3 | longText | |
| clin.equity | Are there any health equity considerations (positive or negative)? Please describe. | 3 | longText | |

## 3. Financial & Value Realization (Is it financially viable?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| fin.capex | What is the estimated development cost (CapEx)? | 2, 3 | money | Rough in round 2, refined in round 3 |
| fin.opex | What are the expected ongoing operational costs (OpEx)? | 2, 3 | money | Same |
| fin.savings | What cost savings or cost avoidance opportunities are expected? | 2 | longText | |
| fin.revenue | What revenue impact is anticipated? (new, retained, or protected revenue) | 2, 3 | longText | |
| fin.roi | If available, provide estimated ROI, NPV, or payback period. | 3 | longText | Optional by wording |
| fin.unitEconomics | What are the expected unit economics? (e.g., cost per patient or encounter) | 3 | longText | |
| fin.commercialization | Does this solution have commercialization potential beyond internal use? | 2 | singleChoice | Yes (external market); No (internal only); Unknown. **Routing fact** (Innovation rule) |
| fin.costOfDelay | What is the cost of delay if this is not pursued? | 2 | longText | |
| fin.alternatives | Have alternatives been evaluated? (build vs. buy vs. partner) | 2 | longText | |

## 4. Technical Feasibility & Architecture (Can we build and scale it?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| tech.effort | What is the estimated development effort and timeline? (if known) | 3 | longText | Routing needs hours as a number (see gaps) |
| tech.maturity | What is the maturity level of the technology? | 3 | singleChoice | Prototype; Emerging; Proven |
| tech.integrations | What systems will this need to integrate with? (e.g., EHR, devices, middleware) | 2, 3 | longText | Free text; Applications rule needs a closed fact |
| tech.archAlignment | How well does this align with current enterprise architecture and platforms? | 2, 3 | longText | |
| tech.scalability | What are the expected scalability requirements? | 2, 3 | longText | |
| tech.techDebt | Will this introduce or reduce technical debt? | 2 | longText | |
| tech.infrastructure | What infrastructure is required? (cloud, on-prem, edge, hybrid) | 3 | multiChoice (proposed) | Cloud, On-prem, Edge, Hybrid. Could feed the "self hosted" fact |
| tech.dataRequirements | What are the data requirements? (volume, latency, interoperability) | 2, 3 | longText | |

## 5. Risk & Complexity Assessment (What could go wrong?)

| id | Subsection | Question | Group | Proposed type |
|---|---|---|---|---|
| risk.delivery | Delivery | What risks exist related to timeline, resources, or dependencies? | 3 | longText |
| risk.unprovenTech | Technical | Are there risks related to unproven technology or system integration? | 3 | longText |
| risk.performance | Technical | Are there performance or reliability concerns? | 3 | longText |
| risk.adverseOutcomes | Clinical | Could this introduce risk of adverse clinical outcomes? | 3 | longText |
| risk.misuse | Clinical | Is there risk of misuse or misinterpretation? | 3 | longText |
| risk.aiReliance | Clinical | Does it rely on AI or automation? If so, describe risks. | 3 | yesNoDescribe. **Routing fact** (AI rule), but it is asked only in round 3 |
| risk.adoptionResistance | Organizational | What level of resistance to adoption is expected? | 3 | longText |
| risk.changeMgmt | Organizational | What is the anticipated change management effort? | 3 | longText |
| risk.financial | Financial | What risks exist related to cost overruns or uncertain ROI? | 3 | longText |

## 6. Security, Compliance & Governance (Can we safely deploy it?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| sec.phi | Will this involve Protected Health Information (PHI)? | 2 | yesNoDescribe | **Routing fact** (Data rule, partial) |
| sec.riskClass | What is the anticipated security risk classification? | 3 | longText | Scale not given in source |
| sec.regulatory | Are there regulatory considerations? (FDA, CMS, ONC, etc.) | 3 | longText | |
| sec.dataClassification | What are the data classification and governance requirements? | 3 | longText | |
| sec.legalComplexity | How complex will legal and privacy review be? | 3 | longText | |
| sec.auditability | Does the solution support auditability? | 3 | longText | |
| sec.aiExplainability | If AI is involved, how will explainability be handled? | 3 | longText | Visible only when `risk.aiReliance` is yes (the source's only explicit condition) |

## 7. User Experience & Adoption Potential (Will people actually use it?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| ux.workflowImpact | How will this impact clinician workflows (time added or reduced)? | 2 | longText | |
| ux.experience | Describe the expected user experience for patients and staff. | 2 | longText | |
| ux.training | What training will be required? | 3 | longText | |
| ux.behaviorChange | What level of behavior change is needed? | 2 | longText | |
| ux.adoptionLikelihood | What is the expected adoption likelihood? | 3 | singleChoice | High; Medium; Low |
| ux.pilotData | Do you have any pilot data, feedback, or stakeholder sentiment? | 3 | longText | |

## 8. Operational Impact & Sustainability (Can we sustain it long-term?)

| id | Question | Group | Proposed type | Options / note |
|---|---|---|---|---|
| ops.support | What level of support will be required? (service desk, Tier 2/3) | 3 | longText | |
| ops.ownership | Who will own ongoing operations? (IT, clinical, vendor, shared) | 3 | singleChoice (proposed) | IT; Clinical; Vendor; Shared |
| ops.maintenance | What is the expected maintenance burden? | 3 | longText | |
| ops.reliability | What are the reliability requirements (e.g., uptime, SLAs)? | 2, 3 | longText | |
| ops.dr | What disaster recovery and business continuity needs exist? | 3 | longText | |
| ops.vendorLockIn | Is there any vendor dependency or lock-in risk? | 2 | longText | |

## Round 1 follow-up questions (Director decision D-54)

Round 1 asks two yes/no flags. A Yes now opens one follow-up directly under its flag, on the same page. These two questions are not in the source document; they were added by decision D-54. The wording of the question and caption is the Director's; the "why we ask" help text and the example are builder-written and need review.

| id | Question | Shown when | Required | Type |
|---|---|---|---|---|
| basics.aiPurpose | What would the AI do in this idea? | `basics.usesAI` is yes | Yes, when shown | longText |
| basics.phiDetail | What patient information would it use, and who would see it? Caption under the box: "Describe the kinds of information only. Do not enter actual patient details." | `basics.involvesPHI` is yes | Yes, when shown | longText |

- A follow-up that is hidden never blocks sending. If the person answers Yes, types something and then changes the flag to No, the text is kept (so it comes back if they change their mind) but is not counted as an answer and is not carried forward.
- **Carry-forward.** `risk.aiReliance` and `sec.phi` are still proposed from the flag, but now with the follow-up's text as their description: yes plus what the AI would do, yes plus what patient information it would use. The analyst confirms or changes it as before. If the person later rewords the follow-up, a confirmed value is flagged "source changed". A follow-up with no text yet carries only the yes. This is the `describeFrom` option of `carryForward` (it works only with the `toYesNoDescribe` mapping and a short or long text question).
- **AI prefill.** The prefill task may propose a follow-up only where it would be shown: when the same run proposes Yes for its flag, or the flag is already saved as Yes. Otherwise the server drops that suggestion.

## Routing rules and the facts they need

Source: `docs/reference/IT Domain Routing Rules (1).docx` and `Intake Flow (2).xlsx`.

| Domain | Rule as written | Facts needed | Asked today? |
|---|---|---|---|
| Security | If not an existing service scope | existingServiceScope | No |
| Compliance | If not an existing service scope and self hosted | existingServiceScope, selfHosted | No (infrastructure is free text) |
| Legal | If not an existing service scope AND there is an agreement | existingServiceScope, hasAgreement | No |
| Architecture | If not an existing solution AND design | existingSolution, requiresDesign | No |
| Data | If READ or WRITE access to non public data will occur beyond what may already exist | newNonPublicDataAccess | Partly (`sec.phi`) |
| Applications / Portfolio | If is an application OR has integration OR feature work with university applications | isApplication, hasIntegration, featureWorkOnUniversityApps | No (integrations is free text) |
| Innovation | If 1. new product invention AND 2. has health system value AND 3. is either external and internal OR 4. has market introduction potential | newProductInvention, healthSystemValue, externalAndInternal, marketPotential | Partly (`fin.commercialization`) |
| AI | If the solution is anticipated to use Artificial Intelligence | usesAI | Only in round 3 (`risk.aiReliance`) |
| Project Management | If greater than 80 hours of work OR more than 1 IT domain involved | estimatedHours, count of routed domains | No (effort is free text); needs a second evaluation pass |

**Proposal:** add a short "Routing facts" section of about 12 closed questions (yes/no, one number) answered or confirmed by the BA in round 2, with AI suggesting values from the free-text answers.

**Per-domain data gathering named in the spreadsheet (questionnaires not provided):** Security: IRQ, PCI, HECVAT · Compliance: HECVAT and policy review · Legal: contract · Architecture: quote/RFP · Data: DGQ · Portfolio: LBC/SAFe PP, HECVAT · Innovation: IQ · AI: AIQ · Project Management: NPP > Projects > Demand Requests.

**Governance bodies named:** DEC, EAC, TISG, AAC, DG. Routing to them is "governed by each charter" and "being defined as ITS Governance is refreshed".
