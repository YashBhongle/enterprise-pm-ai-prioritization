const SENSITIVE_KEY_PATTERN =
  /(password|passwd|secret|token|jwt|authorization|cookie|database_url|connectionstring|api_key)/i;
const DSN_PATTERN = /postgres(?:ql)?:\/\/[^\s"']+/gi;
const BEARER_PATTERN = /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

/**
 * Scrub credentials, DSN strings, Bearer headers, and JWTs from strings.
 */
export function redactString(input) {
  return String(input)
    .replace(DSN_PATTERN, "[REDACTED_DSN]")
    .replace(BEARER_PATTERN, "Bearer [REDACTED_TOKEN]")
    .replace(JWT_PATTERN, "[REDACTED_JWT]");
}

/**
 * Recursively redact sensitive keys and credential patterns from log metadata.
 */
export function redactSecrets(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (depth > 5) return "[TRUNCATED]";

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSecrets(item, depth + 1));
  }

  if (typeof value === "object") {
    const clean = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        clean[key] = "[REDACTED]";
      } else {
        clean[key] = redactSecrets(val, depth + 1);
      }
    }
    return clean;
  }

  return String(value);
}

function writeLog(level, event, meta = {}) {
  const safeMeta = redactSecrets(meta);
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "backend",
    event,
    ...(safeMeta && typeof safeMeta === "object" ? safeMeta : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function logInfo(event, meta) {
  writeLog("info", event, meta);
}

export function logWarn(event, meta) {
  writeLog("warn", event, meta);
}

export function logError(event, meta) {
  writeLog("error", event, meta);
}
