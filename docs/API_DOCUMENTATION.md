# REST API Documentation (Stage 3 — Milestone 3)

**Base URL (local):** `http://localhost:4000`  
**Authentication:** Bearer JWT (`Authorization: Bearer <token>`)

## Standard Error Format

All `400`, `401`, `403`, `404`, `409`, and `500` responses return consistent JSON:

```json
{
  "error": {
    "code": "VALIDATION_ERROR | UNAUTHORIZED | FORBIDDEN | NOT_FOUND | CONFLICT | INTERNAL_ERROR",
    "message": "Human-readable error explanation"
  }
}
```

---

## 1. Health & Authentication

### `GET /api/health`
Public liveness check.
- **Response `200`:**
  ```json
  { "status": "ok", "service": "backend" }
  ```

### `POST /api/auth/login`
Authenticates an active user using `bcryptjs` password verification and issues an 8-hour JWT.
- **Request Body:**
  ```json
  { "email": "admin@enterprisepm.local", "password": "Admin@123" }
  ```
- **Response `200`:**
  ```json
  {
    "token": "<jwt>",
    "user": {
      "id": 1,
      "name": "Aarav Mehta",
      "email": "admin@enterprisepm.local",
      "role": "admin"
    }
  }
  ```
- **Errors:** `400` (missing email/password), `401` (invalid credentials or inactive user).

### `POST /api/auth/logout`
Requires `Authorization: Bearer <token>`. Revokes the token `jti` and records `USER_LOGOUT` in `audit_logs`.
- **Response `200`:** `{ "message": "Logged out successfully" }`

### `GET /api/auth/me`
Requires `Authorization: Bearer <token>`.
- **Response `200`:**
  ```json
  {
    "user": {
      "id": 4,
      "name": "Ananya Sharma",
      "email": "ananya.dev@enterprisepm.local",
      "role": "employee",
      "active": true,
      "teams": [{ "id": 1, "name": "Core Platform Engineering", "manager_id": 2 }]
    }
  }
  ```

---

## 2. Projects

### `GET /api/projects`
Returns projects visible to the authenticated user with aggregated task counts and completion percentage.
- **Response `200`:**
  ```json
  {
    "projects": [
      {
        "id": 1,
        "name": "Core Platform Modernization",
        "description": "...",
        "start_date": "2026-11-15",
        "end_date": "2027-01-29",
        "status": "active",
        "owner_id": 2,
        "owner_name": "Priya Nair",
        "total_tasks": 8,
        "completed_tasks": 2,
        "overdue_tasks": 3,
        "completion_percentage": 25
      }
    ]
  }
  ```

### `POST /api/projects` *(Admin / Manager only — `403` for Employee)*
- **Request Body:**
  ```json
  {
    "name": "Q2 Security Audit",
    "description": "Quarterly IAM & dependency review",
    "start_date": "2026-12-20",
    "end_date": "2027-02-15",
    "status": "planned"
  }
  ```
- **Validation:** `name` non-empty; `start_date` valid `YYYY-MM-DD`; `end_date >= start_date`; `status` in `['planned','active','on_hold','completed','archived']`.
- **Response `201`:** `{ "project": { ... } }`

---

## 3. Tasks

### `GET /api/tasks`
Lists tasks scoped to authorized projects, enriched with dependency blocker metadata.
- **Query Parameters (all optional):**
  - `project`: positive integer project ID (`403` if caller lacks project access, `404` if missing)
  - `assignee`: positive integer user ID or `"me"`
  - `status`: `'todo' | 'in_progress' | 'in_review' | 'blocked' | 'done'`
  - `priority`: `'low' | 'medium' | 'high' | 'critical'`
  - `overdue`: `'true' | 'false'`
  - `search`: substring match against `title` or `description`
- **Response `200`:**
  ```json
  {
    "tasks": [
      {
        "id": 6,
        "project_id": 1,
        "project_name": "Core Platform Modernization",
        "title": "Upgrade API rate-limiting gateway",
        "assignee_id": 6,
        "assignee_name": "Meera Iyer",
        "status": "blocked",
        "complexity": 4,
        "estimated_hours": 16,
        "business_impact": 4,
        "start_date": "2026-12-07",
        "due_date": "2026-12-19",
        "priority": "high",
        "is_overdue": false,
        "active_blocker_count": 1,
        "dependencies": [
          {
            "id": 5,
            "title": "Resolve distributed lock contention blocker",
            "status": "blocked",
            "priority": "critical",
            "due_date": "2026-12-13"
          }
        ]
      }
    ]
  }
  ```

### `POST /api/tasks` *(Admin / Manager only — `403` for Employee)*
Creates a task, optional dependencies, initial `task_history` entry (`old_status = NULL`), and `audit_logs` entry atomically.
- **Request Body:**
  ```json
  {
    "project_id": 1,
    "title": "Add request tracing IDs",
    "description": "Propagate correlation IDs across services",
    "assignee_id": 4,
    "status": "todo",
    "complexity": 3,
    "estimated_hours": 6,
    "business_impact": 4,
    "start_date": "2026-12-15",
    "due_date": "2026-12-22",
    "priority": "high",
    "depends_on_task_ids": [2]
  }
  ```
- **Validation:** `complexity` and `business_impact` integers `1..5`; `estimated_hours > 0`; `due_date >= start_date`; active `assignee_id`; valid accessible `depends_on_task_ids`.
- **Response `201`:** `{ "task": { ... } }`

### `PATCH /api/tasks/:id`
- **Admin / Manager:** Updates any validated task field inside authorized projects.
- **Employee:** Allowed **only** on tasks assigned to them (`assignee_id = req.user.id`) and **only** for `{ "status": "..." }`; modifying other fields or tasks returns `403`.
- **Side Effects:** Status changes automatically insert into `task_history (task_id, changed_by, old_status, new_status)`; every update writes `TASK_UPDATED` to `audit_logs`.
- **Response `200`:** `{ "task": { ... } }`

### `POST /api/tasks/:id/assign` *(Admin / Manager only — `403` for Employee)*
- **Request Body:** `{ "assignee_id": 5 }`
- **Validation:** Task exists (`404`), project accessible (`403`), target `assignee_id` exists (`404`) and `active = TRUE` (`400`).
- **Side Effects:** Updates `tasks.assignee_id` and records entries in `task_history` and `audit_logs` (`TASK_ASSIGNED`).
- **Response `200`:** `{ "task": { ... } }`

---

## 4. Teams, Users & Reporting

### `GET /api/teams`
Returns permitted teams with manager metadata, member rosters, and active workload hours (`status <> 'done'`).
- **Response `200`:** `{ "teams": [{ "id": 1, "name": "...", "manager_name": "...", "member_count": 3, "total_active_tasks": 6, "total_active_hours": 85, "members": [...] }] }`

### `GET /api/users` *(Admin / Manager only — `403` for Employee)*
Returns active users `{ id, name, email, role }` for assignment controls.

### `GET /api/reports/summary`
Optional query param `?project=<id>` (`400` if invalid, `404` if missing, `403` if unauthorized).
- **Completion % formula:** `ROUND((completed_tasks / NULLIF(total_tasks, 0)) * 100, 1)` coalesced to `0` (empty projects return `0` safely).
- **Response `200`:**
  ```json
  {
    "completion_formula": "ROUND((completed_tasks / NULLIF(total_tasks, 0)) * 100, 1)",
    "summary": {
      "total_tasks": 15,
      "completed_tasks": 3,
      "in_progress_tasks": 3,
      "in_review_tasks": 2,
      "blocked_tasks": 3,
      "todo_tasks": 4,
      "overdue_tasks": 5,
      "completion_percentage": 20
    },
    "projects": [...],
    "upcoming_deadlines": [...],
    "employee_workload": [...]
  }
  ```

---

## 5. AI Task Prioritization & Human Feedback (Stage 5 — Milestone 5)

### `POST /api/ai/prioritize` *(Admin / Manager only — `403` for Employee)*
Fetches task metadata from PostgreSQL, verifies project scope (`403`/`404`), calls the Python AI service (`POST /predict`) with a **3-second timeout**, persists the output to `ai_recommendations` (and `audit_logs`), and automatically falls back to `rule-fallback-v1.0` if the Python service times out or is unreachable.

- **Request Body:**
  ```json
  { "task_id": 3 }
  ```
- **PostgreSQL Feature Derivation Rules (No Target Leakage):**
  - `days_until_deadline`: `due_date - CURRENT_DATE` (defaults to `14` if `due_date` is `NULL`).
  - `business_impact`: `tasks.business_impact` (`1..5`).
  - `dependency_count`: `COUNT(*)` from `task_dependencies` where `task_id = tasks.id`.
  - `complexity`: `tasks.complexity` (`1..5`).
  - `estimated_hours`: `tasks.estimated_hours`.
  - `employee_current_load_pct`: `(SUM(estimated_hours of assignee's non-'done' tasks) / 40.0) * 100`, capped at `120.0%` (`50.0%` default if unassigned).
  - `employee_past_ontime_rate`: neutral `0.85` default (never penalizes assignees).
- **Response `200`:**
  ```json
  {
    "recommendation": {
      "id": 1,
      "task_id": 3,
      "model_version": "gb-synthetic-v1.0",
      "priority": "critical",
      "score": 0.9411,
      "top_contributing_factors": [
        "Task is 1 day(s) overdue (high deadline urgency)",
        "High business impact rating (4/5)",
        "Assignee workload is 95.0% (>= 85% threshold; capacity risk flagged without deprioritizing)",
        "Substantial scope (complexity 4/5, 14.0h estimated)"
      ],
      "workload_warning": {
        "active": true,
        "employee_current_load_pct": 95,
        "message": "Assignee current workload is 95.0% (>= 85%). Review capacity or rebalance rather than lowering task priority."
      },
      "human_review_recommended": true,
      "data_disclaimer": "Generated using a synthetic-data prototype model; for managerial decision support only",
      "fallback_used": false,
      "manager_action": null,
      "final_priority": null,
      "feedback_reason": null,
      "input_features": { ... }
    }
  }
  ```
  *(When the Python AI service is unreachable or times out after `3000ms`, `model_version` becomes `"rule-fallback-v1.0"` and `fallback_used` becomes `true`.)*

### `POST /api/ai/recommendations/:id/feedback` *(Admin / Manager only — `403` for Employee)*
Records the manager's decision on a persisted AI recommendation, updating `ai_recommendations`, conditionally updating `tasks.priority`, and writing an `audit_logs` record atomically.
- **Request Body:**
  ```json
  {
    "action": "accept | reject | override",
    "final_priority": "critical",
    "reason": "Optional human judgment note"
  }
  ```
- **Action Mapping:**
  - `accept` → stores `manager_action = 'accepted'`, sets `final_priority = recommendation.priority`, updates `tasks.priority`.
  - `override` → requires `final_priority` in `['low','medium','high','critical']`, stores `manager_action = 'overridden'`, updates `tasks.priority = final_priority`.
  - `reject` → stores `manager_action = 'dismissed'`, keeps `final_priority = NULL`, leaves `tasks.priority` unchanged.
- **Response `200`:** `{ "recommendation": { ... }, "task_priority": "critical" }`

### `GET /api/ai/tasks/:taskId/latest` *(Admin / Manager only — `403` for Employee)*
Returns the latest persisted recommendation for `taskId` (`{ "recommendation": { ... } | null }`).

### Python AI Service (`POST /predict` on port `8000`)
Internal FastAPI inference endpoint backed by `models/priority_model.joblib`, validating all 7 numeric inputs via Pydantic (`422` on missing or out-of-range fields).

