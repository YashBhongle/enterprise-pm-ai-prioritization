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
 * Centralized JSON error formatter handling AppError and PostgreSQL errors.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Malformed JSON request body",
      },
    });
  }

  // Map common PostgreSQL constraint/input errors to consistent HTTP statuses
  if (err?.code === "23505") {
    return res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with this unique value already exists",
      },
    });
  }
  if (err?.code === "23503" || err?.code === "23514" || err?.code === "22P02") {
    return res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid field reference or constraint violation",
      },
    });
  }

  console.error("Unhandled server error:", err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred",
    },
  });
}
