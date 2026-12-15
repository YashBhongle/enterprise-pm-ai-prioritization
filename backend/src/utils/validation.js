import { badRequest } from "../middleware/errorHandler.js";

export const PROJECT_STATUSES = [
  "planned",
  "active",
  "on_hold",
  "completed",
  "archived",
];

export const TASK_STATUSES = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "done",
];

export const TASK_PRIORITIES = ["low", "medium", "high", "critical"];

/**
 * Validate a required non-empty string field.
 */
export function requireNonEmptyString(value, fieldName, maxLength = 255) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw badRequest(`${fieldName} is required and must be a non-empty string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw badRequest(`${fieldName} must be at most ${maxLength} characters`);
  }
  return trimmed;
}

/**
 * Validate an optional string field (allows null/empty -> null).
 */
export function optionalString(value, fieldName, maxLength = 5000) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") {
    throw badRequest(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw badRequest(`${fieldName} must be at most ${maxLength} characters`);
  }
  return trimmed.length === 0 ? null : trimmed;
}

/**
 * Validate a value against an allowed list of enum strings.
 */
export function validateEnum(value, allowed, fieldName) {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw badRequest(
      `${fieldName} must be one of: ${allowed.join(", ")}`
    );
  }
  return value;
}

/**
 * Strictly validate an ISO calendar date string (YYYY-MM-DD).
 */
export function validateIsoDate(value, fieldName, { required = false } = {}) {
  if (value === undefined) {
    if (required) throw badRequest(`${fieldName} is required`);
    return undefined;
  }
  if (value === null || value === "") {
    if (required) throw badRequest(`${fieldName} is required`);
    return null;
  }
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    throw badRequest(`${fieldName} must be a valid YYYY-MM-DD date`);
  }
  const normalized = value.trim();
  const [year, month, day] = normalized.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() + 1 !== month ||
    parsed.getUTCDate() !== day
  ) {
    throw badRequest(`${fieldName} is not a valid calendar date`);
  }
  return normalized;
}

/**
 * Validate that endDate is on or after startDate when both are present.
 */
export function validateDateRange(startDate, endDate, startName = "start_date", endName = "end_date") {
  if (startDate && endDate && endDate < startDate) {
    throw badRequest(`${endName} cannot be earlier than ${startName}`);
  }
}

/**
 * Validate an integer rating/scale within [min, max].
 */
export function validateScaleInt(value, fieldName, min = 1, max = 5) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < min || num > max) {
    throw badRequest(`${fieldName} must be an integer between ${min} and ${max}`);
  }
  return num;
}

/**
 * Validate a positive numeric value (e.g. estimated_hours).
 */
export function validatePositiveNumber(value, fieldName) {
  if (value === undefined || value === null || value === "") {
    throw badRequest(`${fieldName} is required`);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw badRequest(`${fieldName} must be a positive number`);
  }
  return Number(num.toFixed(2));
}

/**
 * Insert an entry into audit_logs using either the pool or a transaction client.
 */
export function recordAuditLog(dbClient, userId, action, entityType, entityId) {
  return dbClient.query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id)
     VALUES ($1, $2, $3, $4)`,
    [userId, action, entityType, entityId]
  );
}
