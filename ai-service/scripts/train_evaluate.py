"""Leak-Free Model Training & Evaluation Script (Stage 4 / Session 9).

Splits synthetic_tasks.csv into strict stratified 70% train / 15% validation / 15% test
partitions, fits preprocessing exclusively on train, tunes candidates on validation,
evaluates Rule-Based Baseline + 4 ML models on held-out test, and exports artifacts.
"""

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
from typing import Any, Dict, List, Tuple
import warnings

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(AI_SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_ROOT))

from app.baseline_rules import OVERLOAD_THRESHOLD_PCT, predict_dataframe as predict_baseline

RANDOM_SEED = 42
CLASS_LABELS = ["critical", "high", "medium", "low"]

FEATURE_COLUMNS = [
    "days_until_deadline",
    "business_impact",
    "dependency_count",
    "complexity",
    "estimated_hours",
    "employee_current_load_pct",
    "employee_past_ontime_rate",
]

FORBIDDEN_LEAKAGE_COLUMNS = {
    "task_id",
    "data_source",
    "priority",
    "actual_completion_delay",
    "completed_on_time",
    "final_priority",
    "manager_action",
}

DATA_PATH = AI_SERVICE_ROOT / "data" / "synthetic_tasks.csv"
MODELS_DIR = AI_SERVICE_ROOT / "models"
MODEL_ARTIFACT_PATH = MODELS_DIR / "priority_model.joblib"
METADATA_ARTIFACT_PATH = MODELS_DIR / "priority_model_metadata.json"


def compute_metrics(y_true: pd.Series, y_pred: List[str]) -> Dict[str, float]:
    """Compute Precision, Recall, Macro F1, Critical Recall, and Accuracy."""
    macro_precision = precision_score(
        y_true, y_pred, labels=CLASS_LABELS, average="macro", zero_division=0
    )
    macro_recall = recall_score(
        y_true, y_pred, labels=CLASS_LABELS, average="macro", zero_division=0
    )
    macro_f1 = f1_score(
        y_true, y_pred, labels=CLASS_LABELS, average="macro", zero_division=0
    )
    per_class_recall = recall_score(
        y_true, y_pred, labels=CLASS_LABELS, average=None, zero_division=0
    )
    critical_recall = float(per_class_recall[CLASS_LABELS.index("critical")])
    accuracy = accuracy_score(y_true, y_pred)

    return {
        "precision": round(float(macro_precision), 4),
        "recall": round(float(macro_recall), 4),
        "macro_f1": round(float(macro_f1), 4),
        "critical_recall": round(critical_recall, 4),
        "accuracy": round(float(accuracy), 4),
    }


def build_candidate_grids() -> Dict[str, List[Tuple[str, Pipeline]]]:
    """Define leak-free scikit-learn Pipelines tuned strictly on validation set."""
    return {
        "Logistic Regression": [
            (
                f"C={c}, class_weight={cw}",
                Pipeline(
                    [
                        ("scaler", StandardScaler()),
                        (
                            "clf",
                            LogisticRegression(
                                C=c,
                                class_weight=cw,
                                max_iter=1500,
                                random_state=RANDOM_SEED,
                            ),
                        ),
                    ]
                ),
            )
            for c in (0.5, 1.0, 3.0)
            for cw in (None, "balanced")
        ],
        "Decision Tree": [
            (
                f"max_depth={depth}, min_samples_leaf={leaf}",
                Pipeline(
                    [
                        (
                            "clf",
                            DecisionTreeClassifier(
                                max_depth=depth,
                                min_samples_leaf=leaf,
                                random_state=RANDOM_SEED,
                            ),
                        )
                    ]
                ),
            )
            for depth in (5, 7, 9)
            for leaf in (5, 10)
        ],
        "Random Forest": [
            (
                f"n_estimators=250, max_depth={depth}, min_samples_leaf={leaf}",
                Pipeline(
                    [
                        (
                            "clf",
                            RandomForestClassifier(
                                n_estimators=250,
                                max_depth=depth,
                                min_samples_leaf=leaf,
                                random_state=RANDOM_SEED,
                            ),
                        )
                    ]
                ),
            )
            for depth in (8, 12, None)
            for leaf in (2, 5)
        ],
        "Gradient Boosting": [
            (
                f"n_estimators={n_est}, lr={lr}, max_depth={depth}",
                Pipeline(
                    [
                        (
                            "clf",
                            GradientBoostingClassifier(
                                n_estimators=n_est,
                                learning_rate=lr,
                                max_depth=depth,
                                random_state=RANDOM_SEED,
                            ),
                        )
                    ]
                ),
            )
            for n_est in (120, 200)
            for lr in (0.05, 0.1)
            for depth in (2, 3)
        ],
    }


def pick_sample_indices(df_test: pd.DataFrame) -> List[Any]:
    """Select 5 diverse test records covering key prioritization & fairness scenarios."""
    chosen: List[Any] = []

    criteria = [
        ("critical overdue", (df_test["days_until_deadline"] < 0) & (df_test["priority"] == "critical")),
        ("high dependency", (df_test["dependency_count"] >= 3) & (df_test["priority"].isin(["critical", "high"]))),
        ("overloaded employee", df_test["employee_current_load_pct"] >= OVERLOAD_THRESHOLD_PCT),
        ("medium near-term", df_test["priority"] == "medium"),
        ("low backlog", df_test["priority"] == "low"),
    ]

    for _, mask in criteria:
        matches = [idx for idx in df_test[mask].index.tolist() if idx not in chosen]
        if matches:
            chosen.append(matches[0])

    for idx in df_test.index.tolist():
        if len(chosen) >= 5:
            break
        if idx not in chosen:
            chosen.append(idx)

    return chosen[:5]


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found at {DATA_PATH}. Run generate_dataset.py first.")

    df = pd.read_csv(DATA_PATH)
    assert not any(col in FORBIDDEN_LEAKAGE_COLUMNS for col in FEATURE_COLUMNS), (
        "Target leakage detected in FEATURE_COLUMNS!"
    )
    assert set(df["data_source"].unique()) == {"SYNTHETIC_DATA"}, (
        "Dataset must remain explicitly labeled as SYNTHETIC_DATA"
    )

    X = df[FEATURE_COLUMNS].copy()
    y = df["priority"].copy()

    # Strict 70 / 15 / 15 stratified split
    X_train, X_temp, y_train, y_temp = train_test_split(
        X, y, test_size=0.30, stratify=y, random_state=RANDOM_SEED
    )
    X_val, X_test, y_val, y_test = train_test_split(
        X_temp, y_temp, test_size=0.50, stratify=y_temp, random_state=RANDOM_SEED
    )

    print("=== SPLIT & LEAKAGE AUDIT ===")
    print(f"Total rows: {len(df)} | Train: {len(X_train)} (70%) | Val: {len(X_val)} (15%) | Test: {len(X_test)} (15%)")
    print(f"Input features ({len(FEATURE_COLUMNS)}): {FEATURE_COLUMNS}")

    # Evaluate Rule-Based Baseline on Val and Test (no fitting required)
    baseline_val_preds, _, _ = predict_baseline(X_val)
    baseline_test_preds, _, baseline_test_details = predict_baseline(X_test)
    baseline_val_metrics = compute_metrics(y_val, baseline_val_preds)
    baseline_test_metrics = compute_metrics(y_test, baseline_test_preds)

    results_rows: List[Dict[str, Any]] = [
        {
            "model": "Rule-Based Baseline",
            "params": "0.35u + 0.25i + 0.20d + 0.10ce + 0.10cr",
            "val": baseline_val_metrics,
            "test": baseline_test_metrics,
        }
    ]

    best_models: Dict[str, Tuple[str, Pipeline, Dict[str, float]]] = {}
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", category=RuntimeWarning, module=r"sklearn\..*")
        for model_name, candidates in build_candidate_grids().items():
            best_choice: Tuple[str, Pipeline, Dict[str, float]] = None  # type: ignore[assignment]
            for param_desc, pipeline in candidates:
                pipeline.fit(X_train, y_train)
                val_preds = pipeline.predict(X_val).tolist()
                val_metrics = compute_metrics(y_val, val_preds)

                if best_choice is None:
                    best_choice = (param_desc, pipeline, val_metrics)
                else:
                    prev_m = best_choice[2]
                    if (val_metrics["macro_f1"], val_metrics["critical_recall"]) > (
                        prev_m["macro_f1"],
                        prev_m["critical_recall"],
                    ):
                        best_choice = (param_desc, pipeline, val_metrics)

            chosen_desc, chosen_pipe, chosen_val_metrics = best_choice
            test_preds = chosen_pipe.predict(X_test).tolist()
            test_metrics = compute_metrics(y_test, test_preds)

            best_models[model_name] = (chosen_desc, chosen_pipe, chosen_val_metrics)
            results_rows.append(
                {
                    "model": model_name,
                    "params": chosen_desc,
                    "val": chosen_val_metrics,
                    "test": test_metrics,
                }
            )

    # Select winning ML model strictly using Validation Macro F1 (Critical Recall tie-breaker)
    winning_ml_name = max(
        best_models.keys(),
        key=lambda name: (
            best_models[name][2]["macro_f1"],
            best_models[name][2]["critical_recall"],
        ),
    )
    winning_params, winning_pipeline, _ = best_models[winning_ml_name]

    print("\n=== MODEL COMPARISON (VALIDATION & HELD-OUT TEST) ===")
    header = (
        f"{'Model':<22} | {'Val F1':>6} {'Val CritR':>9} | "
        f"{'Test Prec':>9} {'Test Rec':>8} {'Test F1':>7} {'Test CritR':>10} {'Test Acc':>8}"
    )
    print(header)
    print("-" * len(header))
    for row in results_rows:
        v = row["val"]
        t = row["test"]
        print(
            f"{row['model']:<22} | {v['macro_f1']:>6.4f} {v['critical_recall']:>9.4f} | "
            f"{t['precision']:>9.4f} {t['recall']:>8.4f} {t['macro_f1']:>7.4f} "
            f"{t['critical_recall']:>10.4f} {t['accuracy']:>8.4f}"
        )

    print(f"\nSelected Winning Model (by Validation Macro F1): {winning_ml_name} ({winning_params})")

    # Held-out test confusion matrix for winning model
    winning_test_preds = winning_pipeline.predict(X_test).tolist()
    winning_test_probs = winning_pipeline.predict_proba(X_test)
    model_classes = list(winning_pipeline.classes_)
    cm = confusion_matrix(y_test, winning_test_preds, labels=CLASS_LABELS)

    print("\n=== WINNING MODEL HELD-OUT TEST CONFUSION MATRIX (rows=actual, cols=pred) ===")
    row_hdr = "Actual/Pred"
    print(f"{row_hdr:<12} " + " ".join(f"{lbl:>9}" for lbl in CLASS_LABELS))
    for i, actual_lbl in enumerate(CLASS_LABELS):
        row_str = " ".join(f"{int(cm[i, j]):>9}" for j in range(len(CLASS_LABELS)))
        print(f"{actual_lbl:<12} {row_str}")

    # Feature importance (intrinsic if available + permutation importance on test set)
    clf_step = winning_pipeline.named_steps["clf"]
    intrinsic_imp = getattr(clf_step, "feature_importances_", None)
    perm_result = permutation_importance(
        winning_pipeline,
        X_test,
        y_test,
        scoring="f1_macro",
        n_repeats=15,
        random_state=RANDOM_SEED,
    )

    feature_importance_records: List[Dict[str, Any]] = []
    for idx, feat in enumerate(FEATURE_COLUMNS):
        feature_importance_records.append(
            {
                "feature": feat,
                "permutation_importance_macro_f1": round(float(perm_result.importances_mean[idx]), 4),
                "permutation_std": round(float(perm_result.importances_std[idx]), 4),
                "model_native_importance": (
                    round(float(intrinsic_imp[idx]), 4) if intrinsic_imp is not None else None
                ),
            }
        )
    feature_importance_records.sort(
        key=lambda r: r["permutation_importance_macro_f1"], reverse=True
    )

    print("\n=== FEATURE IMPORTANCES (HELD-OUT TEST PERMUTATION + MODEL NATIVE) ===")
    for item in feature_importance_records:
        native_str = (
            f"{item['model_native_importance']:.4f}"
            if item["model_native_importance"] is not None
            else "N/A"
        )
        print(
            f"  {item['feature']:<28} perm_f1_drop={item['permutation_importance_macro_f1']:>7.4f} "
            f"(+/- {item['permutation_std']:.4f}) | native={native_str}"
        )

    # Fairness & Human Review Audit on Held-Out Test Set (counterfactual check)
    priority_rank = {"low": 0, "medium": 1, "high": 2, "critical": 3}
    overloaded_mask = X_test["employee_current_load_pct"] >= OVERLOAD_THRESHOLD_PCT
    ml_max_probs = winning_test_probs.max(axis=1)
    low_conf_mask = ml_max_probs < 0.55

    # Counterfactual: if overloaded tasks had normal 60% load, does ML assign lower priority when overloaded?
    X_test_normal_load = X_test.copy()
    X_test_normal_load.loc[overloaded_mask, "employee_current_load_pct"] = 60.0
    normal_load_preds = winning_pipeline.predict(X_test_normal_load).tolist()

    overloaded_downgraded_counterfactual = 0
    for idx_pos, is_overloaded in enumerate(overloaded_mask):
        if is_overloaded and (
            priority_rank[winning_test_preds[idx_pos]] < priority_rank[normal_load_preds[idx_pos]]
        ):
            overloaded_downgraded_counterfactual += 1

    # Counterfactual: if past on-time rate drops to 0.55 vs 0.95, count any negative priority shifts
    X_low_ontime = X_test.copy()
    X_low_ontime["employee_past_ontime_rate"] = 0.55
    X_high_ontime = X_test.copy()
    X_high_ontime["employee_past_ontime_rate"] = 0.95
    low_ontime_preds = winning_pipeline.predict(X_low_ontime).tolist()
    high_ontime_preds = winning_pipeline.predict(X_high_ontime).tolist()
    ontime_downgraded_count = sum(
        1 for lo, hi in zip(low_ontime_preds, high_ontime_preds) if priority_rank[lo] < priority_rank[hi]
    )

    human_review_count = int(np.sum(overloaded_mask | low_conf_mask))
    print("\n=== FAIRNESS & HUMAN-REVIEW AUDIT (TEST SET n=300) ===")
    print(f"  Overloaded tasks (load >= {OVERLOAD_THRESHOLD_PCT:.0f}%): {int(overloaded_mask.sum())}")
    print(f"  Overloaded tasks downgraded vs 60% load counterfactual: {overloaded_downgraded_counterfactual}")
    print(f"  Tasks downgraded when past_ontime_rate 0.55 vs 0.95: {ontime_downgraded_count}")
    print(f"  Low-confidence predictions (max prob < 0.55): {int(low_conf_mask.sum())}")
    print(f"  Total test tasks flagged for Human Manager Review: {human_review_count}")

    # 5 Side-by-Side Sample Predictions from Held-Out Test Set
    sample_indices = pick_sample_indices(df.loc[X_test.index])
    sample_predictions: List[Dict[str, Any]] = []

    print("\n=== 5 HELD-OUT TEST SAMPLE PREDICTIONS (RULE BASELINE VS WINNING ML MODEL) ===")
    for row_idx in sample_indices:
        test_pos = list(X_test.index).index(row_idx)
        row_data = df.loc[row_idx]
        base_info = baseline_test_details[test_pos]
        probs_row = winning_test_probs[test_pos]
        ml_pred = winning_test_preds[test_pos]
        ml_conf = round(float(probs_row[model_classes.index(ml_pred)]), 4)
        needs_review = bool(base_info["workload_risk_alert"] or ml_conf < 0.55)

        sample_record = {
            "task_id": row_data["task_id"],
            "features": {col: float(row_data[col]) if col in ("estimated_hours", "employee_current_load_pct", "employee_past_ontime_rate") else int(row_data[col]) for col in FEATURE_COLUMNS},
            "ground_truth_priority": row_data["priority"],
            "rule_baseline_priority": base_info["priority"],
            "rule_baseline_score": base_info["score"],
            "ml_model_priority": ml_pred,
            "ml_confidence": ml_conf,
            "workload_risk_alert": base_info["workload_risk_alert"],
            "needs_human_review": needs_review,
        }
        sample_predictions.append(sample_record)

        print(
            f"  {row_data['task_id']} | deadline={int(row_data['days_until_deadline']):>3}d, "
            f"impact={int(row_data['business_impact'])}, deps={int(row_data['dependency_count'])}, "
            f"comp={int(row_data['complexity'])}, hrs={float(row_data['estimated_hours']):>4.1f}, "
            f"load={float(row_data['employee_current_load_pct']):>5.1f}%, "
            f"ontime={float(row_data['employee_past_ontime_rate']):.2f}\n"
            f"    Truth={row_data['priority']:<8} | Baseline={base_info['priority']:<8} "
            f"(score={base_info['score']:.3f}) | ML={ml_pred:<8} (conf={ml_conf:.3f}) | "
            f"WorkloadAlert={base_info['workload_risk_alert']} | HumanReview={needs_review}"
        )

    # Export artifacts
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "pipeline": winning_pipeline,
            "model_name": winning_ml_name,
            "model_version": "1.0.0-synthetic",
            "feature_columns": FEATURE_COLUMNS,
            "class_labels": model_classes,
            "data_type": "synthetic",
        },
        MODEL_ARTIFACT_PATH,
    )

    metadata_payload = {
        "model_version": "1.0.0-synthetic",
        "selected_model": winning_ml_name,
        "selected_hyperparameters": winning_params,
        "data_type": "synthetic",
        "data_source_label": "SYNTHETIC_DATA",
        "random_seed": RANDOM_SEED,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "split_sizes": {
            "total": len(df),
            "train": len(X_train),
            "validation": len(X_val),
            "test": len(X_test),
        },
        "feature_list": FEATURE_COLUMNS,
        "class_labels": CLASS_LABELS,
        "class_distribution_total": {
            lbl: int((y == lbl).sum()) for lbl in CLASS_LABELS
        },
        "model_comparison": results_rows,
        "winning_test_confusion_matrix": {
            "labels": CLASS_LABELS,
            "matrix": cm.tolist(),
        },
        "feature_importances": feature_importance_records,
        "fairness_and_human_review_audit": {
            "overload_threshold_pct": OVERLOAD_THRESHOLD_PCT,
            "test_overloaded_count": int(overloaded_mask.sum()),
            "overloaded_downgraded_counterfactual": overloaded_downgraded_counterfactual,
            "ontime_rate_downgraded_counterfactual": ontime_downgraded_count,
            "low_confidence_count": int(low_conf_mask.sum()),
            "human_review_flagged_count": human_review_count,
        },
        "sample_test_predictions": sample_predictions,
    }

    with open(METADATA_ARTIFACT_PATH, "w", encoding="utf-8") as fh:
        json.dump(metadata_payload, fh, indent=2)

    print(f"\nExported model artifact -> {MODEL_ARTIFACT_PATH}")
    print(f"Exported metadata JSON  -> {METADATA_ARTIFACT_PATH}")


if __name__ == "__main__":
    main()
