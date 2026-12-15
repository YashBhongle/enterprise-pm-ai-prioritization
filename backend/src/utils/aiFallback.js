/**
 * Deterministic Weighted Rule-Based Fallback (Stage 5 / Session 10).
 * Mirrors ai-service/app/baseline_rules.py when the Python AI service is unreachable or times out.
 */

const THRESHOLDS = {
  critical: 0.68,
  high: 0.5,
  medium: 0.33,
};

const WEIGHTS = {
  urgency: 0.35,
  business_impact: 0.25,
  dependencies: 0.2,
  complexity_effort: 0.1,
  capacity_risk_flag: 0.1,
};

const OVERLOAD_THRESHOLD_PCT = 85.0;

export const FALLBACK_DISCLAIMER =
  "Generated using deterministic rule-based fallback (AI service unavailable); for managerial decision support only";

function clip01(value) {
  return Math.max(0, Math.min(1, Number(value)));
}

export function computeRuleFallback(features) {
  const days = Number(features.days_until_deadline);
  const impact = Number(features.business_impact);
  const deps = Number(features.dependency_count);
  const complexity = Number(features.complexity);
  const hours = Number(features.estimated_hours);
  const loadPct = Number(features.employee_current_load_pct);

  const urgency = clip01((30 - days) / 35);
  const normImpact = clip01((impact - 1) / 4);
  const normDeps = clip01(deps / 5);
  const normComplexity = clip01((complexity - 1) / 4);
  const normEffort = clip01((hours - 1) / 39);
  const complexityEffort = 0.5 * normComplexity + 0.5 * normEffort;
  const capacityRisk = clip01((loadPct - 60) / 60);

  const rawScore =
    WEIGHTS.urgency * urgency +
    WEIGHTS.business_impact * normImpact +
    WEIGHTS.dependencies * normDeps +
    WEIGHTS.complexity_effort * complexityEffort +
    WEIGHTS.capacity_risk_flag * capacityRisk;

  const score = Number(rawScore.toFixed(4));

  let priority = "low";
  if (score >= THRESHOLDS.critical) {
    priority = "critical";
  } else if (score >= THRESHOLDS.high) {
    priority = "high";
  } else if (score >= THRESHOLDS.medium) {
    priority = "medium";
  }

  const candidates = [];
  if (days < 0) {
    candidates.push([
      WEIGHTS.urgency * urgency + 0.05,
      `Task is ${Math.abs(days)} day(s) overdue (high deadline urgency)`,
    ]);
  } else if (days <= 3) {
    candidates.push([
      WEIGHTS.urgency * urgency + 0.05,
      `Deadline is imminent (${days} day(s) remaining)`,
    ]);
  } else if (days <= 10) {
    candidates.push([
      WEIGHTS.urgency * urgency + 0.05,
      `Upcoming deadline in ${days} days`,
    ]);
  } else {
    candidates.push([
      WEIGHTS.urgency * urgency + 0.05,
      `Extended deadline window (${days} days remaining)`,
    ]);
  }

  candidates.push([
    WEIGHTS.business_impact * normImpact + 0.04,
    impact >= 4
      ? `High business impact rating (${impact}/5)`
      : impact === 3
        ? `Moderate business impact rating (${impact}/5)`
        : `Lower business impact rating (${impact}/5)`,
  ]);

  candidates.push([
    WEIGHTS.dependencies * normDeps + 0.02,
    deps >= 3
      ? `High dependency chain (${deps} prerequisite tasks linked)`
      : deps > 0
        ? `Linked to ${deps} prerequisite task(s)`
        : "No prerequisite task dependencies (0 linked)",
  ]);

  candidates.push([
    WEIGHTS.complexity_effort * complexityEffort,
    complexity >= 4 || hours >= 20
      ? `Substantial scope (complexity ${complexity}/5, ${hours.toFixed(1)}h estimated)`
      : `Manageable effort (complexity ${complexity}/5, ${hours.toFixed(1)}h estimated)`,
  ]);

  const overloadActive = loadPct >= OVERLOAD_THRESHOLD_PCT;
  if (overloadActive) {
    candidates.push([
      WEIGHTS.capacity_risk_flag * capacityRisk + 0.15,
      `Assignee workload is ${loadPct.toFixed(1)}% (>= 85% threshold; capacity risk flagged without deprioritizing)`,
    ]);
  }

  candidates.sort((a, b) => b[0] - a[0]);
  const topContributingFactors = candidates.slice(0, 4).map((item) => item[1]);

  const nearestCutoff = Math.min(
    Math.abs(score - THRESHOLDS.critical),
    Math.abs(score - THRESHOLDS.high),
    Math.abs(score - THRESHOLDS.medium)
  );

  return {
    priority,
    score,
    model_version: "rule-fallback-v1.0",
    top_contributing_factors: topContributingFactors,
    workload_warning: {
      active: overloadActive,
      employee_current_load_pct: Number(loadPct.toFixed(1)),
      message: overloadActive
        ? `Assignee current workload is ${loadPct.toFixed(1)}% (>= 85%). Review capacity or rebalance rather than lowering task priority.`
        : null,
    },
    human_review_recommended: overloadActive || nearestCutoff < 0.03,
    data_disclaimer: FALLBACK_DISCLAIMER,
    fallback_used: true,
  };
}
