import crypto from "node:crypto";
import { logInfo } from "../utils/logger.js";

const VALID_REQUEST_ID = /^[a-zA-Z0-9._-]{4,64}$/;

/**
 * Assign a unique x-request-id per request and emit safe structured JSON request logs.
 */
export function requestLogger(req, res, next) {
  const incomingId = req.headers["x-request-id"];
  const requestId =
    typeof incomingId === "string" && VALID_REQUEST_ID.test(incomingId.trim())
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);

  const startedAt = performance.now();
  res.on("finish", () => {
    const durationMs = Number((performance.now() - startedAt).toFixed(2));
    logInfo("http_request", {
      request_id: requestId,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      status_code: res.statusCode,
      duration_ms: durationMs,
      user_id: req.user?.id ?? null,
    });
  });

  next();
}
