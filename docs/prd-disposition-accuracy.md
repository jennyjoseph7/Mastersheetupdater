# PRD: Disposition Accuracy for Syncer and Conversation Processing

**Status:** Proposed | **Prepared:** 2026-12-04
**Audience:** Product and engineering teams working on Syncer and conversation disposition processing

## 1. Executive summary

Improve disposition decisions across pre-sales Syncer, post-sales Syncer, and the conversation post-processing worker. The product target is 95–98% measured accuracy, with safe handling for uncertain, malformed, and unsupported cases.

The inspected code does not provide a measured accuracy baseline, an adjudicated evaluation set, or an evaluation scorer for these flows. The reported 80–85% is therefore an estimate that cannot yet be assigned to pre-sales, post-sales, or backend processing. No flow can currently be confirmed as below 80% or below 88% from the available evidence.

| Flow inspected | Measured accuracy found | Below 80% / 88%? |
| --- | --- | --- |
| Pre-sales Syncer audit | Not found | Unknown |
| Post-sales Syncer audit | Not found | Unknown |
| Backend conversation disposition | Not found | Unknown |

This is the current evidence-based answer to which flow is under the thresholds: there is not enough labeled evidence to identify one.

The first deliverable must be a trustworthy baseline. Label a representative sample, score each flow separately, and prioritize flows using these bands:

| Measured accuracy | Priority |
| --- | --- |
| Below 80% | Critical; remediate first |
| 80% to below 88% | High; remediate next |
| 88% to below 95% | Improve and keep out of unreviewed auto-correction |
| 95% or higher | Candidate for release only after the statistical and safety gates below pass |

Prompt changes alone do not establish accuracy. Every claimed score must come from a frozen, human-adjudicated holdout set and a reproducible report.

## 2. Problem

The current Syncer flows ask an LLM whether an uploaded row's disposition is correct and, when it thinks the row is wrong, propose a correction. The conversation worker also classifies calls into a context-dependent disposition taxonomy. Today, correction counts and model responses are visible, but they are not measured against independently labeled ground truth.

Several behaviors can make the displayed result look more certain than the evidence supports:

- The UI reports “all dispositions appear correct” when it has no corrections to display. That does not prove every candidate received a valid decision.
- A missing decision can be cached as `isCorrect: true` in both Syncer flows.
- The Syncer parsers use `Boolean(item.isCorrect)`. A string value such as `"false"` becomes `true` in JavaScript.
- Pre-sales, post-sales, and backend processing maintain disposition definitions in separate places. The backend selects labels by call origin, campaign type, and subtype, so a label valid in one branch may be invalid in another.
- The branded Syncer frontend in `autobot_agents` and the separate `Mastersheetupdater` app have diverged. Prompt and taxonomy improvements in one copy are not automatically active in the other.

These are reliability and measurement gaps. They do not establish that current accuracy is below any particular threshold.

## 3. Goals

1. Measure pre-sales, post-sales, and backend disposition performance independently.
2. Identify which flow is below 80%, below 88%, or below the 95% release target using labeled evidence.
3. Improve exact disposition decisions while keeping false corrections low.
4. Treat missing, malformed, ambiguous, and unsupported results as unresolved; never silently count them as correct.
5. Keep frontend labels, backend taxonomy, and evaluation labels aligned by call origin, campaign type, and subtype.
6. Provide reproducible metrics by flow and meaningful data slice, with a versioned audit trail.

## 4. Non-goals

- Rewriting the conversation-processing architecture before baseline errors are understood.
- Treating an LLM's self-reported confidence as an accuracy score.
- Claiming 95–98% accuracy from prompt review, correction counts, or a sample used to tune the prompt.
- Automatically applying low-confidence or invalid corrections.
- Expanding scope to sentiment, lead prioritization, or unrelated extracted fields, except where needed to isolate disposition scoring.

## 5. Product scope and current flow

### 5.1 Pre-sales Syncer

The branded Syncer page validates an existing disposition against summary/history and may propose a corrected disposition. Its prompt currently uses temperature 0.3. The page batches rows, applies returned corrections, caches decisions, and reports the correction count. The UI's completion message is not a measured accuracy result.

### 5.2 Post-sales Syncer

The branded post-sales page performs the same disposition correctness audit. The separate `Mastersheetupdater` copy also extracts a customer-confirmed service date, distinguishes customer commitments from dates stated by an agent, and resolves relative dates against the call date. The reviewed branded Syncer copy does not include that date-extraction behavior. If both applications are supported, evaluate date extraction as a separate task only for the deployment that includes it.

### 5.3 Backend conversation disposition processing

`start_worker_config.json` selects `conversation/lead_post_processing.py` for the conversation worker. The active unified task resolves call origin and campaign subtype, loads the matching options from `conversation/disposition_config.json`, sends the resolved taxonomy to `unified_post_processing.yaml`, then parses and applies the result. Inbound pre-sales, inbound post-sales, outbound, feedback, service-reminder, and service-overdue paths can have different valid labels. This classifier must have its own score; do not combine it with Syncer audit accuracy.

### 5.4 Frontend copies

The branded Syncer routes are in `autobot_agents/frontend/app/Syncer`. Similar pages exist in `Mastersheetupdater/app`. The two copies differ in prompts, taxonomies, and page logic. This PRD assumes the branded Syncer in `autobot_agents` is the live product owner and the backend taxonomy there is the worker source of truth. Before implementation, confirm whether the separate Mastersheetupdater app is also deployed. If it is supported, include it in parity checks and evaluation.

### 5.5 Flow overview

```mermaid
flowchart LR
  A[Pre-sales Syncer rows] --> D[Resolve stage and canonical taxonomy]
  B[Post-sales Syncer rows] --> D
  C[Conversation worker input] --> D
  D --> E[Build task-specific prompt]
  E --> F[LLM response]
  F --> G{Strict schema and taxonomy validation}
  G -->|Valid and sufficiently certain| H[Propose decision or correction]
  G -->|Missing, invalid, or uncertain| I[Needs review; preserve source value]
  H --> J[Human-adjudicated benchmark]
  I --> J
  J --> K[Per-flow metrics, slices, and release gate]
```

## 6. Accuracy definitions

Report metrics separately for each task. Do not publish a single blended number that can hide a weak flow or a rare-class failure.

| Task | Primary score | Required supporting scores |
| --- | --- | --- |
| Pre-sales Syncer audit | Final disposition exact-match accuracy against adjudicated canonical label | Incorrect-row detection precision/recall; correction precision; coverage; invalid/abstained rate |
| Post-sales Syncer audit | Final disposition exact-match accuracy | Incorrect-row detection precision/recall; correction precision; coverage; invalid/abstained rate |
| Post-sales date extraction, where deployed | Exact date accuracy, including correct `null` when no customer commitment exists | Date-present precision/recall; parse/format failure rate |
| Backend conversation classifier | Exact-match accuracy for `disposition` and `disposition_detail`, scored separately | Macro precision/recall/F1; per-class confusion; invalid-label rate; coverage |

Use canonical label IDs for scoring. Maintain an explicit alias/equivalence table for genuine legacy aliases; do not use fuzzy string similarity to turn a wrong label into a match. For audit tasks, separately score (a) whether the original label was correctly judged and (b) whether a proposed replacement matches the gold label.

Rows with insufficient evidence, missing model output, invalid JSON, wrong row mapping, or an out-of-taxonomy label are **unresolved/abstained**, never correct. Report coverage beside accuracy so a flow cannot reach a high score by refusing most rows.

## 7. Evaluation dataset and baseline

### 7.1 Gold-label protocol

- Build a de-identified sample from representative production rows and calls. Keep only fields required for disposition judgment.
- Include stage, origin/direction, campaign type, subtype, dealership, language, transcript quality/length, and existing label so results can be sliced.
- Have two trained reviewers independently label each item using the applicable taxonomy and evidence rubric. A third reviewer resolves disagreements. Record a short evidence note for each final label.
- For a complete transcript, use the transcript as primary evidence. For empty, short, or inconclusive transcripts, allow the approved summary and call outcome as evidence and permit an unresolved label.
- Deduplicate by call/conversation and related lead before splitting. Keep a time-based, blind test set that is never used for prompt tuning. Keep a separate development set for error analysis and experiments.
- Use a random production-representative sample for headline metrics. Oversample rare labels and known failure cases for diagnostics, then apply production weights when calculating aggregate estimates.

### 7.2 Baseline report

For each task and flow, report dataset version, sample size, source period, exact accuracy, 95% Wilson confidence interval, macro metrics, correction precision/recall, coverage, unresolved rate, and a confusion matrix. Break out supported language, origin, campaign type/subtype, dealership, transcript quality, and high-volume labels. Clearly mark slices with insufficient sample size.

Start with at least 2,000 adjudicated items per flow, or calculate a larger sample if needed to achieve a 95% confidence interval with approximately ±1 percentage point precision. If confirmed-date extraction is deployed, sample and score it separately. A smaller set may be used for an initial diagnostic, but it cannot support a 95% accuracy claim. Rare classes need separate evidence; do not infer rare-class performance from the aggregate score.

### 7.3 Triage rules

Apply the 80%, 88%, and 95% bands in the executive summary to each flow and major supported slice. Fix the worst measured flow first. A large slice with adequate sample size below 90% blocks general release even if the aggregate score passes. A class or slice without enough labels remains review-only until measured.

## 8. Functional requirements

### FR-1: Canonical taxonomy resolution

Resolve the exact allowed label set from call origin/direction, campaign type, and subtype before classification. Use the backend configuration as the current source of truth for the worker. Add an automated parity check for Syncer label lists and any supported Mastersheetupdater copy. Normalize documented aliases to canonical IDs before scoring and applying a correction.

### FR-2: Explicit decision states

Each row must end in one of these states: `correct`, `correction proposed`, `needs review`, or `failed to evaluate`. Include a reason and, when available, a validated canonical label. A row with no result, invalid boolean, invalid label, or parse failure must not enter the `correct` state.

### FR-3: Strict response validation

Validate response shape, required keys, types, row count, row identity, and allowed labels before consuming results. Accept booleans only as JSON booleans; never coerce strings or other truthy values. Validate date format and date semantics independently. Reject duplicate, missing, extra, or misindexed rows and record them as unresolved. Prefer provider-enforced structured output where available, but retain local schema validation as the final gate.

### FR-4: Safe correction behavior

Preserve the original disposition unless a valid correction is produced. Low-confidence, ambiguous, unsupported, or conflicting cases go to human review. Do not auto-apply a correction until its measured correction precision meets the release gate. Keep the proposed label and rationale visible so reviewers can accept or reject it.

### FR-5: Honest progress and result summary

Show totals for evaluated, correct, corrected/proposed, needs-review, and failed rows. Show “all dispositions appear correct” only when every eligible row has a valid, explicit correct decision. A zero correction count alone is not success. Cache keys must include input fingerprint and relevant prompt, model, taxonomy, and schema versions; do not let cached results cross evaluation versions.

### FR-6: Confidence and abstention

Treat model confidence as uncalibrated until validated against held-out labels. Choose the auto-decision threshold on the development set, then measure coverage and accuracy on the blind test set. Use abstention for uncertain inputs. Keep per-language and per-context calibration evidence; one threshold need not fit all supported slices.

### FR-7: Evaluation and version traceability

Every evaluation run records dataset version, prompt version, model identifier, taxonomy/config version, schema version, timestamp, and code revision. Store aggregate metrics and anonymized row-level outcomes. Do not log raw transcripts, tokens, credentials, or unnecessary customer data.

## 9. Release acceptance criteria

Release each task independently. Do not mark the whole system as passing because only one flow passes.

1. **Accuracy target:** 95–98% exact-match accuracy. The release claim “at least 95%” requires the one-sided 95% Wilson lower confidence bound to be at least 95% on the frozen blind set for each released flow. The point estimate and sample size must be shown.
2. **Correction quality:** correction precision and incorrect-row detection recall are each at least 95% on the blind set. Auto-applied corrections must meet at least 98% precision; otherwise keep them as review proposals.
3. **Coverage:** report coverage for every score. At least 90% of in-scope rows should receive an automatic decision for a flow claiming general availability. If coverage is lower, narrow the supported scope or keep the remaining cases in review.
4. **Class safety:** macro precision/recall/F1 are reported. No supported high-volume class or adequately sampled major slice may fall below 90% exact recall. Under-sampled classes remain review-only.
5. **Date extraction:** if post-sales confirmed-date extraction is in the deployed scope, it independently meets the 95% lower-confidence-bound gate, including correct nulls.
6. **Output integrity:** at least 99.5% of eligible rows produce a schema-valid, correctly mapped decision; invalid outputs abstain and never become “correct.” There are zero accepted out-of-taxonomy labels.
7. **Regression:** the blind set shows no material regression from the current measured baseline in any released flow or supported major slice. Freeze the test set before tuning and do not tune against it.
8. **Operational review:** run a shadow period on recent traffic, review false corrections and abstentions, then release gradually with a prompt/model rollback path.

If a metric misses its gate, report the result and keep the affected flow or slice in review. Do not relabel the threshold or remove difficult examples after seeing results.

## 10. Improvement plan for the next implementation

1. **Confirm runtime ownership.** Verify that `autobot_agents/frontend/app/Syncer` and its backend worker are deployed. Confirm whether `Mastersheetupdater` is also supported. Record the exact prompt, model, taxonomy, and schema versions used in production.
2. **Build the gold set and baseline.** Do not change prompts first. Produce per-flow scores, confidence intervals, coverage, confusion matrices, and the below-80/below-88 ranking.
3. **Fix integrity faults.** Replace truthiness coercion with strict boolean validation; make missing decisions unresolved; validate row identity/count and canonical labels; correct completion summaries and cache versioning.
4. **Analyze errors.** Group errors by confusion pair, taxonomy branch, transcript quality, language, and source. Separate taxonomy ambiguity, missing context, model error, parse failure, and wrong row mapping.
5. **Run controlled experiments.** Make small error-driven changes to taxonomy definitions and prompts. Compare model/prompt candidates on the development set with the same labels and inference settings. Use targeted examples only where error evidence supports them. Preserve the blind test set.
6. **Calibrate and shadow.** Select thresholds on development data, measure held-out coverage/accuracy, and run shadow traffic. Route unsupported cases to review.
7. **Release and monitor.** Gate each flow separately. Keep versioned metrics, review human overrides, and rerun the fixed regression suite whenever prompt, model, taxonomy, or parser changes.

## 11. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Class imbalance hides weak rare labels | Report macro and per-class metrics; use stratified diagnostics and review-only handling for under-sampled labels |
| Human reviewers disagree on taxonomy boundaries | Publish a short labeling rubric, adjudicate conflicts, and record approved alias/equivalence mappings |
| Prompt tuning overfits the evaluation data | Separate development and blind test sets; freeze test labels before experiments |
| Frontend and worker use different label definitions | Add taxonomy parity checks and version the resolved taxonomy used for every result |
| Parser or batch mapping silently marks rows correct | Strict schema/type/row validation; unresolved is a first-class state |
| Confidence threshold lowers coverage too far | Report accuracy and coverage together; define supported scope and review path per slice |
| Data exposure in evaluation artifacts | De-identify, restrict access, minimize retained fields, and keep raw customer text out of ordinary logs |

## 12. Handoff instructions

The implementing model should begin with the runtime ownership check and a read-only map of active pre-sales, post-sales, and worker paths. Then propose the evaluation schema, gold-label rubric, and baseline report format before changing prompts. The first implementation milestone is a defensible per-flow baseline plus fail-closed result handling; prompt tuning follows the baseline error analysis.

Do not promise a fixed accuracy before the frozen evaluation passes. Report the observed estimate, confidence interval, coverage, and limitations for each flow.

## 13. Evidence checked

The following files informed this PRD. Line numbers reflect the workspace reviewed on 2026-12-04.

| Area | Evidence |
| --- | --- |
| Active conversation worker | `autobot_agents/start_worker_config.json:61-65`; `autobot_agents/conversation/lead_post_processing.py:4387-4555` |
| Backend taxonomy resolution | `autobot_agents/conversation/disposition_config.json:1-95, 286-341`; `autobot_agents/conversation/lead_post_processing.py:2983-3039` |
| Active backend prompt and parse | `autobot_agents/conversation/prompts_file/unified_post_processing.yaml:1-110`; `autobot_agents/conversation/lead_post_processing.py:4520-4555` |
| Branded Syncer routes | `autobot_agents/frontend/app/Syncer/_lib/SyncerHeader.tsx:7-14` |
| Pre-sales Syncer prompt/parser/result handling | `autobot_agents/frontend/app/Syncer/disposition-sync/pre-sales-prompt-builder.ts:104-254`; `autobot_agents/frontend/app/Syncer/disposition-sync/page.tsx:595-617` |
| Post-sales Syncer prompt/parser/result handling | `autobot_agents/frontend/app/Syncer/post-sales-sync/prompt-builder.ts:48-173`; `autobot_agents/frontend/app/Syncer/post-sales-sync/page.tsx:600-624` |
| Separate frontend copy | `Mastersheetupdater/app/disposition-sync-v2/pre-sales-prompt-builder.ts:1-270`; `Mastersheetupdater/app/post-sales-sync/prompt-builder.ts:1-221`; corresponding page and taxonomy files |

No measured accuracy report, gold-label dataset, or disposition evaluation scorer was found in the inspected Syncer and conversation-processing areas. This finding is limited to the inspected repositories and paths; it is not a claim that no external report exists.
