import bcrypt from "bcryptjs";
import express from "express";
import { query } from "../db/pool.js";
import { requireAuth, revokeToken, signAccessToken } from "../middleware/auth.js";
import { asyncHandler, unauthorized } from "../middleware/errorHandler.js";
import { recordAuditLog, requireNonEmptyString } from "../utils/validation.js";

const router = express.Router();

/**
 * POST /api/auth/login
 * Authenticate with email and password, returning a signed JWT and user profile.
 */
router.post(
  "/login",
  asyncHandler(async (req, res) => {
    const email = requireNonEmptyString(req.body?.email, "email", 255).toLowerCase();
    const password = requireNonEmptyString(req.body?.password, "password", 255);

    const { rows } = await query(
      "SELECT id, name, email, password_hash, role, active FROM users WHERE LOWER(email) = $1",
      [email]
    );
    const user = rows[0];
    if (!user || !user.active) {
      throw unauthorized("Invalid email or password");
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      throw unauthorized("Invalid email or password");
    }

    const token = signAccessToken(user);
    await recordAuditLog({ query }, user.id, "USER_LOGIN", "user", user.id);

    res.status(200).json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  })
);

/**
 * POST /api/auth/logout
 * Revoke the caller's active JWT and log the logout event.
 */
router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    revokeToken(req.auth.jti, req.auth.exp);
    await recordAuditLog({ query }, req.user.id, "USER_LOGOUT", "user", req.user.id);
    res.status(200).json({ message: "Logged out successfully" });
  })
);

/**
 * GET /api/auth/me
 * Return the authenticated user's profile and team memberships.
 */
router.get(
  "/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const { rows: teams } = await query(
      `SELECT DISTINCT t.id, t.name, t.manager_id
       FROM teams t
       LEFT JOIN team_members tm ON tm.team_id = t.id
       WHERE t.manager_id = $1 OR tm.user_id = $1
       ORDER BY t.id ASC`,
      [req.user.id]
    );

    res.status(200).json({
      user: {
        id: req.user.id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        active: req.user.active,
        teams,
      },
    });
  })
);

export default router;
