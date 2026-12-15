import type {
  AiRecommendation,
  Project,
  ProjectStatus,
  ReportsSummary,
  Task,
  TaskPriority,
  TaskStatus,
  Team,
  UserSummary,
} from "../types/pm";

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, "") ||
  "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

export async function apiRequest<T>(
  path: string,
  { method = "GET", body, token, signal }: RequestOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = payload?.error?.code || `HTTP_${response.status}`;
    const message =
      payload?.error?.message || `Request failed with status ${response.status}`;
    throw new ApiError(response.status, code, message);
  }

  return payload as T;
}

export interface TaskFilters {
  project?: string;
  assignee?: string;
  status?: string;
  priority?: string;
  overdue?: boolean;
  search?: string;
}

export interface CreateProjectPayload {
  name: string;
  description?: string | null;
  start_date: string;
  end_date?: string | null;
  status?: ProjectStatus;
}

export interface CreateTaskPayload {
  project_id: number;
  title: string;
  description?: string | null;
  assignee_id?: number | null;
  status?: TaskStatus;
  complexity: number;
  estimated_hours: number;
  business_impact: number;
  start_date?: string | null;
  due_date?: string | null;
  priority?: TaskPriority;
  depends_on_task_ids?: number[];
}

export type UpdateTaskPayload = Partial<Omit<CreateTaskPayload, "project_id">>;

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<{ token: string; user: UserSummary }>("/api/auth/login", {
      method: "POST",
      body: { email, password },
    }),
  logout: (token: string) =>
    apiRequest<{ message: string }>("/api/auth/logout", {
      method: "POST",
      token,
    }),
  me: (token: string, signal?: AbortSignal) =>
    apiRequest<{ user: UserSummary }>("/api/auth/me", { token, signal }),
};

export const projectsApi = {
  list: (token: string, signal?: AbortSignal) =>
    apiRequest<{ projects: Project[] }>("/api/projects", { token, signal }),
  create: (token: string, data: CreateProjectPayload) =>
    apiRequest<{ project: Project }>("/api/projects", {
      method: "POST",
      body: data,
      token,
    }),
};

export const tasksApi = {
  list: (token: string, filters: TaskFilters = {}, signal?: AbortSignal) => {
    const params = new URLSearchParams();
    if (filters.project) params.set("project", filters.project);
    if (filters.assignee) params.set("assignee", filters.assignee);
    if (filters.status) params.set("status", filters.status);
    if (filters.priority) params.set("priority", filters.priority);
    if (filters.overdue) params.set("overdue", "true");
    if (filters.search?.trim()) params.set("search", filters.search.trim());
    const qs = params.toString();
    return apiRequest<{ tasks: Task[] }>(
      `/api/tasks${qs ? `?${qs}` : ""}`,
      { token, signal }
    );
  },
  create: (token: string, data: CreateTaskPayload) =>
    apiRequest<{ task: Task }>("/api/tasks", {
      method: "POST",
      body: data,
      token,
    }),
  update: (token: string, taskId: number, data: UpdateTaskPayload) =>
    apiRequest<{ task: Task }>(`/api/tasks/${taskId}`, {
      method: "PATCH",
      body: data,
      token,
    }),
  assign: (token: string, taskId: number, assigneeId: number) =>
    apiRequest<{ task: Task }>(`/api/tasks/${taskId}/assign`, {
      method: "POST",
      body: { assignee_id: assigneeId },
      token,
    }),
};

export const teamsApi = {
  list: (token: string, signal?: AbortSignal) =>
    apiRequest<{ teams: Team[] }>("/api/teams", { token, signal }),
};

export const usersApi = {
  list: (token: string, signal?: AbortSignal) =>
    apiRequest<{ users: UserSummary[] }>("/api/users", { token, signal }),
};

export const reportsApi = {
  summary: (token: string, projectId?: string, signal?: AbortSignal) => {
    const qs = projectId ? `?project=${encodeURIComponent(projectId)}` : "";
    return apiRequest<ReportsSummary>(`/api/reports/summary${qs}`, {
      token,
      signal,
    });
  },
};

export const aiApi = {
  prioritize: (token: string, taskId: number) =>
    apiRequest<{ recommendation: AiRecommendation }>("/api/ai/prioritize", {
      method: "POST",
      body: { task_id: taskId },
      token,
    }),
  feedback: (
    token: string,
    recommendationId: number,
    payload: {
      action: "accept" | "reject" | "override";
      final_priority?: TaskPriority;
      reason?: string;
    }
  ) =>
    apiRequest<{ recommendation: AiRecommendation; task_priority: TaskPriority }>(
      `/api/ai/recommendations/${recommendationId}/feedback`,
      {
        method: "POST",
        body: payload,
        token,
      }
    ),
  latestForTask: (token: string, taskId: number) =>
    apiRequest<{ recommendation: AiRecommendation | null }>(
      `/api/ai/tasks/${taskId}/latest`,
      { token }
    ),
};
