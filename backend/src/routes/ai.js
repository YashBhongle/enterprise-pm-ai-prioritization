import express from "express";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, badRequest, notFound } from "../middleware/errorHandler.js";
import { assertProjectAccess, parsePositiveInt, requireRole } from "../middleware/rbac.js";
import { computeRuleFallback } from "../utils/aiFallback.js";
import { logWarn } from "../utils/logger.js";
import {
  TASK_PRIORITIES,
  optionalString,
  recordAuditLog,
  validateEnum,
} from "../utils/validation.js";

const router = express.Router();

const AI_SERVICE_URL = (
  process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const AI_TIMEOUT_MS = 3000;

const ACTION_TO_DB_MAP = {
  accept: { dbAction: "accepted", auditAction: "AI_RECOMMENDATION_ACCEPTED" },
  override: { dbAction: "overridden", auditAction: "AI_RECOMMENDATION_OVERRIDDEN" },
  reject: { dbAction: "dismissed", auditAction: "AI_RECOMMENDATION_REJECTED" },
};

function parseStructuredExplanation(raw) {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && Array.isArray(parsed.top_contributing_factors)) {
      return parsed;
    }
  } catch {
    // Plain-text explanation fallback
  }
  return {
    top_contributing_factors: raw ? [String(raw)] : [],
    workload_warning: { active: false, employee_current_load_pct: 0, message: null },
    human_review_recommended: false,
    data_disclaimer:
      "Generated using a synthetic-data prototype model; for managerial decision support only",
    fallback_used: false,
    feedback_reason: null,
  };
}

function serializeRecommendationRow(row) {
  const details = parseStructuredExplanation(row.explanation);
  return {
    id: row.id,
    task_id: row.task_id,
    model_version: row.model_version,
    priority: row.priority,
    score: Number(row.score),
    top_contributing_factors: details.top_contributing_factors || [],
    workload_warning: details.workload_warning || {
      active: false,
      employee_current_load_pct: 0,
      message: null,
    },
    human_review_recommended: Boolean(details.human_review_recommended),
    data_disclaimer: details.data_disclaimer,
    fallback_used: Boolean(details.fallback_used),
    manager_action: row.manager_action,
    final_priority: row.final_priority,
    feedback_reason: details.feedback_reason || null,
    created_at: row.created_at,
  };
}

/**
 * Derive task prioritization features from PostgreSQL without target leakage.
 */
async function buildTaskFeatures(task) {
  const { rows: depRows } = await query(
    "SELECT COUNT(*)::int AS dep_count FROM task_dependencies WHERE task_id = $1",
    [task.id]
  );
  const dependencyCount = depRows[0]?.dep_count ?? 0;

  let employeeCurrentLoadPct = 50.0;
  if (task.assignee_id) {
    const { rows: loadRows } = await query(
      `SELECT COALESCE(SUM(estimated_hours), 0)::float8 AS active_hours
       FROM tasks
       WHERE assignee_id = $1 AND status <> 'done'`,
      [task.assignee_id]
    );
    const activeHours = loadRows[0]?.active_hours ?? 0;
    employeeCurrentLoadPct = Math.min(
      120.0,
      Number(((activeHours / 40.0) * 100.0).toFixed(1))
    );
  }

  return {
    days_until_deadline:
      task.days_until_deadline !== null && task.days_until_deadline !== undefined
        ? Number(task.days_until_deadline)
        : 14,
    business_impact: Number(task.business_impact),
    dependency_count: Number(dependencyCount),
    complexity: Number(task.complexity),
    estimated_hours: Number(task.estimated_hours),
    employee_current_load_pct: employeeCurrentLoadPct,
    employee_past_ontime_rate: 0.85,
  };
}

/**
 * Call Python AI Service /predict with strict 3-second timeout, falling back cleanly.
 */
async function requestPredictionWithFallback(features, requestId = null) {
  try {
    const response = await fetch(`${AI_SERVICE_URL}/predict`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(requestId ? { "x-request-id": requestId } : {}),
      },
      body: JSON.stringify(features),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });

    if (!response.ok) {
      logWarn("ai_service_http_error", {
        request_id: requestId,
        ai_status: response.status,
        fallback_model: "rule-fallback-v1.0",
      });
      return computeRuleFallback(features);
    }

    const data = await response.json();
    return {
      priority: data.priority,
      score: Number(data.score),
      model_version: data.model_version,
      top_contributing_factors: data.top_contributing_factors,
      workload_warning: data.workload_warning,
      human_review_recommended: Boolean(data.human_review_recommended),
      data_disclaimer: data.data_disclaimer,
      fallback_used: false,
    };
  } catch (err) {
    logWarn("ai_service_fallback", {
      request_id: requestId,
      timeout_ms: AI_TIMEOUT_MS,
      error_name: err?.name || "Error",
      error_message: err?.message || "Unreachable",
      fallback_model: "rule-fallback-v1.0",
    });
    return computeRuleFallback(features);
  }
}

/**
 * POST /api/ai/prioritize
 * Run AI task prioritization for an authorized task (Admin/Manager only).
 */
router.post(
  "/prioritize",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const taskId = parsePositiveInt(req.body?.task_id, "task_id");

    const { rows: taskRows } = await query(
      `SELECT
          id,
          project_id,
          title,
          assignee_id,
          complexity,
          estimated_hours::float8 AS estimated_hours,
          business_impact,
          priority,
          CASE
            WHEN due_date IS NOT NULL THEN (due_date - CURRENT_DATE)::int
            ELSE NULL
          END AS days_until_deadline
       FROM tasks
       WHERE id = $1`,
      [taskId]
    );

    const task = taskRows[0];
    if (!task) {
      throw notFound(`Task ${taskId} not found`);
    }

    await assertProjectAccess(req.user, task.project_id);

    const features = await buildTaskFeatures(task);
    const prediction = await requestPredictionWithFallback(features, req.requestId);

    const explanationPayload = JSON.stringify({
      top_contributing_factors: prediction.top_contributing_factors,
      workload_warning: prediction.workload_warning,
      human_review_recommended: prediction.human_review_recommended,
      data_disclaimer: prediction.data_disclaimer,
      fallback_used: prediction.fallback_used,
      feedback_reason: null,
    });

    const savedRow = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO ai_recommendations (
            task_id, model_version, priority, score, explanation
         )
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [
          task.id,
          prediction.model_version,
          prediction.priority,
          prediction.score,
          explanationPayload,
        ]
      );
      await recordAuditLog(
        client,
        req.user.id,
        "AI_PRIORITIZE_REQUESTED",
        "ai_recommendation",
        rows[0].id
      );
      return rows[0];
    });

    res.status(200).json({
      recommendation: {
        ...serializeRecommendationRow(savedRow),
        input_features: features,
      },
    });
  })
);

/**
 * POST /api/ai/recommendations/:id/feedback
 * Record manager accept/reject/override decision and sync tasks.priority + audit_logs.
 */
router.post(
  "/recommendations/:id/feedback",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const recId = parsePositiveInt(req.params.id, "id");
    const action = validateEnum(
      req.body?.action,
      ["accept", "reject", "override"],
      "action"
    );
    const reason = optionalString(req.body?.reason, "reason", 500) ?? null;

    let overridePriority = null;
    if (action === "override") {
      overridePriority = validateEnum(
        req.body?.final_priority,
        TASK_PRIORITIES,
        "final_priority"
      );
    } else if (req.body?.final_priority !== undefined && req.body?.final_priority !== null) {
      throw badRequest("final_priority is only allowed when action is 'override'");
    }

    const { rows: recRows } = await query(
      `SELECT
          ar.*,
          t.project_id,
          t.priority AS current_task_priority
       FROM ai_recommendations ar
       JOIN tasks t ON t.id = ar.task_id
       WHERE ar.id = $1`,
      [recId]
    );
    const existing = recRows[0];
    if (!existing) {
      throw notFound(`AI recommendation ${recId} not found`);
    }

    await assertProjectAccess(req.user, existing.project_id);

    const { dbAction, auditAction } = ACTION_TO_DB_MAP[action];
    const resolvedFinalPriority =
      action === "accept"
        ? existing.priority
        : action === "override"
          ? overridePriority
          : null;

    const existingDetails = parseStructuredExplanation(existing.explanation);
    const updatedExplanation = JSON.stringify({
      ...existingDetails,
      feedback_reason: reason,
    });

    const result = await withTransaction(async (client) => {
      const { rows: updatedRecRows } = await client.query(
        `UPDATE ai_recommendations
         SET manager_action = $1,
             final_priority = $2,
             explanation = $3
         WHERE id = $4
         RETURNING *`,
        [dbAction, resolvedFinalPriority, updatedExplanation, recId]
      );

      let taskPriority = existing.current_task_priority;
      if (resolvedFinalPriority !== null) {
        const { rows: taskUpdateRows } = await client.query(
          `UPDATE tasks SET priority = $1 WHERE id = $2 RETURNING priority`,
          [resolvedFinalPriority, existing.task_id]
        );
        taskPriority = taskUpdateRows[0].priority;
      }

      await recordAuditLog(
        client,
        req.user.id,
        auditAction,
        "ai_recommendation",
        recId
      );

      return {
        recommendation: serializeRecommendationRow(updatedRecRows[0]),
        task_priority: taskPriority,
      };
    });

    res.status(200).json(result);
  })
);

/**
 * GET /api/ai/tasks/:taskId/latest
 * Fetch the most recent persisted AI recommendation for an authorized task.
 */
router.get(
  "/tasks/:taskId/latest",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const taskId = parsePositiveInt(req.params.taskId, "taskId");

    const { rows: taskRows } = await query(
      "SELECT id, project_id FROM tasks WHERE id = $1",
      [taskId]
    );
    if (taskRows.length === 0) {
      throw notFound(`Task ${taskId} not found`);
    }
    await assertProjectAccess(req.user, taskRows[0].project_id);

    const { rows } = await query(
      `SELECT *
       FROM ai_recommendations
       WHERE task_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
      [taskId]
    );

    res.status(200).json({
      recommendation: rows[0] ? serializeRecommendationRow(rows[0]) : null,
    });
  })
);

export default router;
