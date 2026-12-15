import express from "express";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, badRequest, forbidden, notFound } from "../middleware/errorHandler.js";
import { buildProjectScopeFilter, parsePositiveInt, requireRole } from "../middleware/rbac.js";
import {
  PROJECT_STATUSES,
  optionalString,
  recordAuditLog,
  requireNonEmptyString,
  validateDateRange,
  validateEnum,
  validateIsoDate,
} from "../utils/validation.js";

const router = express.Router();

/**
 * GET /api/projects
 * List projects visible to the authenticated user along with task completion stats.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const scope = buildProjectScopeFilter(req.user, "p");

    const { rows } = await query(
      `SELECT
          p.id,
          p.name,
          p.description,
          TO_CHAR(p.start_date, 'YYYY-MM-DD') AS start_date,
          TO_CHAR(p.end_date, 'YYYY-MM-DD') AS end_date,
          p.status,
          p.owner_id,
          u.name AS owner_name,
          COUNT(t.id)::int AS total_tasks,
          COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS completed_tasks,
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
       JOIN users u ON u.id = p.owner_id
       LEFT JOIN tasks t ON t.project_id = p.id
       WHERE ${scope.clause}
       GROUP BY p.id, u.name
       ORDER BY p.id ASC`,
      scope.params
    );

    res.status(200).json({ projects: rows });
  })
);

/**
 * POST /api/projects
 * Create a new project (Admin and Manager only).
 */
router.post(
  "/",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const name = requireNonEmptyString(req.body?.name, "name", 160);
    const description = optionalString(req.body?.description, "description") ?? null;
    const startDate = validateIsoDate(req.body?.start_date, "start_date", { required: true });
    const endDate = validateIsoDate(req.body?.end_date, "end_date", { required: false }) ?? null;
    validateDateRange(startDate, endDate, "start_date", "end_date");

    const status =
      req.body?.status !== undefined
        ? validateEnum(req.body.status, PROJECT_STATUSES, "status")
        : "active";

    let ownerId = req.user.id;
    if (req.body?.owner_id !== undefined && req.body.owner_id !== null) {
      const requestedOwnerId = parsePositiveInt(req.body.owner_id, "owner_id");
      if (req.user.role === "manager" && requestedOwnerId !== req.user.id) {
        throw forbidden("Managers can only create projects owned by themselves");
      }
      const { rows: ownerRows } = await query(
        "SELECT id, role, active FROM users WHERE id = $1",
        [requestedOwnerId]
      );
      const owner = ownerRows[0];
      if (!owner) {
        throw notFound(`Owner user ${requestedOwnerId} not found`);
      }
      if (!owner.active || !["admin", "manager"].includes(owner.role)) {
        throw badRequest("Project owner must be an active admin or manager");
      }
      ownerId = owner.id;
    }

    const project = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO projects (name, description, start_date, end_date, status, owner_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING
           id,
           name,
           description,
           TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
           TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date,
           status,
           owner_id`,
        [name, description, startDate, endDate, status, ownerId]
      );
      const created = rows[0];
      await recordAuditLog(client, req.user.id, "PROJECT_CREATED", "project", created.id);
      return created;
    });

    res.status(201).json({
      project: {
        ...project,
        total_tasks: 0,
        completed_tasks: 0,
        overdue_tasks: 0,
        completion_percentage: 0,
      },
    });
  })
);

export default router;
