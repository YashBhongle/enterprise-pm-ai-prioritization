export type UserRole = "admin" | "manager" | "employee";
export type ProjectStatus =
  | "planned"
  | "active"
  | "on_hold"
  | "completed"
  | "archived";
export type TaskStatus =
  | "todo"
  | "in_progress"
  | "in_review"
  | "blocked"
  | "done";
export type TaskPriority = "low" | "medium" | "high" | "critical";

export interface UserSummary {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  active?: boolean;
  teams?: Array<{ id: number; name: string; manager_id: number }>;
}

export interface Project {
  id: number;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string | null;
  status: ProjectStatus;
  owner_id: number;
  owner_name?: string;
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  completion_percentage: number;
}

export interface TaskDependency {
  id: number;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
}

export interface Task {
  id: number;
  project_id: number;
  project_name: string;
  title: string;
  description: string | null;
  assignee_id: number | null;
  assignee_name: string | null;
  assignee_email: string | null;
  status: TaskStatus;
  complexity: number;
  estimated_hours: number;
  business_impact: number;
  start_date: string | null;
  due_date: string | null;
  priority: TaskPriority;
  created_at: string;
  is_overdue: boolean;
  dependencies: TaskDependency[];
  active_blocker_count: number;
}

export interface TeamMember {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  joined_at: string;
  active_tasks: number;
  overdue_tasks: number;
  active_workload_hours: number;
}

export interface Team {
  id: number;
  name: string;
  manager_id: number;
  manager_name: string;
  manager_email: string;
  member_count: number;
  total_active_tasks: number;
  total_active_hours: number;
  members: TeamMember[];
}

export interface AiWorkloadWarning {
  active: boolean;
  employee_current_load_pct: number;
  message: string | null;
}

export interface AiRecommendation {
  id: number;
  task_id: number;
  model_version: string;
  priority: TaskPriority;
  score: number;
  top_contributing_factors: string[];
  workload_warning: AiWorkloadWarning;
  human_review_recommended: boolean;
  data_disclaimer: string;
  fallback_used: boolean;
  manager_action: "accepted" | "overridden" | "dismissed" | null;
  final_priority: TaskPriority | null;
  feedback_reason: string | null;
  created_at: string;
}

export interface ReportsSummary {
  completion_formula: string;
  summary: {
    total_tasks: number;
    completed_tasks: number;
    in_progress_tasks: number;
    in_review_tasks: number;
    blocked_tasks: number;
    todo_tasks: number;
    overdue_tasks: number;
    completion_percentage: number;
  };
  projects: Array<{
    id: number;
    name: string;
    status: ProjectStatus;
    start_date: string;
    end_date: string | null;
    total_tasks: number;
    completed_tasks: number;
    in_progress_tasks: number;
    in_review_tasks: number;
    blocked_tasks: number;
    todo_tasks: number;
    overdue_tasks: number;
    completion_percentage: number;
  }>;
  upcoming_deadlines: Array<{
    id: number;
    title: string;
    status: TaskStatus;
    priority: TaskPriority;
    due_date: string;
    days_remaining: number;
    project_id: number;
    project_name: string;
    assignee_name: string | null;
  }>;
  employee_workload: Array<{
    user_id: number;
    name: string;
    email: string;
    role: UserRole;
    active_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    active_workload_hours: number;
  }>;
}
