import { useCallback, useEffect, useState } from "react";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StatusFeedback";
import { useAuth } from "../context/AuthContext";
import { ApiError, projectsApi, reportsApi } from "../lib/api";
import type { Project, ReportsSummary } from "../types/pm";

export function ReportsDashboardPage() {
  const { token } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState("");
  const [report, setReport] = useState<ReportsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const [projRes, repRes] = await Promise.all([
          projectsApi.list(token, signal),
          reportsApi.summary(token, selectedProject || undefined, signal),
        ]);
        setProjects(projRes.projects);
        setReport(repRes);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Failed to load reporting dashboard"
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [selectedProject, token]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadSummary(controller.signal);
    return () => controller.abort();
  }, [loadSummary]);

  const maxWorkloadHours = Math.max(
    20,
    ...(report?.employee_workload.map((w) => w.active_workload_hours) ?? [20])
  );

  const statusBreakdown = report
    ? [
        { key: "Done", count: report.summary.completed_tasks, cls: "fill-done" },
        { key: "In Progress", count: report.summary.in_progress_tasks, cls: "fill-progress" },
        { key: "In Review", count: report.summary.in_review_tasks, cls: "fill-review" },
        { key: "Blocked", count: report.summary.blocked_tasks, cls: "fill-blocked" },
        { key: "To Do", count: report.summary.todo_tasks, cls: "fill-todo" },
      ]
    : [];

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Reporting Dashboard</h1>
          <p className="muted">
            Live project completion, overdue counts, upcoming deadlines, and workload metrics.
          </p>
        </div>

        <div className="field inline-field">
          <label htmlFor="report-project-filter">Scope</label>
          <select
            id="report-project-filter"
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
          >
            <option value="">All Authorized Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadSummary()} />
      ) : null}

      {loading ? (
        <LoadingState label="Computing live SQL reporting summary..." />
      ) : !report ? (
        <EmptyState
          title="No report data available"
          description="Unable to compute reporting metrics for this scope."
        />
      ) : (
        <>
          <section className="kpi-grid" aria-label="Key metrics">
            <article className="panel kpi-card">
              <span className="kpi-label">Total Tasks</span>
              <strong className="kpi-value">{report.summary.total_tasks}</strong>
              <span className="muted small-text">
                Completion: {report.summary.completion_percentage}%
              </span>
            </article>
            <article className="panel kpi-card">
              <span className="kpi-label">Completed</span>
              <strong className="kpi-value kpi-ok">
                {report.summary.completed_tasks}
              </strong>
              <span className="muted small-text">Status = done</span>
            </article>
            <article className="panel kpi-card">
              <span className="kpi-label">In Progress</span>
              <strong className="kpi-value">
                {report.summary.in_progress_tasks}
              </strong>
              <span className="muted small-text">
                In Review: {report.summary.in_review_tasks}
              </span>
            </article>
            <article className="panel kpi-card">
              <span className="kpi-label">Overdue Tasks</span>
              <strong className="kpi-value kpi-danger">
                {report.summary.overdue_tasks}
              </strong>
              <span className="muted small-text">
                Blocked: {report.summary.blocked_tasks}
              </span>
            </article>
          </section>

          <div className="charts-grid">
            <section className="panel" aria-labelledby="chart-completion-heading">
              <h2 id="chart-completion-heading">Project Completion %</h2>
              {report.projects.length === 0 ? (
                <EmptyState
                  title="No projects in scope"
                  description="No project completion metrics available."
                />
              ) : (
                <div className="chart-list">
                  {report.projects.map((proj) => (
                    <div key={proj.id} className="chart-row">
                      <div className="chart-row-head">
                        <span>
                          <strong>{proj.name}</strong>{" "}
                          <span className="muted small-text">
                            ({proj.completed_tasks}/{proj.total_tasks} done ·{" "}
                            {proj.overdue_tasks} overdue)
                          </span>
                        </span>
                        <strong>{proj.completion_percentage}%</strong>
                      </div>
                      <svg
                        className="bar-svg"
                        viewBox="0 0 100 6"
                        role="img"
                        aria-label={`${proj.name}: ${proj.completion_percentage}% complete`}
                        preserveAspectRatio="none"
                      >
                        <rect className="svg-track" x="0" y="0" width="100" height="6" rx="3" />
                        <rect
                          className="svg-fill-accent"
                          x="0"
                          y="0"
                          width={proj.completion_percentage}
                          height="6"
                          rx="3"
                        />
                      </svg>
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small-text formula-note">
                Formula: <code>{report.completion_formula}</code>
              </p>
            </section>

            <section className="panel" aria-labelledby="chart-status-heading">
              <h2 id="chart-status-heading">Task Status Breakdown</h2>
              {report.summary.total_tasks === 0 ? (
                <EmptyState
                  title="No tasks in selected scope"
                  description="Empty projects safely report 0 tasks and 0% completion."
                />
              ) : (
                <div className="chart-list">
                  {statusBreakdown.map((item) => {
                    const pct = Math.round(
                      (item.count / report.summary.total_tasks) * 100
                    );
                    return (
                      <div key={item.key} className="chart-row">
                        <div className="chart-row-head">
                          <span>{item.key}</span>
                          <span>
                            <strong>{item.count}</strong> ({pct}%)
                          </span>
                        </div>
                        <div className="progress-track">
                          <div
                            className={`progress-fill ${item.cls}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <div className="charts-grid">
            <section className="panel" aria-labelledby="chart-workload-heading">
              <h2 id="chart-workload-heading">Employee Active Workload (Hours)</h2>
              {report.employee_workload.length === 0 ? (
                <EmptyState
                  title="No assigned task workload"
                  description="No tasks are assigned inside this report scope."
                />
              ) : (
                <div className="chart-list">
                  {report.employee_workload.map((emp) => {
                    const pct = Math.min(
                      100,
                      Math.round((emp.active_workload_hours / maxWorkloadHours) * 100)
                    );
                    return (
                      <div key={emp.user_id} className="chart-row">
                        <div className="chart-row-head">
                          <span>
                            <strong>{emp.name}</strong>{" "}
                            <span className="muted small-text">
                              ({emp.active_tasks} active · {emp.overdue_tasks} overdue)
                            </span>
                          </span>
                          <strong>{emp.active_workload_hours}h</strong>
                        </div>
                        <svg
                          className="bar-svg"
                          viewBox="0 0 100 6"
                          role="img"
                          aria-label={`${emp.name}: ${emp.active_workload_hours} active hours`}
                          preserveAspectRatio="none"
                        >
                          <rect className="svg-track" x="0" y="0" width="100" height="6" rx="3" />
                          <rect
                            className={
                              emp.overdue_tasks > 0 ? "svg-fill-warn" : "svg-fill-accent"
                            }
                            x="0"
                            y="0"
                            width={pct}
                            height="6"
                            rx="3"
                          />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel" aria-labelledby="upcoming-heading">
              <h2 id="upcoming-heading">
                Upcoming Deadlines (Next 7 Days — {report.upcoming_deadlines.length})
              </h2>
              {report.upcoming_deadlines.length === 0 ? (
                <EmptyState
                  title="No upcoming deadlines"
                  description="No active tasks are due within the next 7 days."
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="upcoming-heading"
                  className="table-wrapper"
                >
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Task</th>
                        <th scope="col">Assignee</th>
                        <th scope="col">Priority</th>
                        <th scope="col">Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.upcoming_deadlines.map((item) => (
                        <tr key={item.id}>
                          <th scope="row">
                            <div>{item.title}</div>
                            <div className="muted small-text">{item.project_name}</div>
                          </th>
                          <td>{item.assignee_name ?? "Unassigned"}</td>
                          <td>
                            <span className={`pill pill-priority-${item.priority}`}>
                              {item.priority}
                            </span>
                          </td>
                          <td>
                            {item.due_date} ({item.days_remaining}d)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
