"""Transparent Rule-Based Priority Baseline (Stage 4 / Session 9).

Formula:
    Priority Score =
        0.35 * urgency
      + 0.25 * business_impact
      + 0.20 * dependencies
      + 0.10 * complexity_effort
      + 0.10 * capacity_risk_flag

Fairness rule:
    High employee workload flags workload risk (`workload_risk_alert = True`) for
    manager capacity rebalancing rather than punishing or deprioritizing the task.
    Past on-time rate never subtracts from a task's priority score.
"""

from typing import Any, Dict, List, Mapping, Tuple
import pandas as pd

PRIORITY_THRESHOLDS = {
    "critical": 0.68,
    "high": 0.50,
    "medium": 0.33,
}

WEIGHTS = {
    "urgency": 0.35,
    "business_impact": 0.25,
    "dependencies": 0.20,
    "complexity_effort": 0.10,
    "capacity_risk_flag": 0.10,
}

OVERLOAD_THRESHOLD_PCT = 85.0


def _clip01(value: float) -> float:
    return max(0.0, min(1.0, float(value)))


def normalize_features(features: Mapping[str, Any]) -> Dict[str, float]:
    """Normalize raw task attributes onto [0, 1] without any target leakage."""
    days_until_deadline = float(features["days_until_deadline"])
    business_impact = float(features["business_impact"])
    dependency_count = float(features["dependency_count"])
    complexity = float(features["complexity"])
    estimated_hours = float(features["estimated_hours"])
    employee_load_pct = float(features["employee_current_load_pct"])

    urgency = _clip01((30.0 - days_until_deadline) / 35.0)
    norm_impact = _clip01((business_impact - 1.0) / 4.0)
    norm_dependencies = _clip01(dependency_count / 5.0)

    norm_complexity = _clip01((complexity - 1.0) / 4.0)
    norm_effort = _clip01((estimated_hours - 1.0) / 39.0)
    complexity_effort = 0.5 * norm_complexity + 0.5 * norm_effort

    # Non-negative workload risk signal: never penalizes or lowers priority
    capacity_risk_flag = _clip01((employee_load_pct - 60.0) / 60.0)

    return {
        "urgency": round(urgency, 4),
        "business_impact": round(norm_impact, 4),
        "dependencies": round(norm_dependencies, 4),
        "complexity_effort": round(complexity_effort, 4),
        "capacity_risk_flag": round(capacity_risk_flag, 4),
    }


def score_task(features: Mapping[str, Any]) -> Dict[str, Any]:
    """Score a single task using the weighted baseline policy and fairness rules."""
    normalized = normalize_features(features)
    contributions = {
        key: round(WEIGHTS[key] * normalized[key], 4)
        for key in WEIGHTS
    }
    score = round(sum(contributions.values()), 4)

    if score >= PRIORITY_THRESHOLDS["critical"]:
        priority = "critical"
    elif score >= PRIORITY_THRESHOLDS["high"]:
        priority = "high"
    elif score >= PRIORITY_THRESHOLDS["medium"]:
        priority = "medium"
    else:
        priority = "low"

    employee_load_pct = float(features["employee_current_load_pct"])
    workload_risk_alert = employee_load_pct >= OVERLOAD_THRESHOLD_PCT

    human_review_reasons: List[str] = []
    if workload_risk_alert:
        human_review_reasons.append(
            f"Assignee load is {employee_load_pct:.1f}% (>= {OVERLOAD_THRESHOLD_PCT:.0f}%): "
            "flagging capacity risk without deprioritizing task"
        )
    nearest_cutoff = min(abs(score - cutoff) for cutoff in PRIORITY_THRESHOLDS.values())
    if nearest_cutoff < 0.03:
        human_review_reasons.append(
            f"Borderline priority score ({score:.3f} within 0.03 of tier cutoff)"
        )

    return {
        "priority": priority,
        "score": score,
        "normalized_factors": normalized,
        "weighted_contributions": contributions,
        "workload_risk_alert": workload_risk_alert,
        "needs_human_review": len(human_review_reasons) > 0,
        "human_review_reasons": human_review_reasons,
    }


def predict_dataframe(
    df: pd.DataFrame,
) -> Tuple[List[str], List[float], List[Dict[str, Any]]]:
    """Run baseline scoring over a feature DataFrame."""
    predictions: List[str] = []
    scores: List[float] = []
    details: List[Dict[str, Any]] = []

    for row in df.to_dict(orient="records"):
        result = score_task(row)
        predictions.append(result["priority"])
        scores.append(result["score"])
        details.append(result)

    return predictions, scores, details
