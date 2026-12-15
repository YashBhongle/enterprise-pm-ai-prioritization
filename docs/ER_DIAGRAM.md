# Entity-Relationship Diagram (PostgreSQL Schema)

This document describes the 9-table PostgreSQL schema defined in [schema.sql](../backend/database/schema.sql) for the **Enterprise Project Management System with AI-Based Task Prioritization**.

## Mermaid ER Diagram

```mermaid
erDiagram
    users ||--o{ teams : "manages (manager_id)"
    teams ||--o{ team_members : "contains (team_id)"
    users ||--o{ team_members : "joins (user_id)"
    users ||--o{ projects : "owns (owner_id)"
    projects ||--o{ tasks : "contains (project_id)"
    users |o--o{ tasks : "assigned to (assignee_id)"
    tasks ||--o{ task_dependencies : "depends on (task_id)"
    tasks ||--o{ task_dependencies : "blocks (depends_on_task_id)"
    tasks ||--o{ task_history : "tracks status (task_id)"
    users ||--o{ task_history : "changes status (changed_by)"
    tasks ||--o{ ai_recommendations : "scored by (task_id)"
    users |o--o{ audit_logs : "triggers (user_id)"

    users {
        serial id PK
        varchar name
        varchar email UK
        text password_hash
        varchar role
        boolean active
        timestamptz created_at
    }

    teams {
        serial id PK
        varchar name UK
        integer manager_id FK
    }

    team_members {
        integer team_id PK,FK
        integer user_id PK,FK
        timestamptz joined_at
    }

    projects {
        serial id PK
        varchar name
        text description
        date start_date
        date end_date
        varchar status
        integer owner_id FK
    }

    tasks {
        serial id PK
        integer project_id FK
        varchar title
        text description
        integer assignee_id FK
        varchar status
        smallint complexity
        numeric estimated_hours
        smallint business_impact
        date start_date
        date due_date
        varchar priority
        timestamptz created_at
    }

    task_dependencies {
        integer task_id PK,FK
        integer depends_on_task_id PK,FK
    }

    task_history {
        serial id PK
        integer task_id FK
        integer changed_by FK
        varchar old_status
        varchar new_status
        timestamptz changed_at
    }

    ai_recommendations {
        serial id PK
        integer task_id FK
        varchar model_version
        varchar priority
        numeric score
        text explanation
        varchar manager_action
        varchar final_priority
        timestamptz created_at
    }

    audit_logs {
        serial id PK
        integer user_id FK
        varchar action
        varchar entity_type
        integer entity_id
        timestamptz created_at
    }
```

---

## Relationships & Foreign Keys

| Relationship | Foreign Key | Cardinality | Delete Behavior | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `teams.manager_id` → `users.id` | `manager_id` | Many-to-One | `RESTRICT` | Ensures every team has a valid manager and prevents orphaned team ownership on delete. |
| `team_members.team_id` → `teams.id` | `team_id` | Many-to-One (Composite PK) | `CASCADE` | Links users to teams; removing a team cleans up membership rows. |
| `team_members.user_id` → `users.id` | `user_id` | Many-to-One (Composite PK) | `CASCADE` | Prevents duplicate memberships per `(team_id, user_id)` pair. |
| `projects.owner_id` → `users.id` | `owner_id` | Many-to-One | `RESTRICT` | Preserves project accountability by requiring an active owner reference. |
| `tasks.project_id` → `projects.id` | `project_id` | Many-to-One | `CASCADE` | Scopes every task to a parent project. |
| `tasks.assignee_id` → `users.id` | `assignee_id` | Many-to-One (nullable) | `SET NULL` | Allows unassigned backlog tasks and preserves task records if an assignee leaves. |
| `task_dependencies.task_id` → `tasks.id` | `task_id` | Many-to-One (Composite PK) | `CASCADE` | Identifies the downstream task waiting on a prerequisite. |
| `task_dependencies.depends_on_task_id` → `tasks.id` | `depends_on_task_id` | Many-to-One (Composite PK) | `CASCADE` | Identifies the upstream blocker; `CHECK (task_id <> depends_on_task_id)` prevents self-blocking loops. |
| `task_history.task_id` → `tasks.id` | `task_id` | Many-to-One | `CASCADE` | Captures chronological status transitions (`old_status` → `new_status`). |
| `task_history.changed_by` → `users.id` | `changed_by` | Many-to-One | `RESTRICT` | Records which user initiated each workflow state transition. |
| `ai_recommendations.task_id` → `tasks.id` | `task_id` | Many-to-One | `CASCADE` | Stores versioned AI priority predictions (`score` in `[0, 1]`), explanations, and manager overrides. |
| `audit_logs.user_id` → `users.id` | `user_id` | Many-to-One (nullable) | `SET NULL` | Maintains compliance/security audit trails across `entity_type` and `entity_id` even if a user reference is cleared. |

---

## Key Constraints & Indexing Strategy

- **Domain & Scale Constraints:**
  - `users.role` ∈ `{'admin', 'manager', 'employee'}`
  - `projects.status` ∈ `{'planned', 'active', 'on_hold', 'completed', 'archived'}`, with `end_date >= start_date`
  - `tasks.status` ∈ `{'todo', 'in_progress', 'in_review', 'blocked', 'done'}`, `tasks.priority` ∈ `{'low', 'medium', 'high', 'critical'}`, `complexity` and `business_impact` ∈ `[1, 5]`, `estimated_hours > 0`, and `due_date >= start_date`
  - `ai_recommendations.score` ∈ `[0.0000, 1.0000]`, `manager_action` ∈ `{'accepted', 'overridden', 'dismissed'}`
- **Filter & Join Indexes:**
  - `tasks`: indexes on `project_id`, `assignee_id`, `status`, `due_date`, and composite `(project_id, status)` for dashboard counts and overdue employee queries.
  - Supporting indexes on foreign keys and audit lookups: `teams(manager_id)`, `team_members(user_id)`, `projects(owner_id)`, `projects(status)`, `task_dependencies(depends_on_task_id)`, `task_history(task_id)`, `ai_recommendations(task_id)`, `audit_logs(user_id)`, and `audit_logs(entity_type, entity_id)`.
