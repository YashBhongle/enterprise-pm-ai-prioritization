import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { query } from "../db/pool.js";
import { unauthorized } from "./errorHandler.js";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is required");
}

// Tracks logged-out token JTIs until their natural expiry timestamp (ms).
const revokedTokens = new Map();

function pruneRevokedTokens() {
  const now = Date.now();
  for (const [jti, expiresAtMs] of revokedTokens.entries()) {
    if (expiresAtMs <= now) {
      revokedTokens.delete(jti);
    }
  }
}

/**
 * Issue a signed 8-hour JWT access token with a unique JTI for logout revocation.
 */
export function signAccessToken(user) {
  const jti = crypto.randomUUID();
  return jwt.sign(
    {
      sub: String(user.id),
      role: user.role,
      email: user.email,
      jti,
    },
    JWT_SECRET,
    { expiresIn: "8h" }
  );
}

/**
 * Revoke a token identifier until its expiration time.
 */
export function revokeToken(jti, expSeconds) {
  pruneRevokedTokens();
  if (!jti) return;
  const expiresAtMs = expSeconds ? expSeconds * 1000 : Date.now() + 8 * 60 * 60 * 1000;
  revokedTokens.set(jti, expiresAtMs);
}

/**
 * Express middleware verifying Bearer JWT, token revocation, and active user record.
 */
export async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      throw unauthorized("Missing or malformed Authorization Bearer token");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw unauthorized("Missing access token");
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch {
      throw unauthorized("Invalid or expired access token");
    }

    pruneRevokedTokens();
    if (payload.jti && revokedTokens.has(payload.jti)) {
      throw unauthorized("Session has been logged out");
    }

    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      throw unauthorized("Invalid token subject");
    }

    const { rows } = await query(
      "SELECT id, name, email, role, active FROM users WHERE id = $1",
      [userId]
    );
    const user = rows[0];
    if (!user || !user.active) {
      throw unauthorized("User account is inactive or no longer exists");
    }

    req.user = user;
    req.auth = {
      jti: payload.jti,
      exp: payload.exp,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}
