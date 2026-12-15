import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StatusFeedback";
import { useAuth } from "../context/AuthContext";
import { ApiError, projectsApi, tasksApi } from "../lib/api";
import type { Project, Task } from "../types/pm";

function parseDateMs(iso: string | null): number | null {
  if (!iso) return null;
  const ts = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(ts) ? null : ts;
}

export function TimelineDependenciesPage() {
  const { token } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projectFilter, setProjectFilter] = useState("");
  const [onlyWithDeps, setOnlyWithDeps] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const [projRes, taskRes] = await Promise.all([
          projectsApi.list(token, signal),
          tasksApi.list(
            token,
            { project: projectFilter || undefined },
            signal
          ),
        ]);
        setProjects(projRes.projects);
        setTasks(taskRes.tasks);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Failed to load timeline and dependencies"
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [projectFilter, token]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const displayedTasks = useMemo(() => {
    const filtered = onlyWithDeps
      ? tasks.filter((t) => t.dependencies.length > 0)
      : tasks;

    return [...filtered].sort((a, b) => {
      const aDate = a.start_date || a.due_date || "9999-12-31";
      const bDate = b.start_date || b.due_date || "9999-12-31";
      return aDate.localeCompare(bDate) || a.id - b.id;
    });
  }, [onlyWithDeps, tasks]);

  const timelineBounds = useMemo(() => {
    const timestamps: number[] = [];
    for (const t of displayedTasks) {
      const s = parseDateMs(t.start_date);
      const d = parseDateMs(t.due_date);
      if (s !== null) timestamps.push(s);
      if (d !== null) timestamps.push(d);
    }
    if (timestamps.length === 0) {
      const now = Date.now();
      return { min: now, max: now + 86400000 };
    }
    const min = Math.min(...timestamps);
    const max = Math.max(...timestamps);
    return { min, max: max > min ? max : min + 86400000 };
  }, [displayedTasks]);

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Timeline & Dependencies</h1>
          <p className="muted">
            Project milestone windows, task schedules, and active prerequisite blockers.
          </p>
        </div>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadData()} />
      ) : null}

      {loading ? (
        <LoadingState label="Loading project milestones and dependency graph..." />
      ) : (
        <>
          <section className="panel" aria-labelledby="milestones-heading">
            <h2 id="milestones-heading">Project Milestones</h2>
            {projects.length === 0 ? (
              <EmptyState
                title="No project milestones"
                description="No projects are visible within your role scope."
              />
            ) : (
              <div className="milestone-list">
                {projects.map((p) => (
                  <article key={p.id} className="milestone-item">
                    <div className="milestone-info">
                      <div className="milestone-title-row">
                        <strong>{p.name}</strong>
                        <span className={`pill pill-${p.status}`}>{p.status}</span>
                      </div>
                      <span className="muted small-text">
                        Window: {p.start_date} → {p.end_date ?? "Open-ended"} ·{" "}
                        {p.completed_tasks}/{p.total_tasks} completed ({p.completion_percentage}%)
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${p.completion_percentage}%` }}
                      />
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="schedule-heading">
            <div className="section-head">
              <h2 id="schedule-heading">
                Task Schedule & Prerequisite Blockers ({displayedTasks.length})
              </h2>
              <div className="inline-filters">
                <div className="field inline-field">
                  <label htmlFor="timeline-project">Project</label>
                  <select
                    id="timeline-project"
                    value={projectFilter}
                    onChange={(e) => setProjectFilter(e.target.value)}
                  >
                    <option value="">All Authorized Projects</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="checkbox-toggle" htmlFor="timeline-deps-only">
                  <input
                    id="timeline-deps-only"
                    type="checkbox"
                    checked={onlyWithDeps}
                    onChange={(e) => setOnlyWithDeps(e.target.checked)}
                  />
                  <span>With dependencies only</span>
                </label>
              </div>
            </div>

            {displayedTasks.length === 0 ? (
              <EmptyState
                title="No tasks to display on timeline"
                description="Selected project or dependency filter has no scheduled tasks."
              />
            ) : (
              <div className="timeline-list">
                {displayedTasks.map((task) => {
                  const startMs = parseDateMs(task.start_date || task.due_date);
                  const endMs = parseDateMs(task.due_date || task.start_date);
                  const totalSpan = timelineBounds.max - timelineBounds.min;
                  const leftPct =
                    startMs !== null
                      ? ((startMs - timelineBounds.min) / totalSpan) * 100
                      : 0;
                  const rawWidth =
                    startMs !== null && endMs !== null
                      ? ((Math.max(endMs, startMs) - startMs) / totalSpan) * 100
                      : 8;
                  const widthPct = Math.min(100 - leftPct, Math.max(4, rawWidth));

                  return (
                    <article key={task.id} className="timeline-row">
                      <div className="timeline-meta">
                        <div className="timeline-title">
                          <strong>
                            #{task.id} {task.title}
                          </strong>
                          <span className={`pill pill-${task.status}`}>
                            {task.status}
                          </span>
                          {task.is_overdue ? (
                            <span className="pill pill-overdue">Overdue</span>
                          ) : null}
                        </div>
                        <p className="muted small-text">
                          {task.project_name} · {task.assignee_name ?? "Unassigned"} ·{" "}
                          {task.start_date ?? "TBD"} → {task.due_date ?? "TBD"}
                        </p>

                        {task.dependencies.length > 0 ? (
                          <ul className="dep-list" aria-label="Prerequisite tasks">
                            {task.dependencies.map((dep) => {
                              const activeBlocker = dep.status !== "done";
                              return (
                                <li
                                  key={dep.id}
                                  className={`dep-chip ${activeBlocker ? "is-blocking" : "is-resolved"}`}
                                >
                                  <span>
                                    Depends on #{dep.id} {dep.title} ({dep.status})
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="muted small-text">No prerequisites</p>
                        )}
                      </div>

                      <div className="timeline-track-wrap" aria-hidden="true">
                        <div className="timeline-track">
                          <div
                            className={`timeline-bar ${
                              task.is_overdue
                                ? "bar-overdue"
                                : task.status === "done"
                                  ? "bar-done"
                                  : task.status === "blocked"
                                    ? "bar-blocked"
                                    : "bar-active"
                            }`}
                            style={{
                              left: `${leftPct}%`,
                              width: `${widthPct}%`,
                            }}
                          />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
