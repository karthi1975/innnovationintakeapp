# HCI rules for innovationIntakeApp

Basis: Georgia Tech CS6750 (lesson numbers in brackets refer to the course lectures). Rules marked **(inferred)** are not stated by the course; they are derived from its principles for branching, schema-driven forms and AI assistance. Architects design to these, builders implement them, QA checks them.

## Two user groups, two designs

- **Submitters** are rare, first-time users. Design every visit as the first [2.2, 2.3]: everything discoverable, no recall required, no training.
- **BAs, domain reviewers, approvers** are frequent experts. Design for efficient execution, with accelerators that are also reachable from visible menus [2.5 Flexibility].

## The 15 principles as rules [2.5]

| Principle | Rule |
|---|---|
| Discoverability | The section outline and all pipeline stages are always visible, including ones not yet reachable (disabled, with the reason). |
| Simplicity | A submitter sees only questions their round and answers make relevant. |
| Affordances | One field type renders as one fixed control, everywhere. Required, conditional and read-only are marked with text, not styling alone. |
| Mapping | Questions use the submitter's vocabulary, never schema ids. Section order follows how a person describes an idea. |
| Perceptibility | Always visible: saved or unsaved, section completeness, current stage, who owns the next step. |
| Consistency | Definitions change content, never interaction. The frame (navigation, save, errors) is identical on every form. |
| Flexibility | Reviewers get shortcuts, bulk actions and saved filters; each is also in a visible menu that shows its shortcut. |
| Equity | WCAG 2.1 AA. Never rely on colour alone [2.4]. Every user gets the same save, resume and status visibility. |
| Ease, Comfort | Autosave and resume **(inferred)**. Adequate target size and spacing in dense tables. |
| Structure | Questions are grouped in meaningful sections; the reviewer view mirrors the submitter's sections. |
| Constraints | Prefer closed inputs wherever a rule depends on the answer. A blocked action is disabled and says why. |
| Tolerance | Nothing is irreversible before Submit. Stage moves can be undone. Destructive actions name the submission on the button. |
| Feedback | Errors sit beside the field, in plain language, saying what is wrong and how to fix it; plus an error summary linking to each field. |
| Documentation | Per-question help in task terms, with the source's examples. No manual needed to submit. |

## Other course concepts as rules

- **Gulf of execution [2.2]:** one front door; the system routes, the submitter never chooses a domain.
- **Gulf of evaluation [2.2]:** after Submit, confirm receipt, say what happens next, and show status on return visits.
- **Memory and load [2.4]:** 4 to 5 questions per visible chunk; earlier answers shown as context on later rounds; no timeouts that dictate pace.
- **Slips vs mistakes [2.6]:** confirmations guard reviewer slips; clearer wording and examples guard submitter mistakes.
- **Learned helplessness [2.6]:** no silent failures and no dead ends.
- **Synthesizability [2.6]:** every submission shows the history of how it reached its state.
- **Distributed cognition [2.8]:** decisions, reasons and notes live on the submission record.
- **Value-sensitive design [2.9, 3.1]:** submitters are being judged; show decision status and rationale where policy allows.

## Rules for dynamic behaviour (inferred)

1. A question revealed by an answer appears directly after that answer, with a visible cue and a screen-reader announcement.
2. When an answer change hides questions that have answers, the answers are kept, excluded from submission, and restored if the answer changes back. Warn before anything is discarded.
3. The progress indicator updates honestly when a branch adds or removes sections.
4. The current round and stage are always visible, because the same form behaving differently by stage is a mode.
5. Every routing result shows its reason. A BA can override it with a reason, which is logged.
6. Every configured path gets a cognitive walkthrough before release [3.6]; schema authors are experts with a blind spot [2.6].

## Rules for AI assistance (inferred, with Microsoft's human-AI interaction guidelines as benchmark)

1. AI output is a suggestion: labelled as AI, shown with the text it was drawn from, and accepted, edited or rejected per item.
2. A suggestion never overwrites something the user typed.
3. AI scores and analyses are drafts until a named person confirms them.
4. AI involvement is recorded in the submission history.
5. Every screen works when AI is unavailable.

## Process [3.1 to 3.8]

Needfinding, then several design alternatives, then low-fidelity prototypes, then evaluation, repeated. Predictive evaluation (heuristic evaluation, cognitive walkthrough) comes first and never replaces users; think-aloud with real first-time submitters follows. The decision rule for choosing between alternatives is written down before the evaluation results are seen.
