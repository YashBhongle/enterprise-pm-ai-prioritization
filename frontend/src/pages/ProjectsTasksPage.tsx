import { useCallback, useEffect, useMemo, useState } from "react";
import { AiPriorityPanel } from "../components/AiPriorityPanel";
import { EmptyState, ErrorBanner, LoadingState } from "../components/StatusFeedback";
import { TaskModal, type ModalMode } from "../components/TaskModal";
import { useAuth } from "../context/AuthContext";
import {
  ApiError,
  aiApi,
  projectsApi,
  tasksApi,
  teamsApi,
  usersApi,
} from "../lib/api";
import type {
  AiRecommendation,
  Project,
  Task,
  TaskPriority,
  TaskStatus,
  UserSummary,
} from "../types/pm";

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "In Review",
  blocked: "Blocked",
  done: "Done",
};

export function ProjectsTasksPage() {
  const { user, token } = useAuth();
  const canManage = user?.role === "admin" || user?.role === "manager";

  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalMode, setModalMode] = useState<ModalMode>({ type: "closed" });
  const [aiTargetTask, setAiTargetTask] = useState<Task | null>(null);
  const [aiRecommendation, setAiRecommendation] =
    useState<AiRecommendation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Filters
  const [selectedProject, setSelectedProject] = useState("");
  const [selectedAssignee, setSelectedAssignee] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [selectedPriority, setSelectedPriority] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");

  const loadReferenceData = useCallback(
    async (signal?: AbortSignal) => {
      if (!token || !user) return;
      const projRes = await projectsApi.list(token, signal);
      setProjects(projRes.projects);

      if (canManage) {
        const usrRes = await usersApi.list(token, signal);
        setUsers(usrRes.users);
      } else {
        const teamRes = await teamsApi.list(token, signal);
        const deduped = new Map<number, UserSummary>();
        for (const team of teamRes.teams) {
          for (const member of team.members) {
            deduped.set(member.id, {
              id: member.id,
              name: member.name,
              email: member.email,
              role: member.role,
            });
          }
        }
        setUsers([...deduped.values()]);
      }
    },
    [canManage, token, user]
  );

  const loadTasks = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      const res = await tasksApi.list(
        token,
        {
          project: selectedProject || undefined,
          assignee: selectedAssignee || undefined,
          status: selectedStatus || undefined,
          priority: selectedPriority || undefined,
          overdue: overdueOnly,
          search: searchTerm || undefined,
        },
        signal
      );
      setTasks(res.tasks);
    },
    [
      overdueOnly,
      searchTerm,
      selectedAssignee,
      selectedPriority,
      selectedProject,
      selectedStatus,
      token,
    ]
  );

  const refreshAll = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        await Promise.all([loadReferenceData(signal), loadTasks(signal)]);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof ApiError ? err.message : "Failed to load projects and tasks"
        );
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [loadReferenceData, loadTasks]
  );

  useEffect(() => {
    const controller = new AbortController();
    void refreshAll(controller.signal);
    return () => controller.abort();
  }, [refreshAll]);

  const assigneeFilterOptions = useMemo(() => {
    if (users.length > 0) return users;
    const map = new Map<number, UserSummary>();
    for (const t of tasks) {
      if (t.assignee_id && t.assignee_name) {
        map.set(t.assignee_id, {
          id: t.assignee_id,
          name: t.assignee_name,
          email: t.assignee_email ?? "",
          role: "employee",
        });
      }
    }
    return [...map.values()];
  }, [tasks, users]);

  const handleQuickStatusChange = async (task: Task, newStatus: TaskStatus) => {
    if (!token || task.status === newStatus) return;
    setActionError(null);
    try {
      await tasksApi.update(token, task.id, { status: newStatus });
      await refreshAll();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : "Could not update task status"
      );
    }
  };

  const handleGetAiPriority = async (task: Task) => {
    if (!token) return;
    setAiTargetTask(task);
    setAiRecommendation(null);
    setAiError(null);
    setAiLoading(true);
    try {
      const res = await aiApi.prioritize(token, task.id);
      setAiRecommendation(res.recommendation);
    } catch (err) {
      setAiError(
        err instanceof ApiError
          ? err.message
          : "Failed to run AI task prioritization"
      );
    } finally {
      setAiLoading(false);
    }
  };

  const handleAiFeedback = async (
    recommendationId: number,
    action: "accept" | "reject" | "override",
    finalPriority?: TaskPriority,
    reason?: string
  ) => {
    if (!token) return;
    const res = await aiApi.feedback(token, recommendationId, {
      action,
      final_priority: finalPriority,
      reason,
    });
    setAiRecommendation(res.recommendation);
    setAiTargetTask((prev) =>
      prev ? { ...prev, priority: res.task_priority } : prev
    );
    await refreshAll();
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Projects & Tasks</h1>
          <p className="muted">
            Scoped project portfolio, task workflow tracking, and filterable work queue.
          </p>
        </div>

        {canManage ? (
          <div className="header-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setModalMode({ type: "create-project" })}
            >
              + New Project
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={projects.length === 0}
              onClick={() =>
                setModalMode({
                  type: "create-task",
                  defaultProjectId: selectedProject
                    ? Number(selectedProject)
                    : projects[0]?.id,
                })
              }
            >
              + Create Task
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={() => void refreshAll()} />
      ) : null}
      {actionError ? (
        <ErrorBanner
          message={actionError}
          onDismiss={() => setActionError(null)}
        />
      ) : null}

      {loading ? (
        <LoadingState label="Loading authorized projects and tasks..." />
      ) : (
        <>
          {projects.length === 0 ? (
            <EmptyState
              title="No accessible projects"
              description="No projects are currently assigned within your role scope."
            />
          ) : (
            <section aria-label="Authorized projects" className="project-grid">
              {projects.map((proj) => {
                const isSelected = selectedProject === String(proj.id);
                return (
                  <article
                    key={proj.id}
                    className={`panel project-card ${isSelected ? "is-selected" : ""}`}
                  >
                    <header className="project-card-top">
                      <h2>{proj.name}</h2>
                      <span className={`pill pill-${proj.status}`}>
                        {proj.status}
                      </span>
                    </header>
                    <p className="muted project-desc">
                      {proj.description || "No project description provided."}
                    </p>
                    <div className="progress-row">
                      <span>
                        {proj.completed_tasks}/{proj.total_tasks} tasks done
                      </span>
                      <strong>{proj.completion_percentage}%</strong>
                    </div>
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-valuenow={proj.completion_percentage}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${proj.name} completion`}
                    >
                      <div
                        className="progress-fill"
                        style={{ width: `${proj.completion_percentage}%` }}
                      />
                    </div>
                    <footer className="project-card-footer">
                      <span className="muted">
                        Overdue: <strong>{proj.overdue_tasks}</strong>
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          setSelectedProject((prev) =>
                            prev === String(proj.id) ? "" : String(proj.id)
                          )
                        }
                      >
                        {isSelected ? "Show All Projects" : "Filter Tasks"}
                      </button>
                    </footer>
                  </article>
                );
              })}
            </section>
          )}

          {canManage && aiTargetTask ? (
            <AiPriorityPanel
              task={aiTargetTask}
              recommendation={aiRecommendation}
              loading={aiLoading}
              error={aiError}
              onClose={() => {
                setAiTargetTask(null);
                setAiRecommendation(null);
                setAiError(null);
              }}
              onRetry={() => void handleGetAiPriority(aiTargetTask)}
              onFeedback={handleAiFeedback}
            />
          ) : null}

          <section className="panel" aria-labelledby="tasks-filter-heading">
            <div className="section-head">
              <h2 id="tasks-filter-heading">Task Queue ({tasks.length})</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSelectedProject("");
                  setSelectedAssignee("");
                  setSelectedStatus("");
                  setSelectedPriority("");
                  setOverdueOnly(false);
                  setSearchTerm("");
                }}
              >
                Reset Filters
              </button>
            </div>

            <div className="filters-bar">
              <div className="field">
                <label htmlFor="filter-search">Search</label>
                <input
                  id="filter-search"
                  type="search"
                  placeholder="Title or description..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="filter-project">Project</label>
                <select
                  id="filter-project"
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

              <div className="field">
                <label htmlFor="filter-assignee">Assignee</label>
                <select
                  id="filter-assignee"
                  value={selectedAssignee}
                  onChange={(e) => setSelectedAssignee(e.target.value)}
                >
                  <option value="">Any Assignee</option>
                  {user ? <option value="me">Assigned to Me</option> : null}
                  {assigneeFilterOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="filter-status">Status</label>
                <select
                  id="filter-status"
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                >
                  <option value="">Any Status</option>
                  {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="filter-priority">Priority</label>
                <select
                  id="filter-priority"
                  value={selectedPriority}
                  onChange={(e) => setSelectedPriority(e.target.value)}
                >
                  <option value="">Any Priority</option>
                  <option value="critical">critical</option>
                  <option value="high">high</option>
                  <option value="medium">medium</option>
                  <option value="low">low</option>
                </select>
              </div>

              <label className="checkbox-toggle" htmlFor="filter-overdue">
                <input
                  id="filter-overdue"
                  type="checkbox"
                  checked={overdueOnly}
                  onChange={(e) => setOverdueOnly(e.target.checked)}
                />
                <span>Overdue only</span>
              </label>
            </div>

            {tasks.length === 0 ? (
              <EmptyState
                title="No matching tasks"
                description="Try adjusting your project, status, priority, or overdue filters."
              />
            ) : (
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="tasks-table-caption"
                className="table-wrapper"
              >
                <table className="data-table tasks-table">
                  <caption id="tasks-table-caption" className="visually-hidden">
                    Filtered project tasks with status, priority, due date, and actions
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Task</th>
                      <th scope="col">Project</th>
                      <th scope="col">Assignee</th>
                      <th scope="col">Status</th>
                      <th scope="col">Priority</th>
                      <th scope="col">Complexity / Impact</th>
                      <th scope="col">Hours</th>
                      <th scope="col">Due Date</th>
                      <th scope="col">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((task) => {
                      const canUpdateStatus =
                        canManage || task.assignee_id === user?.id;
                      return (
                        <tr key={task.id}>
                          <th scope="row">
                            <div className="task-title-cell">
                              <span>{task.title}</span>
                              {task.active_blocker_count > 0 ? (
                                <span className="pill pill-blocked">
                                  {task.active_blocker_count} blocker
                                  {task.active_blocker_count > 1 ? "s" : ""}
                                </span>
                              ) : null}
                            </div>
                          </th>
                          <td>{task.project_name}</td>
                          <td>{task.assignee_name ?? "Unassigned"}</td>
                          <td>
                            {canUpdateStatus ? (
                              <select
                                aria-label={`Status for ${task.title}`}
                                className="inline-select"
                                value={task.status}
                                onChange={(e) =>
                                  void handleQuickStatusChange(
                                    task,
                                    e.target.value as TaskStatus
                                  )
                                }
                              >
                                {(Object.keys(STATUS_LABELS) as TaskStatus[]).map(
                                  (st) => (
                                    <option key={st} value={st}>
                                      {STATUS_LABELS[st]}
                                    </option>
                                  )
                                )}
                              </select>
                            ) : (
                              <span className={`pill pill-${task.status}`}>
                                {STATUS_LABELS[task.status]}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`pill pill-priority-${task.priority}`}>
                              {task.priority}
                            </span>
                          </td>
                          <td>
                            C{task.complexity} / I{task.business_impact}
                          </td>
                          <td>{task.estimated_hours}h</td>
                          <td>
                            <div className="due-cell">
                              <span>{task.due_date ?? "—"}</span>
                              {task.is_overdue ? (
                                <span className="pill pill-overdue">Overdue</span>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <div className="row-actions">
                              {canUpdateStatus ? (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  onClick={() =>
                                    setModalMode({ type: "edit-task", task })
                                  }
                                >
                                  Edit
                                </button>
                              ) : null}
                              {canManage ? (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => void handleGetAiPriority(task)}
                                  >
                                    Get AI Priority
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() =>
                                      setModalMode({ type: "assign-task", task })
                                    }
                                  >
                                    Assign
                                  </button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {user ? (
        <TaskModal
          mode={modalMode}
          userRole={user.role}
          projects={projects}
          users={users}
          onClose={() => setModalMode({ type: "closed" })}
          onCreateProject={async (data) => {
            if (!token) return;
            await projectsApi.create(token, data);
            await refreshAll();
          }}
          onCreateTask={async (data) => {
            if (!token) return;
            await tasksApi.create(token, data);
            await refreshAll();
          }}
          onEditTask={async (taskId, data) => {
            if (!token) return;
            await tasksApi.update(token, taskId, data);
            await refreshAll();
          }}
          onAssignTask={async (taskId, assigneeId) => {
            if (!token) return;
            await tasksApi.assign(token, taskId, assigneeId);
            await refreshAll();
          }}
        />
      ) : null}
    </div>
  );
}
