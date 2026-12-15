import express from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import {
  assertProjectAccess,
  buildProjectScopeFilter,
  parsePositiveInt,
} from "../middleware/rbac.js";

const router = express.Router();

/**
 * GET /api/reports/summary
 * Return task totals, project completion %, upcoming deadlines, and employee workload
 * scoped to the caller's authorized projects (handles empty projects safely).
 */
router.get(
  "/summary",
  requireAuth,
  asyncHandler(async (req, res) => {
    let whereClause;
    let params;

    if (req.query.project !== undefined && req.query.project !== "") {
      const projectId = parsePositiveInt(req.query.project, "project");
      await assertProjectAccess(req.user, projectId);
      whereClause = "p.id = $1";
      params = [projectId];
    } else {
      const scope = buildProjectScopeFilter(req.user, "p");
      whereClause = scope.clause;
      params = scope.params;
    }

    const { rows: projectRows } = await query(
      `SELECT
          p.id,
          p.name,
          p.status,
          TO_CHAR(p.start_date, 'YYYY-MM-DD') AS start_date,
          TO_CHAR(p.end_date, 'YYYY-MM-DD') AS end_date,
          COUNT(t.id)::int AS total_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS completed_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'in_progress')::int AS in_progress_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'in_review')::int AS in_review_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'blocked')::int AS blocked_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'todo')::int AS todo_tasks,
          COUNT(t.id) FILTER (
            WHERE t.due_date IS NOT NULL
              AND t.due_date < CURRENT_DATE
              AND t.status <> 'done'
          )::int AS overdue_tasks,
          COALESCE(
            ROUND(
              (COUNT(t.id) FILTER (WHERE t.status = 'done')::numeric / NULLIF(COUNT(t.id), 0)) * 100,
              1
            )::float8,
            0
          ) AS completion_percentage
       FROM projects p
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE ${whereClause}
       GROUP BY p.id
       ORDER BY p.id ASC`,
      params
    );

    const totals = projectRows.reduce(
      (acc, proj) => {
        acc.total_tasks += proj.total_tasks;
        acc.completed_tasks += proj.completed_tasks;
        acc.in_progress_tasks += proj.in_progress_tasks;
        acc.in_review_tasks += proj.in_review_tasks;
        acc.blocked_tasks += proj.blocked_tasks;
        acc.todo_tasks += proj.todo_tasks;
        acc.overdue_tasks += proj.overdue_tasks;
        return acc;
      },
      {
        total_tasks: 0,
        completed_tasks: 0,
        in_progress_tasks: 0,
        in_review_tasks: 0,
        blocked_tasks: 0,
        todo_tasks: 0,
        overdue_tasks: 0,
      }
    );

    totals.completion_percentage =
      totals.total_tasks === 0
        ? 0
        : Number(((totals.completed_tasks * 100) / totals.total_tasks).toFixed(1));

    const { rows: upcomingDeadlines } = await query(
      `SELECT
          t.id,
          t.title,
          t.status,
          t.priority,
          TO_CHAR(t.due_date, 'YYYY-MM-DD') AS due_date,
          (t.due_date - CURRENT_DATE)::int AS days_remaining,
          p.id AS project_id,
          p.name AS project_name,
          u.name AS assignee_name
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN users u ON u.id = t.assignee_id
       WHERE ${whereClause}
         AND t.status <> 'done'
         AND t.due_date IS NOT NULL
         AND t.due_date BETWEEN CURRENT_DATE AND (CURRENT_DATE + 7)
       ORDER BY t.due_date ASC, t.id ASC`,
      params
    );

    const { rows: employeeWorkload } = await query(
      `SELECT
          u.id AS user_id,
          u.name,
          u.email,
          u.role,
          COUNT(t.id) FILTER (WHERE t.status <> 'done')::int AS active_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS completed_tasks,
          COUNT(t.id) FILTER (
            WHERE t.due_date IS NOT NULL
              AND t.due_date < CURRENT_DATE
              AND t.status <> 'done'
          )::int AS overdue_tasks,
          COALESCE(
            SUM(t.estimated_hours) FILTER (WHERE t.status <> 'done')::float8,
            0
          ) AS active_workload_hours
       FROM tasks t
       JOIN projects p ON p.id = t.project_id
       JOIN users u ON u.id = t.assignee_id
       WHERE ${whereClause}
       GROUP BY u.id
       ORDER BY active_workload_hours DESC, active_tasks DESC, u.id ASC`,
      params
    );

    res.status(200).json({
      completion_formula: "ROUND((completed_tasks / NULLIF(total_tasks, 0)) * 100, 1)",
      summary: totals,
      projects: projectRows,
      upcoming_deadlines: upcomingDeadlines,
      employee_workload: employeeWorkload,
    });
  })
);

export default router;
