# Phase 0 Baseline Report

**Status:** Incomplete — runtime deployment and adjudicated pilot data not available in the inspected repositories  
**Prepared:** 2026-12-04  
**Rule:** No empirical accuracy claim until adjudicated labels and untouched pipeline outputs are scored.

## Executive finding

No flow can currently be confirmed below 80% or 88%. The inspected repositories contain implementation code and taxonomies, but no adjudicated disposition evaluation set or scored baseline report was found in the inspected areas. The previously cited 80–85% remains unassigned and unverified.

This report separates repository configuration from production deployment. A worker entrypoint or frontend route in source does not prove that it is the version serving production traffic.

Repository checks found no checked-in, representative disposition pilot. The `seed/` interaction arrays are empty; existing model tests use mocked responses and are not accuracy evaluations. `benchmark_for_post_contact_status.py` measures delivery-status latency, not disposition accuracy. The two frontend applications are separate static exports; no checked-in hosting manifest proves which hostname/build is live.

Expanded data search found no pilot in the supplied attachments or checked-in CSV/XLSX/JSONL files. The 17 records in `autobot_agents/fulldata.json` concern vehicle comparisons and sentiment fields, not disposition labels. `Channel_Insights_Report.xlsx` contains channel/query summaries, not disposition accuracy. The checked-in `data/*.json` files are model/schema descriptors, not call records. These sources cannot serve as a disposition gold set.

## Runtime ownership matrix

| Flow | Repository evidence | Production ownership | Phase 0 status |
| --- | --- | --- | --- |
| Branded pre-sales Syncer | `autobot_agents/frontend/app/Syncer/disposition-sync`; route listed in `frontend/app/Syncer/_lib/SyncerHeader.tsx` | Not verified from repository alone | Pending deployment/build URL confirmation |
| Branded post-sales Syncer | `autobot_agents/frontend/app/Syncer/post-sales-sync`; route listed in `frontend/app/Syncer/_lib/SyncerHeader.tsx` | Not verified from repository alone | Pending deployment/build URL confirmation |
| Standalone pre-sales Syncer | `Mastersheetupdater/app/disposition-sync-v2` | Not verified from repository alone | Pending deployment/build URL confirmation |
| Standalone post-sales Syncer | `Mastersheetupdater/app/post-sales-sync` | Not verified from repository alone | Pending deployment/build URL confirmation; this copy contains `confirmedDate` extraction code |
| Conversation worker | `autobot_agents/start_worker_config.json:61-65` selects `conversation/lead_post_processing.py` | Configured entrypoint found; deployed worker version not verified | Repository-configured path confirmed; deployment confirmation pending |
| Feedback worker/extractor | `lead_post_processing.py` contains feedback processing paths and `popular_vehicles_report.yaml` | Live invocation per campaign not verified | Need deployed pipeline/task configuration or anonymized execution trace |

The repository build settings confirm separate frontend applications: the AutoBot frontend has its own production static-export configuration (`autobot_agents/frontend/next.config.mjs`), while Mastersheetupdater is mounted under `/Mastersheetupdater` and has separate development proxies (`next.config.ts`). These establish distinct build targets, not production hosting ownership.

### Source-configured Syncer calls

Both repositories contain browser-side LLM request configuration. The presence of a gateway URL or model default in source does not prove that deployment uses that code or that the gateway accepts the configured model. Record the deployed build revision, URL, model identifier, temperature, and prompt/config version during ownership confirmation. Do not send credentials or tokens in the report.

## Baseline scorecard

| Task | N adjudicated | Accuracy / 95% Wilson CI | Coverage | Status |
| --- | ---: | --- | --- | --- |
| T1 pre-sales backend macro/detail | 0 | Not measured | Not measured | Pilot labels and predictions required |
| T2 post-sales service backend macro/detail | 0 | Not measured | Not measured | Pilot labels and predictions required |
| T3 feedback disposition | 0 | Not measured | Not measured | Confirm live path and label rubric first |
| T3B complaint extraction, if live | 0 | Not measured | Not measured | Confirm live invocation and annotate slots |
| T4 pre-sales Syncer audit | 0 | Not measured | Not measured | Confirm deployed frontend and collect cases |
| T5 post-sales Syncer audit | 0 | Not measured | Not measured | Confirm deployed frontend and collect cases |
| T6 confirmed date, if live | 0 | Not measured | Not measured | Confirm standalone app deployment and collect cases |

No rows were scored. Consequently, the `<80%` and `<88%` rankings are unavailable. Do not interpret structural code findings as measured accuracy.

## Confirmed repository-level risks for pilot instrumentation

These observations identify what the pilot should count; they do not quantify their production frequency or accuracy impact.

- Syncer parsers use JavaScript truthiness for `isCorrect`; the string `"false"` is truthy.
- Syncer result/cache paths can mark missing decisions as correct and display an all-correct message based on zero corrections.
- Pre-sales Syncer candidate selection in `autobot_agents` is limited to `engaged`; post-sales candidate selection is limited to `completed`.
- Post-sales `isServiceBooked` includes an `interested` substring match, which also matches `not interested`.
- `buildSessionMap` passes the detected history column name to the formatter rather than the cell value.
- Backend subtype loading merges common and subtype entries without the base vertical entries on the matched subtype path.
- The frontend copies differ; confirm which are deployed before pooling results or applying a fix to only one copy.

## Data and annotation requirements

1. Confirm runtime/build ownership for each row in the matrix, including model and prompt versions. Record source evidence and the person/system that supplied deployment confirmation.
2. Create a de-identified pilot manifest with opaque case IDs using `docs/evaluation/pilot_manifest_template.csv`. Keep raw call data and source-ID mapping in restricted storage, outside Git.
3. Obtain two independent annotations and adjudicate disagreements using `docs/evaluation/labeling_rubric.md`.
4. Capture untouched production outputs or replay the exact deployed version against the approved pilot. Preserve `decision_state`, source label, final prediction, parser/schema validity, and row identity.
5. Run `scripts/evaluate_disposition_baseline.py` on the adjudicated JSONL. Archive aggregate JSON/CSV outputs only; no transcript text or direct identifiers.

## Exit status

Phase 0 is **not complete**. The rubric and offline scorer define the measurement path, but the baseline requires (a) production deployment confirmation, (b) approved de-identified pilot cases, (c) human adjudications, and (d) untouched model outputs. No prompt, taxonomy, or production runtime changes are included in Phase 0.
