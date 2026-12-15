"""Synthetic Enterprise Task Dataset Generator (Stage 4 / Session 8).

Generates 2,000 clearly labeled SYNTHETIC_DATA records with zero target leakage
and controlled policy noise for task prioritization benchmarking.
"""

from pathlib import Path
import numpy as np
import pandas as pd

RANDOM_SEED = 42
N_SAMPLES = 2000

OUTPUT_PATH = Path(__file__).resolve().parent.parent / "data" / "synthetic_tasks.csv"

FEATURE_COLUMNS = [
    "days_until_deadline",
    "business_impact",
    "dependency_count",
    "complexity",
    "estimated_hours",
    "employee_current_load_pct",
    "employee_past_ontime_rate",
]


def _assign_priority_labels(df: pd.DataFrame, rng: np.random.Generator) -> list[str]:
    """Derive priority tiers from a realistic non-linear business policy + controlled noise.

    Fairness constraint:
    - employee_past_ontime_rate never lowers task priority.
    - High employee_current_load_pct adds a small capacity-risk alert signal rather than
      deprioritizing or punishing the assignee.
    """
    urgency = np.clip((30.0 - df["days_until_deadline"]) / 35.0, 0.0, 1.0)
    # Non-linear urgency escalation for overdue or imminent (<= 2 days) deadlines
    imminent_boost = np.where(
        df["days_until_deadline"] <= 0,
        0.14,
        np.where(df["days_until_deadline"] <= 3, 0.07, 0.0),
    )

    impact = (df["business_impact"] - 1.0) / 4.0
    deps = np.clip(df["dependency_count"] / 5.0, 0.0, 1.0)
    # Non-linear bottleneck amplification when a task blocks >= 3 downstream items
    bottleneck_boost = np.where(df["dependency_count"] >= 3, 0.07, 0.0)

    complexity_norm = (df["complexity"] - 1.0) / 4.0
    effort_norm = np.clip((df["estimated_hours"] - 1.0) / 39.0, 0.0, 1.0)
    complexity_effort = 0.5 * complexity_norm + 0.5 * effort_norm

    # Non-negative capacity risk bump for overloaded assignees (>= 85% load)
    capacity_risk = np.clip((df["employee_current_load_pct"] - 60.0) / 60.0, 0.0, 1.0)

    # Critical interaction: high business impact (>= 4) paired with tight deadline (<= 5 days)
    strategic_interaction = np.where(
        (df["business_impact"] >= 4) & (df["days_until_deadline"] <= 5),
        0.10,
        0.0,
    )

    policy_score = (
        0.33 * urgency
        + 0.25 * impact
        + 0.19 * deps
        + 0.09 * complexity_effort
        + 0.07 * capacity_risk
        + imminent_boost
        + bottleneck_boost
        + strategic_interaction
    )

    # Controlled Gaussian policy noise (simulates real-world manager judgment variance)
    noisy_score = np.clip(policy_score + rng.normal(0.0, 0.042, size=len(df)), 0.0, 1.25)

    # Calibrated policy cutoffs yielding realistic multi-class distribution
    labels: list[str] = []
    for score in noisy_score:
        if score >= 0.72:
            labels.append("critical")
        elif score >= 0.54:
            labels.append("high")
        elif score >= 0.37:
            labels.append("medium")
        else:
            labels.append("low")
    return labels


def generate_synthetic_dataset(n_samples: int = N_SAMPLES, seed: int = RANDOM_SEED) -> pd.DataFrame:
    """Create a reproducible synthetic enterprise task dataset with zero target leakage."""
    rng = np.random.default_rng(seed)

    # Mix deadline regimes realistically (overdue, imminent, near-term, backlog)
    regime_choices = rng.choice(
        ["overdue", "imminent", "near_term", "backlog"],
        size=n_samples,
        p=[0.14, 0.22, 0.34, 0.30],
    )
    days_until_deadline = np.empty(n_samples, dtype=int)
    for idx, regime in enumerate(regime_choices):
        if regime == "overdue":
            days_until_deadline[idx] = int(rng.integers(-7, 0))
        elif regime == "imminent":
            days_until_deadline[idx] = int(rng.integers(0, 6))
        elif regime == "near_term":
            days_until_deadline[idx] = int(rng.integers(6, 19))
        else:
            days_until_deadline[idx] = int(rng.integers(19, 46))

    business_impact = rng.choice([1, 2, 3, 4, 5], size=n_samples, p=[0.12, 0.20, 0.28, 0.24, 0.16])
    dependency_count = rng.choice([0, 1, 2, 3, 4, 5], size=n_samples, p=[0.30, 0.26, 0.20, 0.13, 0.07, 0.04])
    complexity = rng.choice([1, 2, 3, 4, 5], size=n_samples, p=[0.14, 0.22, 0.28, 0.22, 0.14])

    # Estimated hours correlate sensibly with complexity plus realistic task variance
    base_hours = complexity * 6.2 + rng.normal(0.0, 4.5, size=n_samples)
    estimated_hours = np.round(np.clip(base_hours, 1.0, 40.0), 1)

    # Employee load covers under-utilized to overloaded (>100%)
    employee_current_load_pct = np.round(
        np.clip(rng.normal(72.0, 22.0, size=n_samples), 5.0, 120.0),
        1,
    )
    employee_past_ontime_rate = np.round(
        np.clip(rng.normal(0.84, 0.10, size=n_samples), 0.50, 1.00),
        2,
    )

    df = pd.DataFrame(
        {
            "task_id": [f"SYNTH-{i:04d}" for i in range(1, n_samples + 1)],
            "data_source": ["SYNTHETIC_DATA"] * n_samples,
            "days_until_deadline": days_until_deadline,
            "business_impact": business_impact,
            "dependency_count": dependency_count,
            "complexity": complexity,
            "estimated_hours": estimated_hours,
            "employee_current_load_pct": employee_current_load_pct,
            "employee_past_ontime_rate": employee_past_ontime_rate,
        }
    )

    df["priority"] = _assign_priority_labels(df, rng)
    return df


def main() -> None:
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    df = generate_synthetic_dataset()
    df.to_csv(OUTPUT_PATH, index=False)

    print(f"Generated {len(df)} synthetic records -> {OUTPUT_PATH}")
    print("Data source tag:", df["data_source"].unique().tolist())
    print("\nPriority Class Distribution:")
    counts = df["priority"].value_counts().reindex(["critical", "high", "medium", "low"])
    for label, count in counts.items():
        pct = (count / len(df)) * 100.0
        print(f"  {label:<10} {count:>4} ({pct:5.1f}%)")


if __name__ == "__main__":
    main()
