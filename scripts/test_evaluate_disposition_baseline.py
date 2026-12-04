#!/usr/bin/env python3
"""Unit tests for the Phase 0 disposition baseline scorer."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from scripts.evaluate_disposition_baseline import (
    effective_predicted_label,
    score_group,
    write_outputs,
)


class EvaluateDispositionBaselineTests(unittest.TestCase):
    def test_correct_state_falls_back_to_source_label_when_predicted_omitted(self):
        row = {
            "case_id": "c1",
            "task_id": "T4_PRE_SALES_SYNCER",
            "annotation_status": "adjudicated",
            "gold_label": "REQUESTED CALLBACK",
            "source_label": "REQUESTED CALLBACK",
            "predicted_label": None,
            "decision_state": "correct",
            "model_says_source_wrong": False,
        }
        self.assertEqual(effective_predicted_label(row), "REQUESTED CALLBACK")

        res = score_group([row])
        self.assertEqual(res["exact_match_accuracy"], 1.0)
        self.assertEqual(res["automated_coverage"], 1.0)
        self.assertEqual(res["auto_decision_accuracy"], 1.0)

    def test_needs_review_and_failed_never_count_as_predicted(self):
        rows = [
            {
                "case_id": "c2",
                "task_id": "T5_POST_SALES_SYNCER",
                "annotation_status": "adjudicated",
                "gold_label": "NOT INTERESTED",
                "source_label": "NOT INTERESTED",
                "predicted_label": "SERVICE BOOKED",
                "decision_state": "needs_review",
                "model_says_source_wrong": True,
                "error_bucket": "E1",
            },
            {
                "case_id": "c3",
                "task_id": "T5_POST_SALES_SYNCER",
                "annotation_status": "adjudicated",
                "gold_label": "SERVICE BOOKED",
                "source_label": "NOT INTERESTED",
                "predicted_label": "SERVICE BOOKED",
                "decision_state": "failed_to_evaluate",
                "raw_is_correct": "false",
                "row_index_valid": False,
                "schema_valid": False,
            },
        ]
        res = score_group(rows)
        self.assertEqual(res["n_adjudicated"], 2)
        self.assertEqual(res["n_missing_prediction"], 2)
        self.assertEqual(res["automated_coverage"], 0.0)
        self.assertEqual(res["boolean_invalid_n"], 1)
        self.assertEqual(res["row_index_invalid_n"], 1)
        self.assertEqual(res["schema_invalid_n"], 1)
        self.assertEqual(res["error_buckets"].get("E1"), 1)

    def test_alias_normalization_and_outputs(self):
        rows = [
            {
                "case_id": "c4",
                "task_id": "T2_POST_SALES_SERVICE_BACKEND",
                "annotation_status": "adjudicated",
                "gold_label": "ALREADY SERVICED",
                "predicted_label": "SERVICE ALREADY DONE",
                "decision_state": "auto_applied",
                "metadata": {"language": "Tamil", "dealership_group": "South-A", "call_status": "completed"},
            }
        ]
        aliases = {"SERVICE ALREADY DONE": "ALREADY SERVICED"}
        with tempfile.TemporaryDirectory() as tmp:
            summary = write_outputs(rows, Path(tmp), aliases=aliases)
            self.assertEqual(summary["tasks"]["T2_POST_SALES_SERVICE_BACKEND"]["exact_match_accuracy"], 1.0)
            slice_fields = {(s["field"], s["value"]) for s in summary["slices"]}
            self.assertIn(("dealership_group", "South-A"), slice_fields)
            self.assertIn(("call_status", "completed"), slice_fields)


if __name__ == "__main__":
    unittest.main()
