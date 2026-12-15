import { logError, logWarn } from "../utils/logger.js";

/**
 * Structured HTTP error used across Express routes and middleware.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details) =>
  new AppError(400, "VALIDATION_ERROR", message, details);

export const unauthorized = (message = "Authentication required") =>
  new AppError(401, "UNAUTHORIZED", message);

export const forbidden = (message = "You do not have permission to perform this action") =>
  new AppError(403, "FORBIDDEN", message);

export const notFound = (message = "Requested resource not found") =>
  new AppError(404, "NOT_FOUND", message);

export const conflict = (message = "Resource conflict") =>
  new AppError(409, "CONFLICT", message);

/**
 * Wrap an async Express handler so rejected promises forward to errorHandler.
 */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

/**
 * Catch-all 404 middleware for unknown API routes.
 */
export function notFoundHandler(req, _res, next) {
  next(notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

/**
 * Centralized JSON error formatter with secret-safe structured logging.
 */
export function errorHandler(err, req, res, _next) {
  const requestId = req?.requestId ?? null;
  const path = req?.originalUrl?.split("?")[0] ?? req?.path ?? "";

  if (err instanceof AppError) {
    logWarn("handled_api_error", {
      request_id: requestId,
      method: req?.method,
      path,
      status_code: err.statusCode,
      error_code: err.code,
      error_message: err.message,
    });
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err?.type === "entity.parse.failed") {
    logWarn("malformed_json_body", {
      request_id: requestId,
      method: req?.method,
      path,
      status_code: 400,
      error_code: "VALIDATION_ERROR",
    });
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Malformed JSON request body",
      },
    });
  }

  if (err?.code === "23505") {
    logWarn("postgres_unique_conflict", {
      request_id: requestId,
      method: req?.method,
      path,
      status_code: 409,
      error_code: "CONFLICT",
    });
    return res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with this unique value already exists",
      },
    });
  }
  if (err?.code === "23503" || err?.code === "23514" || err?.code === "22P02") {
    logWarn("postgres_validation_error", {
      request_id: requestId,
      method: req?.method,
      path,
      status_code: 400,
      error_code: "VALIDATION_ERROR",
      pg_code: err.code,
    });
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid field reference or constraint violation",
      },
    });
  }

  logError("unhandled_server_error", {
    request_id: requestId,
    method: req?.method,
    path,
    status_code: 500,
    error_code: "INTERNAL_ERROR",
    error_name: err?.name || "Error",
    error_message: err?.message || "Unexpected error",
  });

  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred",
    },
  });
}
