#!/usr/bin/env python3
"""Score adjudicated disposition predictions from de-identified JSONL."""

from __future__ import annotations

import argparse
import csv
import json
import math
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any


Z_95 = 1.959963984540054
Z_ONE_SIDED_95 = 1.6448536269514722
DECISION_STATES = {
    "correct",
    "correction_proposed",
    "auto_applied",
    "needs_review",
    "failed_to_evaluate",
}


def wilson_interval(successes: int, total: int) -> tuple[float | None, float | None]:
    if total == 0:
        return None, None
    p = successes / total
    z2 = Z_95 * Z_95
    denominator = 1 + z2 / total
    center = (p + z2 / (2 * total)) / denominator
    radius = Z_95 * math.sqrt((p * (1 - p) / total) + z2 / (4 * total * total)) / denominator
    return max(0.0, center - radius), min(1.0, center + radius)


def wilson_lower_one_sided_95(successes: int, total: int) -> float | None:
    if total == 0:
        return None
    z = Z_ONE_SIDED_95
    p = successes / total
    z2 = z * z
    denominator = 1 + z2 / total
    center = (p + z2 / (2 * total)) / denominator
    radius = z * math.sqrt((p * (1 - p) / total) + (z2 / (4 * total * total))) / denominator
    return max(0.0, center - radius)


def label(value: Any, aliases: dict[str, str] | None = None) -> str | None:
    if value is None or value == "":
        return None
    text = str(value).strip()
    if aliases and text in aliases:
        return aliases[text]
    return text


def effective_predicted_label(row: dict[str, Any], aliases: dict[str, str] | None = None) -> str | None:
    state = row.get("decision_state")
    if state in {"needs_review", "failed_to_evaluate"}:
        return None
    pred = label(row.get("predicted_label"), aliases)
    if pred is not None:
        return pred
    if state == "correct":
        return label(row.get("source_label"), aliases)
    return None


def read_rows(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open(encoding="utf-8") as stream:
        for line_no, raw in enumerate(stream, 1):
            if not raw.strip():
                continue
            try:
                row = json.loads(raw)
            except json.JSONDecodeError as exc:
                raise ValueError(f"Invalid JSON on line {line_no}: {exc.msg}") from exc
            if not isinstance(row, dict):
                raise ValueError(f"Line {line_no} must contain a JSON object")
            if not row.get("case_id") or not row.get("task_id"):
                raise ValueError(f"Line {line_no} requires case_id and task_id")
            state = row.get("decision_state")
            if state is not None and state not in DECISION_STATES:
                raise ValueError(f"Line {line_no} has unknown decision_state: {state}")
            rows.append(row)
    return rows


def score_group(rows: list[dict[str, Any]], aliases: dict[str, str] | None = None) -> dict[str, Any]:
    adjudicated = [r for r in rows if r.get("annotation_status", "adjudicated") == "adjudicated"]
    comparable = [r for r in adjudicated if label(r.get("gold_label"), aliases) is not None]
    unresolved = len(rows) - len(comparable)
    predicted = [r for r in comparable if effective_predicted_label(r, aliases) is not None]
    correct = sum(effective_predicted_label(r, aliases) == label(r.get("gold_label"), aliases) for r in predicted)
    low, high = wilson_interval(correct, len(predicted))

    labels = sorted({label(r.get("gold_label"), aliases) for r in comparable} - {None})
    per_class: dict[str, dict[str, float | int]] = {}
    f1_values: list[float] = []
    precision_values: list[float] = []
    recall_values: list[float] = []
    for gold_label in labels:
        tp = sum(label(r.get("gold_label"), aliases) == gold_label and effective_predicted_label(r, aliases) == gold_label for r in comparable)
        fp = sum(label(r.get("gold_label"), aliases) != gold_label and effective_predicted_label(r, aliases) == gold_label for r in comparable)
        fn = sum(label(r.get("gold_label"), aliases) == gold_label and effective_predicted_label(r, aliases) != gold_label for r in comparable)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        per_class[gold_label] = {"support": tp + fn, "precision": precision, "recall": recall, "f1": f1}
        f1_values.append(f1)
        precision_values.append(precision)
        recall_values.append(recall)

    confusion: Counter[tuple[str, str]] = Counter()
    error_buckets: Counter[str] = Counter()
    for row in comparable:
        gold = label(row.get("gold_label"), aliases)
        prediction = effective_predicted_label(row, aliases) or "<UNRESOLVED>"
        if gold is not None:
            confusion[(gold, prediction)] += 1
            if prediction != gold and row.get("error_bucket"):
                error_buckets[str(row["error_bucket"])] += 1

    auto_states = {"correct", "auto_applied"}
    auto_decided = [r for r in comparable if r.get("decision_state") in auto_states and effective_predicted_label(r, aliases) is not None]
    auto_correct = sum(effective_predicted_label(r, aliases) == label(r.get("gold_label"), aliases) for r in auto_decided)
    coverage = len(auto_decided) / len(comparable) if comparable else None
    auto_accuracy = auto_correct / len(auto_decided) if auto_decided else None

    audit_rows = [r for r in comparable if "source_label" in r and isinstance(r.get("model_says_source_wrong"), bool)]
    detect_tp = detect_fp = detect_fn = corrections = correction_tp = 0
    for row in audit_rows:
        source_wrong = label(row.get("source_label"), aliases) != label(row.get("gold_label"), aliases)
        model_wrong = row["model_says_source_wrong"]
        detect_tp += source_wrong and model_wrong
        detect_fp += (not source_wrong) and model_wrong
        detect_fn += source_wrong and (not model_wrong)
        if row.get("decision_state") in {"correction_proposed", "auto_applied"} and label(row.get("predicted_label"), aliases) is not None:
            corrections += 1
            correction_tp += label(row.get("predicted_label"), aliases) == label(row.get("gold_label"), aliases)

    state_counts = Counter(r.get("decision_state", "unspecified") for r in rows)
    invalid_schema = sum(r.get("schema_valid") is False for r in rows)
    invalid_index = sum(r.get("row_index_valid") is False for r in rows)
    invalid_boolean = sum("raw_is_correct" in r and not isinstance(r["raw_is_correct"], bool) for r in rows)
    detection_precision = detect_tp / (detect_tp + detect_fp) if detect_tp + detect_fp else None
    detection_recall = detect_tp / (detect_tp + detect_fn) if detect_tp + detect_fn else None
    correction_precision = correction_tp / corrections if corrections else None

    return {
        "n_rows": len(rows),
        "n_adjudicated": len(comparable),
        "n_unresolved_gold": unresolved,
        "n_missing_prediction": len(comparable) - len(predicted),
        "exact_match_accuracy": correct / len(predicted) if predicted else None,
        "accuracy_wilson_95_low": low,
        "accuracy_wilson_95_high": high,
        "auto_decided_n": len(auto_decided),
        "auto_decision_accuracy": auto_accuracy,
        "auto_decision_wilson_95_one_sided_low": wilson_lower_one_sided_95(auto_correct, len(auto_decided)),
        "automated_coverage": coverage,
        "macro_precision": sum(precision_values) / len(precision_values) if precision_values else None,
        "macro_recall": sum(recall_values) / len(recall_values) if recall_values else None,
        "macro_f1": sum(f1_values) / len(f1_values) if f1_values else None,
        "detection_precision": detection_precision,
        "detection_recall": detection_recall,
        "correction_precision": correction_precision,
        "correction_n": corrections,
        "schema_invalid_n": invalid_schema,
        "row_index_invalid_n": invalid_index,
        "boolean_invalid_n": invalid_boolean,
        "decision_states": dict(state_counts),
        "error_buckets": dict(error_buckets),
        "per_class": per_class,
        "confusion": confusion,
    }


def metrics_without_confusion(metrics: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in metrics.items() if key != "confusion"}


def write_outputs(rows: list[dict[str, Any]], output_dir: Path, aliases: dict[str, str] | None = None) -> dict[str, Any]:
    output_dir.mkdir(parents=True, exist_ok=True)
    groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    slices: dict[tuple[str, str, str], list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        task = str(row["task_id"])
        groups[task].append(row)
        for field in ("language", "origin", "campaign_sub_type", "transcript_quality", "dealership_group", "call_status"):
            value = (row.get("metadata") or {}).get(field)
            if value not in (None, ""):
                slices[(task, field, str(value))].append(row)

    summary: dict[str, Any] = {"tasks": {}, "slices": []}
    confusion_rows: list[dict[str, Any]] = []
    for task, task_rows in sorted(groups.items()):
        result = score_group(task_rows, aliases)
        summary["tasks"][task] = metrics_without_confusion(result)
        for (gold, prediction), count in sorted(result["confusion"].items()):
            confusion_rows.append({"task_id": task, "gold_label": gold, "predicted_label": prediction, "count": count})
    for (task, field, value), slice_rows in sorted(slices.items()):
        result = score_group(slice_rows, aliases)
        summary["slices"].append({"task_id": task, "field": field, "value": value, **metrics_without_confusion(result)})

    (output_dir / "baseline_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (output_dir / "confusion_matrix.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=["task_id", "gold_label", "predicted_label", "count"])
        writer.writeheader()
        writer.writerows(confusion_rows)
    with (output_dir / "flow_scorecard.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        fields = ["task_id", "n_rows", "n_adjudicated", "n_unresolved_gold", "n_missing_prediction", "exact_match_accuracy", "accuracy_wilson_95_low", "accuracy_wilson_95_high", "auto_decided_n", "auto_decision_accuracy", "auto_decision_wilson_95_one_sided_low", "automated_coverage", "macro_precision", "macro_recall", "macro_f1", "detection_precision", "detection_recall", "correction_precision", "correction_n", "schema_invalid_n", "row_index_invalid_n", "boolean_invalid_n"]
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        for task, metrics in summary["tasks"].items():
            writer.writerow({field: json.dumps(metrics[field]) if field == "decision_states" else metrics.get(field) for field in fields})
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="De-identified adjudicated JSONL")
    parser.add_argument("--output-dir", type=Path, default=Path("docs/evaluation/phase0-results"))
    parser.add_argument("--aliases", type=Path, default=None, help="Optional JSON file mapping exact legacy aliases to canonical IDs")
    args = parser.parse_args()
    try:
        rows = read_rows(args.input)
        if not rows:
            raise ValueError("Input has no cases")
        aliases = json.loads(args.aliases.read_text(encoding="utf-8")) if args.aliases else None
        summary = write_outputs(rows, args.output_dir, aliases)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f"Scored {sum(v['n_rows'] for v in summary['tasks'].values())} rows across {len(summary['tasks'])} tasks.")
    print(f"Aggregate outputs: {args.output_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
