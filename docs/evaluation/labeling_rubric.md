# Disposition Evaluation Labeling Rubric

**Status:** Phase 0 draft for reviewer approval  
**Purpose:** Create consistent, auditable ground truth for disposition evaluation. This rubric does not change production taxonomies or prompts.

## 1. Annotation unit and privacy

One record represents one call or conversation for one evaluation task. Assign a random `case_id`; do not use phone numbers, lead IDs, names, or session IDs as identifiers in committed evaluation files. Keep source-to-case mappings outside the repository with restricted access. Do not commit transcripts or customer data.

Deduplicate by normalized phone and lead/conversation identity before splitting data. A caller or lead must not occur in both a development/pilot set and a future blind holdout. Keep source period and sampling method with the restricted dataset manifest.

## 2. Evidence hierarchy

1. Use the complete customer/agent transcript as primary evidence. Preserve speaker roles and turn order.
2. When the transcript is missing, empty, or inconclusive (including no more than two non-informative turns), reviewers may use the approved summary, call outcome, duration, and hangup reason. Record which fallback evidence was used.
3. Do not treat agent speech, synthetic markers such as `__init__`, ASR noise markers, or passive acknowledgements alone as customer intent.
4. If evidence conflicts or cannot support one label, annotate `unresolved`. Do not force a disposition.
5. Record one short evidence excerpt or timestamp reference. Keep the excerpt in the restricted annotation store, not in ordinary logs or committed aggregate reports.

## 3. Review process

- Two reviewers independently annotate every sampled case without seeing each other's labels or the model prediction.
- Each reviewer records canonical labels, evidence quality, and an evidence reference.
- A third reviewer adjudicates every disagreement and records the resolved label and reason.
- Report raw agreement and Cohen's kappa where the label distribution supports it. Keep unresolved cases visible; exclude them from exact-match scoring and report their count/rate separately.
- Freeze the rubric and alias mapping before reviewers inspect model errors. Changes require a new rubric version and relabeling of affected cases.

## 4. Labels to record

Use separate task records when one call is used for more than one task. Do not combine the fields into one accuracy number.

| Task | Gold fields |
| --- | --- |
| Backend or Syncer disposition | `gold_macro_disposition` and `gold_disposition_detail`, each scored independently |
| Syncer audit | Above fields plus `source_disposition` and `source_disposition_detail`; derive whether the source label is correct from the gold label |
| Feedback disposition | Feedback outcome/state plus contact/reachability outcome as separate fields; score feedback sentiment only when feedback is actually elicited |
| Complaint extraction, if live | Canonical complaint category and each structured slot separately |
| Confirmed date, if live | Customer-committed date in ISO `YYYY-MM-DD`, or explicit `null` when no commitment exists |

For every case, also record `case_id`, `task_id`, `repo`, `origin`, `campaign_type`, `campaign_sub_type`, `dealership_group`, `language`, `transcript_quality`, `call_status`, `annotation_status` (`adjudicated` or `unresolved`), and `rubric_version`. Use coarse dealership groups in committed reports to avoid exposing customer or dealer information unnecessarily.

### Canonical IDs and aliases

Reviewers label concepts using the exact evaluation-only canonical ID list approved before annotation. Maintain aliases in a versioned lookup file; normalize only exact approved aliases. Do not use fuzzy matching. Preserve both the observed source label and its canonical mapping for audit. If a label has no approved mapping, flag it for rubric review instead of silently mapping it.

Do not treat `FEEDBACK PROVIDED` as an exact alias for one sentiment state. It indicates feedback was collected; satisfied, neutral, dissatisfied, and unresolved describe different outcomes. Score collection/reachability and feedback state separately unless an approved business rule defines a combined field.

Before annotation, product owners must resolve ambiguous taxonomy boundaries, including:

- booked versus planned (what date/time or explicit slot evidence is required);
- service completed here versus already serviced elsewhere;
- requested callback versus future follow-up versus postponed;
- no response versus voicemail, audio failure, or customer/agent disconnect;
- feedback collected versus feedback sentiment/state;
- date stated by the customer versus date stated by the agent.

These are rubric decisions, not production-taxonomy edits.

## 5. Pilot sampling

Use a production-representative sample for headline estimates. Add labeled diagnostic oversamples for rare or safety-critical labels, languages, and transcript-quality cases; report those separately unless production weights are available. Record counts for every slice. A slice too small to estimate reliably is `insufficient evidence`, not a pass.

For the initial diagnostic pilot, target 200–400 adjudicated cases per confirmed live task if available. This pilot identifies likely error clusters; it does not establish a 95% release claim. A later blind holdout must be independently sampled and sized for the required confidence bound (the master PRD target is 2,000 items per released flow).

## 6. Scoring input contract

The offline scorer consumes one JSON object per line. It must not contain raw transcripts or direct identifiers.

```json
{
  "case_id": "opaque-random-id",
  "task_id": "T4_PRE_SALES_SYNCER",
  "annotation_status": "adjudicated",
  "gold_label": "CANONICAL_LABEL_ID",
  "source_label": "CANONICAL_LABEL_ID",
  "predicted_label": "CANONICAL_LABEL_ID",
  "decision_state": "correct",
  "model_says_source_wrong": false,
  "row_index_valid": true,
  "schema_valid": true,
  "metadata": {
    "origin": "outbound",
    "language": "Tamil",
    "transcript_quality": "complete",
    "campaign_sub_type": "lead qualification"
  }
}
```

`gold_label` is a single task-specific canonical value. For disposition macro and detail, emit separate task rows or use a separate scorer invocation for each field. `predicted_label` is the final label produced by the untouched flow; leave it null when the flow abstained or failed. Valid decision states are `correct`, `correction_proposed`, `auto_applied`, `needs_review`, and `failed_to_evaluate`.

For syncer audit metrics, provide `source_label` and a strict boolean `model_says_source_wrong`; provide `predicted_label` only when a corrected label was proposed/applied. Invalid booleans and row mappings count as failures, never correct. Unresolved gold rows are retained in counts and excluded from accuracy denominators.
