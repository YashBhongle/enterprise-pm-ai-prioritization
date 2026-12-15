import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../lib/api";
import type {
  Project,
  ProjectStatus,
  Task,
  TaskPriority,
  TaskStatus,
  UserRole,
  UserSummary,
} from "../types/pm";

export type ModalMode =
  | { type: "closed" }
  | { type: "create-project" }
  | { type: "create-task"; defaultProjectId?: number }
  | { type: "edit-task"; task: Task }
  | { type: "assign-task"; task: Task };

interface TaskModalProps {
  mode: ModalMode;
  userRole: UserRole;
  projects: Project[];
  users: UserSummary[];
  onClose: () => void;
  onCreateProject: (data: {
    name: string;
    description: string | null;
    start_date: string;
    end_date: string | null;
    status: ProjectStatus;
  }) => Promise<void>;
  onCreateTask: (data: {
    project_id: number;
    title: string;
    description: string | null;
    assignee_id: number | null;
    status: TaskStatus;
    complexity: number;
    estimated_hours: number;
    business_impact: number;
    start_date: string | null;
    due_date: string | null;
    priority: TaskPriority;
  }) => Promise<void>;
  onEditTask: (
    taskId: number,
    data: Record<string, unknown>
  ) => Promise<void>;
  onAssignTask: (taskId: number, assigneeId: number) => Promise<void>;
}

const PROJECT_STATUS_OPTIONS: ProjectStatus[] = [
  "planned",
  "active",
  "on_hold",
  "completed",
  "archived",
];

const TASK_STATUS_OPTIONS: TaskStatus[] = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "done",
];

const TASK_PRIORITY_OPTIONS: TaskPriority[] = [
  "low",
  "medium",
  "high",
  "critical",
];

export function TaskModal({
  mode,
  userRole,
  projects,
  users,
  onClose,
  onCreateProject,
  onCreateTask,
  onEditTask,
  onAssignTask,
}: TaskModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Project fields
  const [projName, setProjName] = useState("");
  const [projDesc, setProjDesc] = useState("");
  const [projStart, setProjStart] = useState("");
  const [projEnd, setProjEnd] = useState("");
  const [projStatus, setProjStatus] = useState<ProjectStatus>("active");

  // Task fields
  const [projectId, setProjectId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [status, setStatus] = useState<TaskStatus>("todo");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [complexity, setComplexity] = useState("3");
  const [businessImpact, setBusinessImpact] = useState("3");
  const [estimatedHours, setEstimatedHours] = useState("8");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (mode.type === "closed") {
      if (dialog.open) dialog.close();
      return;
    }

    setFormError(null);
    setSubmitting(false);

    if (mode.type === "create-project") {
      const today = new Date().toISOString().slice(0, 10);
      setProjName("");
      setProjDesc("");
      setProjStart(today);
      setProjEnd("");
      setProjStatus("active");
    } else if (mode.type === "create-task") {
      setProjectId(
        String(mode.defaultProjectId ?? projects[0]?.id ?? "")
      );
      setTitle("");
      setDescription("");
      setAssigneeId("");
      setStatus("todo");
      setPriority("medium");
      setComplexity("3");
      setBusinessImpact("3");
      setEstimatedHours("8");
      setStartDate(new Date().toISOString().slice(0, 10));
      setDueDate("");
    } else if (mode.type === "edit-task") {
      const t = mode.task;
      setProjectId(String(t.project_id));
      setTitle(t.title);
      setDescription(t.description ?? "");
      setAssigneeId(t.assignee_id ? String(t.assignee_id) : "");
      setStatus(t.status);
      setPriority(t.priority);
      setComplexity(String(t.complexity));
      setBusinessImpact(String(t.business_impact));
      setEstimatedHours(String(t.estimated_hours));
      setStartDate(t.start_date ?? "");
      setDueDate(t.due_date ?? "");
    } else if (mode.type === "assign-task") {
      setAssigneeId(
        mode.task.assignee_id
          ? String(mode.task.assignee_id)
          : String(users[0]?.id ?? "")
      );
    }

    if (!dialog.open) {
      dialog.showModal();
    }
  }, [mode, projects, users]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      if (mode.type === "create-project") {
        await onCreateProject({
          name: projName.trim(),
          description: projDesc.trim() || null,
          start_date: projStart,
          end_date: projEnd || null,
          status: projStatus,
        });
      } else if (mode.type === "create-task") {
        await onCreateTask({
          project_id: Number(projectId),
          title: title.trim(),
          description: description.trim() || null,
          assignee_id: assigneeId ? Number(assigneeId) : null,
          status,
          complexity: Number(complexity),
          estimated_hours: Number(estimatedHours),
          business_impact: Number(businessImpact),
          start_date: startDate || null,
          due_date: dueDate || null,
          priority,
        });
      } else if (mode.type === "edit-task") {
        if (userRole === "employee") {
          await onEditTask(mode.task.id, { status });
        } else {
          await onEditTask(mode.task.id, {
            title: title.trim(),
            description: description.trim() || null,
            assignee_id: assigneeId ? Number(assigneeId) : null,
            status,
            complexity: Number(complexity),
            estimated_hours: Number(estimatedHours),
            business_impact: Number(businessImpact),
            start_date: startDate || null,
            due_date: dueDate || null,
            priority,
          });
        }
      } else if (mode.type === "assign-task") {
        if (!assigneeId) {
          setFormError("Please select an active user to assign.");
          setSubmitting(false);
          return;
        }
        await onAssignTask(mode.task.id, Number(assigneeId));
      }
      onClose();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Operation failed"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode.type === "create-project"
      ? "Create Project"
      : mode.type === "create-task"
        ? "Create Task"
        : mode.type === "edit-task"
          ? `Edit Task #${mode.task.id}`
          : mode.type === "assign-task"
            ? `Assign Task #${mode.task.id}`
            : "";

  return (
    <dialog
      ref={dialogRef}
      className="modal-dialog"
      aria-labelledby="modal-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {mode.type !== "closed" ? (
        <form className="modal-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="modal-header">
            <h2 id="modal-heading">{modalTitle}</h2>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              aria-label="Close modal"
            >
              Close
            </button>
          </div>

          {formError ? (
            <div className="error-banner" role="alert">
              <p>{formError}</p>
            </div>
          ) : null}

          {mode.type === "create-project" ? (
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="proj-name">Project Name</label>
                <input
                  id="proj-name"
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                />
              </div>
              <div className="field span-2">
                <label htmlFor="proj-desc">Description</label>
                <textarea
                  id="proj-desc"
                  rows={3}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="proj-start">Start Date</label>
                <input
                  id="proj-start"
                  type="date"
                  required
                  value={projStart}
                  onChange={(e) => setProjStart(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="proj-end">End Date</label>
                <input
                  id="proj-end"
                  type="date"
                  value={projEnd}
                  onChange={(e) => setProjEnd(e.target.value)}
                />
              </div>
              <div className="field span-2">
                <label htmlFor="proj-status">Status</label>
                <select
                  id="proj-status"
                  value={projStatus}
                  onChange={(e) => setProjStatus(e.target.value as ProjectStatus)}
                >
                  {PROJECT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {mode.type === "assign-task" ? (
            <div className="form-grid">
              <p className="modal-note span-2">
                Task: <strong>{mode.task.title}</strong>
              </p>
              <div className="field span-2">
                <label htmlFor="assign-user">Assign To</label>
                <select
                  id="assign-user"
                  required
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  <option value="">Select active user...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {mode.type === "create-task" || mode.type === "edit-task" ? (
            <div className="form-grid">
              {mode.type === "edit-task" && userRole === "employee" ? (
                <>
                  <p className="modal-note span-2">
                    Employee role policy: you can update workflow status for{" "}
                    <strong>{mode.task.title}</strong>.
                  </p>
                  <div className="field span-2">
                    <label htmlFor="emp-task-status">Status</label>
                    <select
                      id="emp-task-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    >
                      {TASK_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : (
                <>
                  {mode.type === "create-task" ? (
                    <div className="field span-2">
                      <label htmlFor="task-project">Project</label>
                      <select
                        id="task-project"
                        required
                        value={projectId}
                        onChange={(e) => setProjectId(e.target.value)}
                      >
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div className="field span-2">
                    <label htmlFor="task-title">Title</label>
                    <input
                      id="task-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>

                  <div className="field span-2">
                    <label htmlFor="task-desc">Description</label>
                    <textarea
                      id="task-desc"
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="task-assignee">Assignee</label>
                    <select
                      id="task-assignee"
                      value={assigneeId}
                      onChange={(e) => setAssigneeId(e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.role})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="task-status">Status</label>
                    <select
                      id="task-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    >
                      {TASK_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="task-priority">Priority</label>
                    <select
                      id="task-priority"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    >
                      {TASK_PRIORITY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="task-hours">Estimated Hours</label>
                    <input
                      id="task-hours"
                      type="number"
                      min="0.5"
                      step="0.5"
                      required
                      value={estimatedHours}
                      onChange={(e) => setEstimatedHours(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="task-complexity">Complexity (1–5)</label>
                    <input
                      id="task-complexity"
                      type="number"
                      min="1"
                      max="5"
                      required
                      value={complexity}
                      onChange={(e) => setComplexity(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="task-impact">Business Impact (1–5)</label>
                    <input
                      id="task-impact"
                      type="number"
                      min="1"
                      max="5"
                      required
                      value={businessImpact}
                      onChange={(e) => setBusinessImpact(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="task-start">Start Date</label>
                    <input
                      id="task-start"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="task-due">Due Date</label>
                    <input
                      id="task-due"
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>
          ) : null}

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      ) : null}
    </dialog>
  );
}
