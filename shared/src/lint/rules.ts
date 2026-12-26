// Stable rule ids. The id decides the severity; messages are written at the call site.
// Errors block publishing; warnings need acknowledgement (ARCH "Linter").
export type LintSeverity = 'error' | 'warning';

export const LINT_RULES = {
  // structure
  'duplicate-id': { severity: 'error', summary: 'Two things of the same kind share an id.' },
  'unknown-field-type': { severity: 'error', summary: 'A question uses a field type the app does not have.' },
  'options-mismatch': { severity: 'error', summary: 'Choice questions need options; other types must not have them.' },
  'reserved-id-prefix': { severity: 'error', summary: 'The id prefix "fu." is reserved for follow-up questions.' },
  'empty-view': { severity: 'error', summary: 'A view lists no questions.' },
  'unknown-layout-kind': { severity: 'error', summary: 'A view uses a layout the app does not have.' },
  // references
  'unknown-section': { severity: 'error', summary: 'A reference to a section that does not exist.' },
  'unknown-question': { severity: 'error', summary: 'A reference to a question that does not exist.' },
  'unknown-option': { severity: 'error', summary: 'A reference to an option the question does not have.' },
  'unknown-view': { severity: 'error', summary: 'A reference to a view that does not exist.' },
  'unknown-stage': { severity: 'error', summary: 'A reference to a stage that does not exist.' },
  'unknown-domain': { severity: 'error', summary: 'A reference to a review domain that does not exist.' },
  'unknown-fact': { severity: 'error', summary: 'A reference to a derived fact that does not exist.' },
  'unknown-rubric': { severity: 'error', summary: 'A reference to a rubric that does not exist.' },
  'unknown-role': { severity: 'error', summary: 'A role that is not submitter, ba, admin or an existing domain reviewer.' },
  // conditions
  'unknown-operator': { severity: 'error', summary: 'A condition is malformed or uses an operator the app does not have.' },
  'condition-type-mismatch': { severity: 'error', summary: 'A condition operator is used on a question type it cannot compare.' },
  'condition-never-met': { severity: 'warning', summary: 'A condition can never be met by any answer.' },
  'condition-too-deep': { severity: 'error', summary: 'A condition is nested deeper than the allowed limit.' },
  'condition-forward-reference': { severity: 'error', summary: 'A condition (or carry-forward) reads the question itself or a later question.' },
  'required-reads-later': { severity: 'warning', summary: 'Whether a question is required depends on a later question.' },
  'fact-in-question-condition': { severity: 'error', summary: 'A question condition reads a derived fact, which only routing and workflow may do.' },
  'required-never-visible': { severity: 'error', summary: 'A required question can never be shown to the person.' },
  'carry-forward-incompatible': { severity: 'error', summary: 'Carry-forward copies from a question whose type does not fit.' },
  // routing
  'domain-rule-count': { severity: 'error', summary: 'A domain must have exactly one routing rule.' },
  'manual-domain-computed-rule': { severity: 'error', summary: 'A domain has both a manual and a computed routing rule.' },
  'routing-open-type': { severity: 'error', summary: 'Computed routing reads a question that is not a closed type.' },
  'pass1-reads-derived-fact': { severity: 'error', summary: 'A first-pass routing rule reads a derived fact, which is only known after pass 1.' },
  'routing-example-failed': { severity: 'error', summary: 'An embedded routing example does not give the expected result.' },
  // workflow
  'draft-stage-count': { severity: 'error', summary: 'The workflow must have exactly one draft stage.' },
  'initial-not-draft': { severity: 'error', summary: 'The initial stage must be the draft stage.' },
  'stage-unreachable': { severity: 'error', summary: 'No sequence of transitions leads to this stage.' },
  'stage-dead-end': { severity: 'error', summary: 'A non-terminal stage has no way to reach a terminal stage.' },
  'unknown-requirement-kind': { severity: 'error', summary: 'A transition requirement is not one of the supported kinds.' },
  'unknown-effect-kind': { severity: 'error', summary: 'A transition effect is not one of the supported kinds.' },
  'review-stage-sign-off': { severity: 'error', summary: 'openDomainReviews leads to a stage that does not allow sign-off.' },
  // rubrics and AI tasks
  'rubric-weights': { severity: 'error', summary: 'Rubric criterion weights do not add up to 1.' },
  'rubric-status': { severity: 'error', summary: 'A rubric status is not "sample" or "approved".' },
  'unknown-ai-task-kind': { severity: 'error', summary: 'An AI task kind is not one the app implements.' },
  // version compatibility
  'id-type-changed': { severity: 'error', summary: 'A question id used in an earlier version now has a different type.' },
  'option-meaning-changed': { severity: 'warning', summary: 'An option id used in an earlier version now has a different label.' },
  // wording and environment
  'short-label-too-long': { severity: 'error', summary: 'A short label is longer than the step bar can show.' },
  'id-like-label': { severity: 'warning', summary: 'A label looks like a technical id, not words for a person.' },
  'short-label-missing': { severity: 'warning', summary: 'A question on a page of its own has a long label and no short label for the step bar.' },
  'page-text-unknown-group': { severity: 'error', summary: 'A page label or page note of a paged view names a page group that none of its questions has.' },
  'question-not-in-view': { severity: 'warning', summary: 'A question appears in no view, so nobody can answer it.' },
  'sample-rubric': { severity: 'warning', summary: 'A sample rubric is disabled in deployed stages.' },
  // retrieval and cues (ARCH-ai-assistance section 4.1)
  'retrieval-question-allowed': { severity: 'error', summary: 'A retrieval corpus indexes a question that is not a text question, or one that must never reach an AI model.' },
  'retrieval-task-not-submitter': { severity: 'error', summary: 'An AI task that a requester can run draws on retrieval, which could show them another person\'s request.' },
  'ai-task-insights-valid': { severity: 'error', summary: 'An AI task asks for combined insights, which only the committee summary (committeeSummary) has.' },
  'ai-task-version-valid': { severity: 'error', summary: 'An AI task asks for version 2, which only the IT domain draft (doorDraft) has.' },
  'outcome-question-valid': { severity: 'error', summary: 'The question marked as the decision outcome is not a single-choice question, or more than one question is marked.' },
  'cue-suggests-routing': { severity: 'error', summary: 'A cue phrase suggests an answer that does not route a domain, or no other answer is left to check.' },
  'cue-phrase-too-short': { severity: 'error', summary: 'A cue phrase is a single word, which fires too often. A cue phrase needs at least two words.' },
  // routing adds (ARCH-ai-routing-adds 3.1)
  'routing-adds-criteria': { severity: 'error', summary: 'A routing criterion has a repeated id, no or repeated domains, a domain that is not a first-pass computed one, text outside 1 to 240 characters, or a question its domains\' rules do not read.' },
  'routing-adds-evidence-terms': { severity: 'error', summary: 'A routing criterion\'s evidence terms are not 1 to 40 distinct, non-empty, lower-case words or phrases.' },
  'routing-adds-evidence-unused': { severity: 'warning', summary: 'A routing criterion has evidence terms but no other criterion requires it, so they are never read.' },
  'routing-adds-task': { severity: 'error', summary: 'The routing-adds AI task has roles, no or unknown run-after transitions, no stages, an item limit outside 1 to 3, retrieval, or a first-pass domain without a criterion.' },
  // door requirements (ARCH-door-requirements section 9)
  'door-setting-undecided': { severity: 'error', summary: 'An active IT domain requirement still has a setting that has not been decided.' },
  'door-unknown-reference': { severity: 'error', summary: 'An IT domain requirement refers to a domain, view, stage, transition, document kind or question that does not exist.' },
  'door-question-scope': { severity: 'error', summary: 'An IT domain question is in a request view, or a request question is in an IT domain view.' },
  'door-question-read-by-request': { severity: 'error', summary: 'A request question, routing rule or workflow condition reads an IT domain question.' },
  'door-question-order': { severity: 'error', summary: 'An IT domain question comes before a request question.' },
  'door-open-in-terminal': { severity: 'error', summary: 'A questions or produced-document requirement is open in a closing stage.' },
  'door-gate-unsatisfiable': { severity: 'error', summary: 'A requirement blocks a transition that can never be reached while the requirement is open.' },
  'door-produced-document-submitter': { severity: 'error', summary: 'A document the requester issues must be readable by the requester.' },
  'door-shared-visibility': { severity: 'error', summary: 'A requirement the request owner shares with staff must let the owner see its content.' },
  'door-reviewer-before-review': { severity: 'error', summary: 'A requirement is assigned to the reviewer before reviews open.' },
  'external-form-url': { severity: 'error', summary: 'A form or template link is not a secure https:// address.' },
  'external-form-status': { severity: 'error', summary: 'An outside form has no completed status, or one that is not in its status list.' },
  'contact-invalid': { severity: 'error', summary: 'A contact has no valid name or email address.' },
  'door-contact-missing': { severity: 'warning', summary: 'An active requirement has nobody to contact.' },
  'door-duplicate-label': { severity: 'warning', summary: 'An IT domain question has the same wording as a request question.' },
  'document-kind-unused': { severity: 'warning', summary: 'A document kind is not used by any requirement.' },
  'table-columns': { severity: 'error', summary: 'A table question has too many columns, repeated column ids, too many rows, or columns on a non-table question.' },
  'table-columns-missing': { severity: 'error', summary: 'A table question has no columns, no row limit, or a column without a label.' },
  'ai-documents-not-scoring': { severity: 'error', summary: 'Documents are offered to an AI task that is not domain scoring.' },
  'ai-door-draft-domain': { severity: 'error', summary: 'An AI drafting task does not name exactly one IT domain, or its target is not that IT domain\'s view.' },
  'template-empty': { severity: 'error', summary: 'A produced-document template has no sections, or a section has no content.' },
  'door-sample-setup': { severity: 'warning', summary: 'An IT domain item holds local sample values, not a decision.' },
} as const satisfies Record<string, { severity: LintSeverity; summary: string }>;

export type LintRuleId = keyof typeof LINT_RULES;
export const LINT_RULE_IDS = Object.keys(LINT_RULES) as LintRuleId[];
