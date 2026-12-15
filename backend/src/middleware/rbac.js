import { query } from "../db/pool.js";
import { badRequest, forbidden, notFound } from "./errorHandler.js";

/**
 * Parse and validate a positive integer identifier.
 */
export function parsePositiveInt(rawValue, fieldName = "id") {
  if (rawValue === undefined || rawValue === null || rawValue === "") {
    throw badRequest(`${fieldName} is required`);
  }
  const str = String(rawValue).trim();
  if (!/^\d+$/.test(str)) {
    throw badRequest(`${fieldName} must be a positive integer`);
  }
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw badRequest(`${fieldName} must be a positive integer`);
  }
  return num;
}

/**
 * Restrict route access to specific user roles (HTTP 403 otherwise).
 */
export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return next(
        forbidden(`Role '${req.user?.role || "unknown"}' is not authorized for this operation`)
      );
    }
    return next();
  };
}

/**
 * Return SQL WHERE fragment and parameters matching projects visible to the user.
 */
export function buildProjectScopeFilter(user, projectAlias = "p") {
  if (user.role === "admin") {
    return { clause: "TRUE", params: [] };
  }

  if (user.role === "manager") {
    return {
      clause: `(
        ${projectAlias}.owner_id = $1
        OR EXISTS (
          SELECT 1
          FROM tasks scoped_t
          JOIN team_members scoped_tm ON scoped_tm.user_id = scoped_t.assignee_id
          JOIN teams scoped_team ON scoped_team.id = scoped_tm.team_id
          WHERE scoped_t.project_id = ${projectAlias}.id
            AND scoped_team.manager_id = $1
        )
      )`,
      params: [user.id],
    };
  }

  return {
    clause: `(
      EXISTS (
        SELECT 1
        FROM tasks scoped_t
        WHERE scoped_t.project_id = ${projectAlias}.id
          AND scoped_t.assignee_id = $1
      )
      OR ${projectAlias}.owner_id IN (
        SELECT DISTINCT scoped_team.manager_id
        FROM team_members scoped_tm
        JOIN teams scoped_team ON scoped_team.id = scoped_tm.team_id
        WHERE scoped_tm.user_id = $1
      )
    )`,
    params: [user.id],
  };
}

/**
 * Verify a project exists (404) and the user is allowed to access it (403).
 */
export async function assertProjectAccess(user, projectId) {
  const { rows: projectRows } = await query(
    "SELECT id, name, owner_id FROM projects WHERE id = $1",
    [projectId]
  );
  const project = projectRows[0];
  if (!project) {
    throw notFound(`Project ${projectId} not found`);
  }

  if (user.role === "admin") {
    return project;
  }

  const scope = buildProjectScopeFilter(user, "p");
  const nextParamIndex = scope.params.length + 1;
  const { rows } = await query(
    `SELECT p.id FROM projects p WHERE p.id = $${nextParamIndex} AND ${scope.clause}`,
    [...scope.params, projectId]
  );

  if (rows.length === 0) {
    throw forbidden(`You do not have access to project ${projectId}`);
  }
  return project;
}

/**
 * Return SQL WHERE fragment and parameters matching teams visible to the user.
 */
export function buildTeamScopeFilter(user, teamAlias = "t") {
  if (user.role === "admin") {
    return { clause: "TRUE", params: [] };
  }
  if (user.role === "manager") {
    return {
      clause: `(
        ${teamAlias}.manager_id = $1
        OR EXISTS (
          SELECT 1 FROM team_members tm
          WHERE tm.team_id = ${teamAlias}.id AND tm.user_id = $1
        )
      )`,
      params: [user.id],
    };
  }
  return {
    clause: `EXISTS (
      SELECT 1 FROM team_members tm
      WHERE tm.team_id = ${teamAlias}.id AND tm.user_id = $1
    )`,
    params: [user.id],
  };
}
