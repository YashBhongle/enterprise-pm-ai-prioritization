import { useCallback, useEffect, useState } from "react";
import "./App.css";

interface HealthPayload {
  status: string;
  service: string;
}

type CheckState = "checking" | "healthy" | "error";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://localhost:4000";

export default function App() {
  const [state, setState] = useState<CheckState>("checking");
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const checkBackendHealth = useCallback(async (signal?: AbortSignal) => {
    setState("checking");
    setErrorMessage(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/health`, { signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data: HealthPayload = await response.json();
      setHealth(data);
      setState(data.status === "ok" ? "healthy" : "error");
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setHealth(null);
      setState("error");
      setErrorMessage(
        error instanceof Error ? error.message : "Unable to reach backend"
      );
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void checkBackendHealth(controller.signal);
    return () => controller.abort();
  }, [checkBackendHealth]);

  const badgeLabel =
    state === "checking"
      ? "Checking"
      : state === "healthy"
        ? "Connected"
        : "Unavailable";

  return (
    <main className="page">
      <div className="setup-shell">
        <h1>Enterprise PM System — Setup Verified</h1>
        <p className="subtitle">
          Session 2 framework scaffold with live backend health verification.
        </p>

        <article className="card">
          <header>
            <h2>Backend Health Check</h2>
            <span
              className="status-badge"
              data-state={state}
              role={state === "checking" ? undefined : "status"}
              aria-live={state === "checking" ? undefined : "polite"}
            >
              {badgeLabel}
            </span>
          </header>

          <dl className="details">
            <div className="detail-row">
              <dt>Endpoint</dt>
              <dd>{`${API_BASE_URL}/api/health`}</dd>
            </div>
            <div className="detail-row">
              <dt>Service</dt>
              <dd>{health?.service ?? "—"}</dd>
            </div>
            <div className="detail-row">
              <dt>Status</dt>
              <dd>
                {state === "checking"
                  ? "Checking..."
                  : health?.status ?? errorMessage ?? "unreachable"}
              </dd>
            </div>
          </dl>

          <footer>
            <button
              type="button"
              className="recheck-btn"
              onClick={() => void checkBackendHealth()}
              disabled={state === "checking"}
            >
              Re-check Health
            </button>
          </footer>
        </article>
      </div>
    </main>
  );
}
