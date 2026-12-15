import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { API_BASE_URL, ApiError } from "../lib/api";

const DEMO_ACCOUNTS = [
  {
    label: "Admin",
    email: "admin@enterprisepm.local",
    password: "Admin@123",
    scope: "All 3 projects, teams & org reports",
  },
  {
    label: "Manager",
    email: "priya.manager@enterprisepm.local",
    password: "Manager@123",
    scope: "Core Platform Engineering & project tasks",
  },
  {
    label: "Employee",
    email: "ananya.dev@enterprisepm.local",
    password: "Employee@123",
    scope: "Scoped project view & status updates only",
  },
];

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [backendStatus, setBackendStatus] = useState<"checking" | "ok" | "down">(
    "checking"
  );

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/health`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then((data) => setBackendStatus(data?.status === "ok" ? "ok" : "down"))
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setBackendStatus("down");
      });
    return () => controller.abort();
  }, []);

  if (user) {
    return <Navigate to="/projects" replace />;
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Unable to sign in. Check that the backend is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="login-page">
      <div className="login-grid">
        <section className="panel login-card" aria-labelledby="login-heading">
          <div className="login-header">
            <p className="eyebrow">Enterprise PM System</p>
            <h1 id="login-heading">Sign in to Workspace</h1>
            <p className="muted">
              Role-based access control powered by JWT & PostgreSQL.
            </p>
          </div>

          {error ? (
            <div className="error-banner" role="alert">
              <p>{error}</p>
            </div>
          ) : null}

          <form className="stack-form" onSubmit={(e) => void handleSubmit(e)}>
            <div className="field">
              <label htmlFor="login-email">Work Email</label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@enterprisepm.local"
              />
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting}
            >
              {submitting ? "Signing in..." : "Sign In"}
            </button>
          </form>

          <p className="api-status-line">
            Backend API:{" "}
            <span className={`pill pill-${backendStatus}`}>
              {backendStatus === "checking"
                ? "Checking..."
                : backendStatus === "ok"
                  ? "Connected"
                  : "Offline"}
            </span>
          </p>
        </section>

        <aside className="panel demo-card" aria-labelledby="demo-heading">
          <h2 id="demo-heading">Demo Credentials (Mentor Testing)</h2>
          <p className="muted">
            Select an account below to pre-fill credentials and inspect role-scoped
            permissions across screens.
          </p>

          <ul className="demo-list">
            {DEMO_ACCOUNTS.map((acct) => (
              <li key={acct.email} className="demo-item">
                <div className="demo-meta">
                  <div className="demo-title-row">
                    <span className={`role-badge role-${acct.label.toLowerCase()}`}>
                      {acct.label}
                    </span>
                    <span className="demo-scope">{acct.scope}</span>
                  </div>
                  <code>{acct.email}</code>
                  <span className="demo-pass">
                    Password: <code>{acct.password}</code>
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setEmail(acct.email);
                    setPassword(acct.password);
                    setError(null);
                  }}
                >
                  Fill {acct.label}
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </main>
  );
}
