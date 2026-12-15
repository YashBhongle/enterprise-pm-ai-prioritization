import { useEffect, useState } from "react";
import { ErrorBanner, LoadingState } from "./StatusFeedback";
import type { AiRecommendation, Task, TaskPriority } from "../types/pm";

interface AiPriorityPanelProps {
  task: Task;
  recommendation: AiRecommendation | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRetry: () => void;
  onFeedback: (
    recommendationId: number,
    action: "accept" | "reject" | "override",
    finalPriority?: TaskPriority,
    reason?: string
  ) => Promise<void>;
}

const PRIORITY_OPTIONS: TaskPriority[] = ["critical", "high", "medium", "low"];

export function AiPriorityPanel({
  task,
  recommendation,
  loading,
  error,
  onClose,
  onRetry,
  onFeedback,
}: AiPriorityPanelProps) {
  const [overridePriority, setOverridePriority] = useState<TaskPriority>(
    recommendation?.priority ?? task.priority
  );
  const [reason, setReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    if (recommendation) {
      setOverridePriority(recommendation.final_priority ?? recommendation.priority);
      setReason(recommendation.feedback_reason ?? "");
    }
    setFeedbackError(null);
  }, [recommendation]);

  const handleAction = async (action: "accept" | "reject" | "override") => {
    if (!recommendation) return;
    setFeedbackError(null);
    setSubmittingAction(action);
    try {
      await onFeedback(
        recommendation.id,
        action,
        action === "override" ? overridePriority : undefined,
        reason.trim() || undefined
      );
    } catch (err) {
      setFeedbackError(
        err instanceof Error ? err.message : "Failed to save manager decision"
      );
    } finally {
      setSubmittingAction(null);
    }
  };

  const factors = Array.isArray(recommendation?.top_contributing_factors)
    ? recommendation.top_contributing_factors
    : [];

  return (
    <section
      className="panel ai-panel"
      aria-labelledby="ai-panel-heading"
    >
      <div className="section-head">
        <div>
          <p className="eyebrow">AI Decision Support</p>
          <h2 id="ai-panel-heading">
            AI Prioritization Panel — #{task.id} {task.title}
          </h2>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onClose}
        >
          Close Panel
        </button>
      </div>

      {error ? <ErrorBanner message={error} onRetry={onRetry} /> : null}
      {feedbackError ? (
        <ErrorBanner
          message={feedbackError}
          onDismiss={() => setFeedbackError(null)}
        />
      ) : null}

      {loading ? (
        <LoadingState label="Scoring task priority with AI service..." />
      ) : recommendation ? (
        <div className="ai-panel-body">
          <div className="ai-disclaimer" role="note">
            <span className="pill pill-in_review">Synthetic Prototype</span>
            <span>{recommendation.data_disclaimer}</span>
          </div>

          <div className="ai-metrics-row">
            <div className="ai-stat">
              <span className="kpi-label">Recommended Priority</span>
              <span className={`pill pill-priority-${recommendation.priority}`}>
                {recommendation.priority}
              </span>
            </div>
            <div className="ai-stat">
              <span className="kpi-label">Confidence / Score</span>
              <strong>
                {recommendation.score.toFixed(4)} ({(recommendation.score * 100).toFixed(1)}%)
              </strong>
            </div>
            <div className="ai-stat">
              <span className="kpi-label">Model / Rule Version</span>
              <span
                className={`pill ${
                  recommendation.fallback_used ? "pill-in_review" : "pill-active"
                }`}
              >
                {recommendation.model_version}
              </span>
            </div>
            <div className="ai-stat">
              <span className="kpi-label">Current Task Priority</span>
              <span className={`pill pill-priority-${task.priority}`}>
                {task.priority}
              </span>
            </div>
          </div>

          {recommendation.workload_warning?.active ||
          recommendation.human_review_recommended ? (
            <div className="ai-alerts-row">
              {recommendation.human_review_recommended ? (
                <div className="ai-alert-chip is-review" role="status">
                  <strong>Human Review Recommended</strong>
                  <span>
                    Low confidence or high assignee utilization requires manager sign-off.
                  </span>
                </div>
              ) : null}
              {recommendation.workload_warning?.active ? (
                <div className="ai-alert-chip is-workload" role="status">
                  <strong>Workload Warning ({recommendation.workload_warning.employee_current_load_pct}%)</strong>
                  <span>{recommendation.workload_warning.message}</span>
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="ai-factors-box">
            <h3>Top Contributing Factors</h3>
            {factors.length === 0 ? (
              <p className="muted small-text">No factor breakdown recorded.</p>
            ) : (
              <ul className="ai-factors-list">
                {factors.map((factor, idx) => (
                  <li key={`${idx}-${factor}`}>{factor}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="ai-feedback-box">
            <div className="field">
              <label htmlFor="ai-feedback-reason">
                Manager Decision Note (Optional)
              </label>
              <input
                id="ai-feedback-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Escalated due to upcoming client milestone..."
              />
            </div>

            <div className="ai-actions-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={submittingAction !== null}
                onClick={() => void handleAction("accept")}
              >
                {submittingAction === "accept"
                  ? "Accepting..."
                  : `Accept (${recommendation.priority})`}
              </button>

              <div className="ai-override-group">
                <label htmlFor="ai-override-select" className="visually-hidden">
                  Override priority
                </label>
                <select
                  id="ai-override-select"
                  className="inline-select"
                  value={overridePriority}
                  onChange={(e) =>
                    setOverridePriority(e.target.value as TaskPriority)
                  }
                >
                  {PRIORITY_OPTIONS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={submittingAction !== null}
                  onClick={() => void handleAction("override")}
                >
                  {submittingAction === "override" ? "Saving..." : "Override"}
                </button>
              </div>

              <button
                type="button"
                className="btn btn-ghost"
                disabled={submittingAction !== null}
                onClick={() => void handleAction("reject")}
              >
                {submittingAction === "reject" ? "Rejecting..." : "Reject"}
              </button>
            </div>

            {recommendation.manager_action ? (
              <p className="ai-decision-status" role="status">
                Saved decision: <strong>{recommendation.manager_action}</strong>
                {recommendation.final_priority
                  ? ` → final priority: ${recommendation.final_priority}`
                  : " (task priority unchanged)"}
                {recommendation.feedback_reason
                  ? ` · Reason: "${recommendation.feedback_reason}"`
                  : ""}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
