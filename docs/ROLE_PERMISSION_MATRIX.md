# Role & Permission Matrix (Stage 3 — Milestone 3)

All authorization checks are enforced server-side in `/backend/src/middleware/auth.js` and `/backend/src/middleware/rbac.js` after JWT verification. Unauthorized requests return structured JSON `401` (unauthenticated/revoked/inactive) or `403` (forbidden role or project/team scope).

## Endpoint Access Matrix

| Endpoint | Admin | Manager | Employee | Scoping & Validation Rules |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | Public | Public | Health probe (`{ status: "ok", service: "backend" }`). |
| `POST /api/auth/login` | Public | Public | Public | Verifies `active = TRUE` and bcryptjs password hash; returns `401` on invalid credentials. |
| `POST /api/auth/logout` | Allowed | Allowed | Allowed | Requires valid JWT (`401` otherwise); revokes JWT `jti` and logs `USER_LOGOUT`. |
| `GET /api/auth/me` | Allowed | Allowed | Allowed | Returns authenticated profile and team memberships (`401` if unauthenticated). |
| `GET /api/users` | Allowed | Allowed | **403 Forbidden** | Active users list for task assignment/ownership selectors. |
| `GET /api/projects` | All projects | Owned / team projects | Permitted projects | Employee sees only projects with assigned tasks or owned by their team's manager (never unauthorized projects like `Q1 Compliance Readiness`). |
| `POST /api/projects` | Allowed | Allowed (own) | **403 Forbidden** | Manager cannot set `owner_id` to another user (`403`). |
| `GET /api/tasks` | All tasks | Scoped projects | Scoped projects | Passing `?project=<id>` for an unauthorized project returns **403 Forbidden** (`404` if ID does not exist). |
| `POST /api/tasks` | Allowed | Scoped projects | **403 Forbidden** | Manager must have access to target `project_id` (`403` otherwise). Logs initial `task_history` + `audit_logs`. |
| `PATCH /api/tasks/:id` | All fields | Scoped projects | Status-only on own tasks | Employee editing another user's task or sending any field other than `status` returns **403 Forbidden**. Status transitions log to `task_history`. |
| `POST /api/tasks/:id/assign` | Allowed | Scoped projects | **403 Forbidden** | Validates active assignee (`400`/`404`) and logs `task_history` + `audit_logs`. |
| `GET /api/teams` | All teams | Managed / member teams | Member teams only | Employee sees only teams listed in `team_members` for their `user_id`. |
| `GET /api/reports/summary` | All projects | Scoped projects | Scoped projects | Without `?project`, scoped cleanly to authorized projects; passing `?project=<unauthorized_id>` returns **403 Forbidden**. |
| `POST /api/ai/prioritize` | Allowed | Scoped projects | **403 Forbidden** | Manager must have access to the target task's project (`403` otherwise); falls back to `rule-fallback-v1.0` if Python service is down. |
| `POST /api/ai/recommendations/:id/feedback` | Allowed | Scoped projects | **403 Forbidden** | Records `accept` / `reject` / `override` on `ai_recommendations`, syncs `tasks.priority`, and writes `audit_logs`. |
| `GET /api/ai/tasks/:taskId/latest` | Allowed | Scoped projects | **403 Forbidden** | Retrieves latest persisted AI recommendation for an authorized task. |

---

## Scoping Definitions

- **Admin (`admin`):** Full visibility and write authority across all projects, teams, tasks, users, and organizational reports.
- **Manager (`manager`):**
  - Permitted teams: teams where `teams.manager_id = user.id` or member via `team_members`.
  - Permitted projects: projects where `projects.owner_id = user.id` or containing tasks assigned to members of the manager's managed teams.
- **Employee (`employee`):**
  - Permitted teams: teams where `team_members.user_id = user.id`.
  - Permitted projects: projects where `tasks.assignee_id = user.id` or `projects.owner_id` is the manager of the employee's team.
  - Task edits: strictly limited to updating `status` on tasks where `tasks.assignee_id = user.id`.

## Demo Seed Accounts (Coursework Testing Only)

| Role | Email | Password | Seeded Project Scope |
| :--- | :--- | :--- | :--- |
| `admin` | `admin@enterprisepm.local` | `Admin@123` | All 3 projects (`Core Platform Modernization`, `AI Prioritization Rollout`, `Q1 Compliance Readiness`) |
| `manager` | `priya.manager@enterprisepm.local` | `Manager@123` | `Core Platform Modernization` (Team: `Core Platform Engineering`) |
| `manager` | `rohan.manager@enterprisepm.local` | `Manager@123` | `AI Prioritization Rollout` (Team: `AI & Data Systems`) |
| `employee` | `ananya.dev@enterprisepm.local` | `Employee@123` | `Core Platform Modernization` only (`403` on Projects 2 & 3) |
