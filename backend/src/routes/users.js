import express from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { requireRole } from "../middleware/rbac.js";

const router = express.Router();

/**
 * GET /api/users
 * Return active users for task assignment and project ownership selectors (Admin/Manager only).
 */
router.get(
  "/",
  requireAuth,
  requireRole("admin", "manager"),
  asyncHandler(async (_req, res) => {
    const { rows } = await query(
      `SELECT id, name, email, role
       FROM users
       WHERE active = TRUE
       ORDER BY
         CASE role WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 ELSE 3 END,
         id ASC`
    );

    res.status(200).json({ users: rows });
  })
);

export default router;
