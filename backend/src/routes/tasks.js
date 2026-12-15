import express from "express";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, badRequest, forbidden, notFound } from "../middleware/errorHandler.js";
import {
  assertProjectAccess,
  buildProjectScopeFilter,
  parsePositiveInt,
  requireRole,
} from "../middleware/rbac.js";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  optionalString,
  recordAuditLog,
  requireNonEmptyString,
  validateDateRange,
  validateEnum,
  validateIsoDate,
  validatePositiveNumber,
  validateScaleInt,
} from "../utils/validation.js";

const router = express.Router();

const TASK_SELECT_SQL = `
  SELECT
    t.id,
    t.project_id,
    p.name AS project_name,
    t.title,
    t.description,
    t.assignee_id,
    u.name AS assignee_name,
    u.email AS assignee_email,
    t.status,
    t.complexity,
    t.estimated_hours::float8 AS estimated_hours,
    t.business_impact,
    TO_CHAR(t.start_date, 'YYYY-MM-DD') AS start_date,
    TO_CHAR(t.due_date, 'YYYY-MM-DD') AS due_date,
    t.priority,
    t.created_at,
    (t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE AND t.status <> 'done') AS is_overdue
  FROM tasks t
  JOIN projects p ON p.id = t.project_id
  LEFT JOIN users u ON u.id = t.assignee_id
`;

/**
 * Attach prerequisite task dependencies to an array of task records.
 */
async function attachDependencies(tasks, dbClient = { query }) {
  if (tasks.length === 0) return [];
  const taskIds = tasks.map((task) => task.id);

  const { rows: depRows } = await dbClient.query(
    `SELECT
        td.task_id,
        dep.id AS blocker_id,
        dep.title AS blocker_title,
        dep.status AS blocker_status,
        dep.priority AS blocker_priority,
        TO_CHAR(dep.due_date, 'YYYY-MM-DD') AS blocker_due_date
     FROM task_dependencies td
     JOIN tasks dep ON dep.id = td.depends_on_task_id
     WHERE td.task_id = ANY($1::int[])
     ORDER BY dep.id ASC`,
    [taskIds]
  );

  const depsByTaskId = new Map();
  for (const row of depRows) {
    const list = depsByTaskId.get(row.task_id) || [];
    list.push({
      id: row.blocker_id,
      title: row.blocker_title,
      status: row.blocker_status,
      priority: row.blocker_priority,
      due_date: row.blocker_due_date,
    });
    depsByTaskId.set(row.task_id, list);
  }

  return tasks.map((task) => {
    const dependencies = depsByTaskId.get(task.id) || [];
    return {
      ...task,
      dependencies,
      active_blocker_count: dependencies.filter((d) => d.status !== "done").length,
    };
  });
}

async function fetchTaskById(taskId, dbClient = { query }) {
  const { rows } = await dbClient.query(`${TASK_SELECT_SQL} WHERE t.id = $1`, [taskId]);
  if (rows.length === 0) return null;
  const [enriched] = await attachDependencies(rows, dbClient);
  return enriched;
}

/**
 * Validate optional dependency task IDs and verify user access.
 */
async function validateDependencies(user, rawIds, selfTaskId = null) {
  if (rawIds === undefined) return undefined;
  if (!Array.isArray(rawIds)) {
    throw badRequest("depends_on_task_ids must be an array of task IDs");
  }
  const uniqueIds = [...new Set(rawIds.map((id) => parsePositiveInt(id, "depends_on_task_ids[]")))];
  if (selfTaskId !== null && uniqueIds.includes(selfTaskId)) {
    throw badRequest("A task cannot depend on itself");
  }
  if (uniqueIds.length === 0) return [];

  const { rows: foundTasks } = await query(
    "SELECT id, project_id FROM tasks WHERE id = ANY($1::int[])",
    [uniqueIds]
  );
  if (foundTasks.length !== uniqueIds.length) {
    const foundSet = new Set(foundTasks.map((t) => t.id));
    const missing = uniqueIds.filter((id) => !foundSet.has(id));
    throw notFound(`Dependency task(s) not found: ${missing.join(", ")}`);
  }

  const uniqueProjects = [...new Set(foundTasks.map((t) => t.project_id))];
  for (const projId of uniqueProjects) {
    await assertProjectAccess(user, projId);
  }
  return uniqueIds;
}

async function validateActiveAssignee(assigneeId) {
  const parsedId = parsePositiveInt(assigneeId, "assignee_id");
  const { rows } = await query("SELECT id, name, active FROM users WHERE id = $1", [parsedId]);
  const user = rows[0];
  if (!user) {
    throw notFound(`Assignee user ${parsedId} not found`);
  }
  if (!user.active) {
    throw badRequest(`Assignee user ${parsedId} is inactive`);
  }
  return user;
}

/**
 * GET /api/tasks
 * List authorized tasks with multi-criteria filtering.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const scope = buildProjectScopeFilter(req.user, "p");
    const conditions = [scope.clause];
    const params = [...scope.params];

    const addParam = (value) => {
      params.push(value);
      return `$${params.length}`;
    };

    if (req.query.project !== undefined && req.query.project !== "") {
      const projectId = parsePositiveInt(req.query.project, "project");
      await assertProjectAccess(req.user, projectId);
      conditions.push(`t.project_id = ${addParam(projectId)}`);
    }

    if (req.query.assignee !== undefined && req.query.assignee !== "") {
      const assigneeId =
        req.query.assignee === "me"
          ? req.user.id
          : parsePositiveInt(req.query.assignee, "assignee");
      conditions.push(`t.assignee_id = ${addParam(assigneeId)}`);
    }

    if (req.query.status !== undefined && req.query.status !== "") {
      const status = validateEnum(req.query.status, TASK_STATUSES, "status");
      conditions.push(`t.status = ${addParam(status)}`);
    }

    if (req.query.priority !== undefined && req.query.priority !== "") {
      const priority = validateEnum(req.query.priority, TASK_PRIORITIES, "priority");
      conditions.push(`t.priority = ${addParam(priority)}`);
    }

    if (req.query.overdue !== undefined && req.query.overdue !== "") {
      if (!["true", "false"].includes(String(req.query.overdue))) {
        throw badRequest("overdue must be 'true' or 'false'");
      }
      if (String(req.query.overdue) === "true") {
        conditions.push("t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE AND t.status <> 'done'");
      } else {
        conditions.push("(t.due_date IS NULL OR t.due_date >= CURRENT_DATE OR t.status = 'done')");
      }
    }

    if (req.query.search !== undefined && String(req.query.search).trim() !== "") {
      const searchPattern = `%${String(req.query.search).trim()}%`;
      const pRef = addParam(searchPattern);
      conditions.push(`(t.title ILIKE ${pRef} OR COALESCE(t.description, '') ILIKE ${pRef})`);
    }

    const { rows } = await query(
      `${TASK_SELECT_SQL}
       WHERE ${conditions.join(" AND ")}
       ORDER BY
         (t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE AND t.status <> 'done') DESC,
         t.due_date ASC NULLS LAST,
         t.id ASC`,
      params
    );

    const tasks = await attachDependencies(rows);
    res.status(200).json({ tasks });
  })
);

/**
 * POST /api/tasks
 * Create a new task inside an authorized project (Admin and Manager only).
 */
router.post(
  "/",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const projectId = parsePositiveInt(req.body?.project_id, "project_id");
    await assertProjectAccess(req.user, projectId);

    const title = requireNonEmptyString(req.body?.title, "title", 200);
    const description = optionalString(req.body?.description, "description") ?? null;

    let assigneeId = null;
    if (req.body?.assignee_id !== undefined && req.body.assignee_id !== null && req.body.assignee_id !== "") {
      const assignee = await validateActiveAssignee(req.body.assignee_id);
      assigneeId = assignee.id;
    }

    const status =
      req.body?.status !== undefined
        ? validateEnum(req.body.status, TASK_STATUSES, "status")
        : "todo";
    const priority =
      req.body?.priority !== undefined
        ? validateEnum(req.body.priority, TASK_PRIORITIES, "priority")
        : "medium";
    const complexity = validateScaleInt(req.body?.complexity ?? 3, "complexity", 1, 5);
    const businessImpact = validateScaleInt(req.body?.business_impact ?? 3, "business_impact", 1, 5);
    const estimatedHours = validatePositiveNumber(req.body?.estimated_hours, "estimated_hours");
    const startDate = validateIsoDate(req.body?.start_date, "start_date") ?? null;
    const dueDate = validateIsoDate(req.body?.due_date, "due_date") ?? null;
    validateDateRange(startDate, dueDate, "start_date", "due_date");

    const dependencyIds =
      (await validateDependencies(req.user, req.body?.depends_on_task_ids)) || [];

    const createdTask = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `INSERT INTO tasks (
          project_id, title, description, assignee_id, status,
          complexity, estimated_hours, business_impact, start_date, due_date, priority
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id`,
        [
          projectId,
          title,
          description,
          assigneeId,
          status,
          complexity,
          estimatedHours,
          businessImpact,
          startDate,
          dueDate,
          priority,
        ]
      );
      const taskId = rows[0].id;

      for (const blockerId of dependencyIds) {
        await client.query(
          "INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ($1, $2)",
          [taskId, blockerId]
        );
      }

      await client.query(
        `INSERT INTO task_history (task_id, changed_by, old_status, new_status)
         VALUES ($1, $2, NULL, $3)`,
        [taskId, req.user.id, status]
      );

      await recordAuditLog(client, req.user.id, "TASK_CREATED", "task", taskId);
      return fetchTaskById(taskId, client);
    });

    res.status(201).json({ task: createdTask });
  })
);

/**
 * PATCH /api/tasks/:id
 * Update task fields (Admin/Manager) or status on own assigned task (Employee).
 */
router.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const taskId = parsePositiveInt(req.params.id, "id");
    const existing = await fetchTaskById(taskId);
    if (!existing) {
      throw notFound(`Task ${taskId} not found`);
    }

    const body = req.body && typeof req.body === "object" ? req.body : {};
    const providedKeys = Object.keys(body);
    if (providedKeys.length === 0) {
      throw badRequest("At least one field must be provided for update");
    }

    if (req.user.role === "employee") {
      if (existing.assignee_id !== req.user.id) {
        throw forbidden("Employees can only update tasks assigned to themselves");
      }
      const nonStatusKeys = providedKeys.filter((key) => key !== "status");
      if (nonStatusKeys.length > 0) {
        throw forbidden(
          `Employees may only update task status; unauthorized field(s): ${nonStatusKeys.join(", ")}`
        );
      }
    } else if (req.user.role === "manager") {
      await assertProjectAccess(req.user, existing.project_id);
    }

    const updates = {};
    if (body.title !== undefined) {
      updates.title = requireNonEmptyString(body.title, "title", 200);
    }
    if (body.description !== undefined) {
      updates.description = optionalString(body.description, "description");
    }
    if (body.status !== undefined) {
      updates.status = validateEnum(body.status, TASK_STATUSES, "status");
    }
    if (body.priority !== undefined) {
      updates.priority = validateEnum(body.priority, TASK_PRIORITIES, "priority");
    }
    if (body.complexity !== undefined) {
      updates.complexity = validateScaleInt(body.complexity, "complexity", 1, 5);
    }
    if (body.business_impact !== undefined) {
      updates.business_impact = validateScaleInt(body.business_impact, "business_impact", 1, 5);
    }
    if (body.estimated_hours !== undefined) {
      updates.estimated_hours = validatePositiveNumber(body.estimated_hours, "estimated_hours");
    }
    if (body.start_date !== undefined) {
      updates.start_date = validateIsoDate(body.start_date, "start_date");
    }
    if (body.due_date !== undefined) {
      updates.due_date = validateIsoDate(body.due_date, "due_date");
    }
    if (body.assignee_id !== undefined) {
      if (body.assignee_id === null || body.assignee_id === "") {
        updates.assignee_id = null;
      } else {
        const assignee = await validateActiveAssignee(body.assignee_id);
        updates.assignee_id = assignee.id;
      }
    }

    const effectiveStartDate =
      updates.start_date !== undefined ? updates.start_date : existing.start_date;
    const effectiveDueDate =
      updates.due_date !== undefined ? updates.due_date : existing.due_date;
    validateDateRange(effectiveStartDate, effectiveDueDate, "start_date", "due_date");

    const dependencyIds = await validateDependencies(
      req.user,
      body.depends_on_task_ids,
      taskId
    );

    if (Object.keys(updates).length === 0 && dependencyIds === undefined) {
      throw badRequest("No recognized updatable fields were provided");
    }

    const updatedTask = await withTransaction(async (client) => {
      const entries = Object.entries(updates);
      if (entries.length > 0) {
        const setClauses = entries.map(([col], idx) => `${col} = $${idx + 1}`);
        const values = entries.map(([, val]) => val);
        values.push(taskId);
        await client.query(
          `UPDATE tasks SET ${setClauses.join(", ")} WHERE id = $${values.length}`,
          values
        );
      }

      if (dependencyIds !== undefined) {
        await client.query("DELETE FROM task_dependencies WHERE task_id = $1", [taskId]);
        for (const blockerId of dependencyIds) {
          await client.query(
            "INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ($1, $2)",
            [taskId, blockerId]
          );
        }
      }

      if (updates.status !== undefined && updates.status !== existing.status) {
        await client.query(
          `INSERT INTO task_history (task_id, changed_by, old_status, new_status)
           VALUES ($1, $2, $3, $4)`,
          [taskId, req.user.id, existing.status, updates.status]
        );
      }

      await recordAuditLog(client, req.user.id, "TASK_UPDATED", "task", taskId);
      return fetchTaskById(taskId, client);
    });

    res.status(200).json({ task: updatedTask });
  })
);

/**
 * POST /api/tasks/:id/assign
 * Assign a task to an active user and log history + audit trail (Admin/Manager only).
 */
router.post(
  "/:id/assign",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (req, res) => {
    const taskId = parsePositiveInt(req.params.id, "id");
    const existing = await fetchTaskById(taskId);
    if (!existing) {
      throw notFound(`Task ${taskId} not found`);
    }
    await assertProjectAccess(req.user, existing.project_id);

    const assignee = await validateActiveAssignee(req.body?.assignee_id);

    const updatedTask = await withTransaction(async (client) => {
      await client.query("UPDATE tasks SET assignee_id = $1 WHERE id = $2", [
        assignee.id,
        taskId,
      ]);

      await client.query(
        `INSERT INTO task_history (task_id, changed_by, old_status, new_status)
         VALUES ($1, $2, $3, $4)`,
        [taskId, req.user.id, existing.status, existing.status]
      );

      await recordAuditLog(client, req.user.id, "TASK_ASSIGNED", "task", taskId);
      return fetchTaskById(taskId, client);
    });

    res.status(200).json({ task: updatedTask });
  })
);

export default router;
