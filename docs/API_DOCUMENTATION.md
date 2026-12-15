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
