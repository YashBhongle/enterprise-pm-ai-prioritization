import express from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { buildTeamScopeFilter } from "../middleware/rbac.js";

const router = express.Router();

/**
 * GET /api/teams
 * Retrieve permitted teams with member rosters and active workload hours.
 */
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const scope = buildTeamScopeFilter(req.user, "t");

    const { rows: teamRows } = await query(
      `SELECT
          t.id,
          t.name,
          t.manager_id,
          mgr.name AS manager_name,
          mgr.email AS manager_email
       FROM teams t
       JOIN users mgr ON mgr.id = t.manager_id
       WHERE ${scope.clause}
       ORDER BY t.id ASC`,
      scope.params
    );

    if (teamRows.length === 0) {
      return res.status(200).json({ teams: [] });
    }

    const teamIds = teamRows.map((team) => team.id);
    const { rows: memberRows } = await query(
      `SELECT
          tm.team_id,
          u.id AS user_id,
          u.name,
          u.email,
          u.role,
          tm.joined_at,
          COUNT(tk.id) FILTER (WHERE tk.status <> 'done')::int AS active_tasks,
          COUNT(tk.id) FILTER (
            WHERE tk.due_date IS NOT NULL
              AND tk.due_date < CURRENT_DATE
              AND tk.status <> 'done'
          )::int AS overdue_tasks,
          COALESCE(
            SUM(tk.estimated_hours) FILTER (WHERE tk.status <> 'done')::float8,
            0
          ) AS active_workload_hours
       FROM team_members tm
       JOIN users u ON u.id = tm.user_id
       LEFT JOIN tasks tk ON tk.assignee_id = u.id
       WHERE tm.team_id = ANY($1::int[])
       GROUP BY tm.team_id, u.id, tm.joined_at
       ORDER BY tm.team_id ASC, u.id ASC`,
      [teamIds]
    );

    const membersByTeam = new Map();
    for (const row of memberRows) {
      const list = membersByTeam.get(row.team_id) || [];
      list.push({
        id: row.user_id,
        name: row.name,
        email: row.email,
        role: row.role,
        joined_at: row.joined_at,
        active_tasks: row.active_tasks,
        overdue_tasks: row.overdue_tasks,
        active_workload_hours: row.active_workload_hours,
      });
      membersByTeam.set(row.team_id, list);
    }

    const teams = teamRows.map((team) => {
      const members = membersByTeam.get(team.id) || [];
      const total_active_tasks = members.reduce((sum, m) => sum + m.active_tasks, 0);
      const total_active_hours = Number(
        members.reduce((sum, m) => sum + m.active_workload_hours, 0).toFixed(2)
      );
      return {
        ...team,
        member_count: members.length,
        total_active_tasks,
        total_active_hours,
        members,
      };
    });

    return res.status(200).json({ teams });
  })
);

export default router;
