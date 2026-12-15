-- Sample Enterprise Seed Data (Session 3)
-- 1 Admin, 2 Managers, 6 Employees across 2 Teams, 3 Projects (1 empty), 15 Tasks, dependencies, and task_history.
-- Uses clearly labeled synthetic placeholder password hashes and relative dates.

BEGIN;

-- 1. Users (1 Admin, 2 Managers, 6 Employees)
-- Demo passwords (hashed with bcryptjs cost=10 for local/mentor testing):
--   Admin:    Admin@123
--   Managers: Manager@123
--   Employee: Employee@123
INSERT INTO users (name, email, password_hash, role, active) VALUES
    ('Aarav Mehta', 'admin@enterprisepm.local', '$2b$10$P5O2onzl1ruEgNeCkHjpmu7M9bdGNCGn2dVP06gacRUurYq55.Bsm', 'admin', TRUE),
    ('Priya Nair', 'priya.manager@enterprisepm.local', '$2b$10$PP4AnKmjsq1wZ.GxIabqOOzH9vkxe5lTymlwTjU2edgjKYUIa8bTC', 'manager', TRUE),
    ('Rohan Kapoor', 'rohan.manager@enterprisepm.local', '$2b$10$PP4AnKmjsq1wZ.GxIabqOOzH9vkxe5lTymlwTjU2edgjKYUIa8bTC', 'manager', TRUE),
    ('Ananya Sharma', 'ananya.dev@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE),
    ('Vikram Patel', 'vikram.dev@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE),
    ('Meera Iyer', 'meera.dev@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE),
    ('Kabir Verma', 'kabir.ml@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE),
    ('Sneha Rao', 'sneha.ml@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE),
    ('Dev Joshi', 'dev.qa@enterprisepm.local', '$2b$10$wqBC286lZIz7OgKOQUIJbuh8b7YOqY3ROJW35dutfXSn4U33TA8KC', 'employee', TRUE);

-- 2. Teams (2 Teams)
INSERT INTO teams (name, manager_id) VALUES
    ('Core Platform Engineering', (SELECT id FROM users WHERE email = 'priya.manager@enterprisepm.local')),
    ('AI & Data Systems', (SELECT id FROM users WHERE email = 'rohan.manager@enterprisepm.local'));

-- 3. Team Members (3 Employees per Team)
INSERT INTO team_members (team_id, user_id) VALUES
    (
        (SELECT id FROM teams WHERE name = 'Core Platform Engineering'),
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local')
    ),
    (
        (SELECT id FROM teams WHERE name = 'Core Platform Engineering'),
        (SELECT id FROM users WHERE email = 'vikram.dev@enterprisepm.local')
    ),
    (
        (SELECT id FROM teams WHERE name = 'Core Platform Engineering'),
        (SELECT id FROM users WHERE email = 'meera.dev@enterprisepm.local')
    ),
    (
        (SELECT id FROM teams WHERE name = 'AI & Data Systems'),
        (SELECT id FROM users WHERE email = 'kabir.ml@enterprisepm.local')
    ),
    (
        (SELECT id FROM teams WHERE name = 'AI & Data Systems'),
        (SELECT id FROM users WHERE email = 'sneha.ml@enterprisepm.local')
    ),
    (
        (SELECT id FROM teams WHERE name = 'AI & Data Systems'),
        (SELECT id FROM users WHERE email = 'dev.qa@enterprisepm.local')
    );

-- 4. Projects (3 Projects, including 1 empty project with 0 tasks)
INSERT INTO projects (name, description, start_date, end_date, status, owner_id) VALUES
    (
        'Core Platform Modernization',
        'Stabilize database infrastructure, middleware observability, and gateway throughput.',
        CURRENT_DATE - 30,
        CURRENT_DATE + 45,
        'active',
        (SELECT id FROM users WHERE email = 'priya.manager@enterprisepm.local')
    ),
    (
        'AI Prioritization Rollout',
        'Prepare synthetic task features, rule-based baseline, and model scoring endpoints.',
        CURRENT_DATE - 20,
        CURRENT_DATE + 60,
        'active',
        (SELECT id FROM users WHERE email = 'rohan.manager@enterprisepm.local')
    ),
    (
        'Q1 Compliance Readiness',
        'Upcoming governance and audit workflow rollout (intentionally empty for dashboard edge-case testing).',
        CURRENT_DATE + 15,
        CURRENT_DATE + 90,
        'planned',
        (SELECT id FROM users WHERE email = 'admin@enterprisepm.local')
    );

-- 5. Tasks (15 Tasks across Projects 1 and 2; Project 3 remains empty)
INSERT INTO tasks (
    project_id, title, description, assignee_id, status,
    complexity, estimated_hours, business_impact, start_date, due_date, priority
) VALUES
    -- Project 1: Core Platform Modernization (8 tasks)
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Provision PostgreSQL connection pooler',
        'Configure PgBouncer connection limits and pool timeouts for staging.',
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'done', 3, 8.00, 4, CURRENT_DATE - 25, CURRENT_DATE - 15, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Migrate legacy reporting schema',
        'Normalize legacy task analytics views onto partitioned reporting tables.',
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'in_progress', 5, 24.00, 5, CURRENT_DATE - 18, CURRENT_DATE - 3, 'critical'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Refactor project audit middleware',
        'Standardize structured audit action names across core project endpoints.',
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'todo', 4, 14.00, 4, CURRENT_DATE - 10, CURRENT_DATE - 1, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Implement zero-downtime service health checks',
        'Verify readiness probes across backend and inference containers.',
        (SELECT id FROM users WHERE email = 'vikram.dev@enterprisepm.local'),
        'done', 2, 6.00, 3, CURRENT_DATE - 20, CURRENT_DATE - 10, 'medium'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Resolve distributed lock contention blocker',
        'Eliminate deadlock risk during concurrent task status updates.',
        (SELECT id FROM users WHERE email = 'vikram.dev@enterprisepm.local'),
        'blocked', 5, 20.00, 5, CURRENT_DATE - 12, CURRENT_DATE - 2, 'critical'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Upgrade API rate-limiting gateway',
        'Enforce per-tenant burst thresholds after lock contention fix lands.',
        (SELECT id FROM users WHERE email = 'meera.dev@enterprisepm.local'),
        'blocked', 4, 16.00, 4, CURRENT_DATE - 8, CURRENT_DATE + 4, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Optimize read-replica query plans',
        'Tune composite indexes on project status and due-date filter queries.',
        (SELECT id FROM users WHERE email = 'meera.dev@enterprisepm.local'),
        'in_review', 4, 12.00, 4, CURRENT_DATE - 9, CURRENT_DATE + 5, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'Core Platform Modernization'),
        'Document disaster recovery runbook',
        'Capture backup restore steps once legacy reporting migration completes.',
        (SELECT id FROM users WHERE email = 'vikram.dev@enterprisepm.local'),
        'todo', 2, 5.00, 3, CURRENT_DATE, CURRENT_DATE + 14, 'low'
    ),

    -- Project 2: AI Prioritization Rollout (7 tasks)
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Define synthetic task feature taxonomy',
        'Specify complexity, business impact, deadline slack, and dependency count features.',
        (SELECT id FROM users WHERE email = 'kabir.ml@enterprisepm.local'),
        'done', 3, 10.00, 5, CURRENT_DATE - 18, CURRENT_DATE - 10, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Build deterministic rule-baseline scorer',
        'Implement transparent weighted urgency baseline before ML training.',
        (SELECT id FROM users WHERE email = 'kabir.ml@enterprisepm.local'),
        'in_progress', 5, 18.00, 5, CURRENT_DATE - 14, CURRENT_DATE - 4, 'critical'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Validate imbalanced priority class weights',
        'Evaluate precision/recall on critical tasks using synthetic validation split.',
        (SELECT id FROM users WHERE email = 'sneha.ml@enterprisepm.local'),
        'blocked', 5, 22.00, 5, CURRENT_DATE - 10, CURRENT_DATE + 3, 'critical'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Generate synthetic backlog benchmark set',
        'Create 500 clearly labeled synthetic tasks covering deadline and blocker scenarios.',
        (SELECT id FROM users WHERE email = 'sneha.ml@enterprisepm.local'),
        'in_review', 3, 12.00, 4, CURRENT_DATE - 12, CURRENT_DATE - 1, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Create priority explanation payload contract',
        'Align backend fallback JSON schema with AI recommendation reason codes.',
        (SELECT id FROM users WHERE email = 'dev.qa@enterprisepm.local'),
        'todo', 3, 8.00, 4, CURRENT_DATE - 5, CURRENT_DATE + 7, 'medium'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Build regression harness for SLA deadlines',
        'Test end-to-end overdue prioritization scenarios once locking fix resolves.',
        (SELECT id FROM users WHERE email = 'dev.qa@enterprisepm.local'),
        'in_progress', 4, 15.00, 4, CURRENT_DATE - 6, CURRENT_DATE + 6, 'high'
    ),
    (
        (SELECT id FROM projects WHERE name = 'AI Prioritization Rollout'),
        'Prepare UI priority badge accessibility spec',
        'Document non-color text indicators and contrast ratios for priority tiers.',
        (SELECT id FROM users WHERE email = 'dev.qa@enterprisepm.local'),
        'todo', 1, 4.00, 2, CURRENT_DATE + 1, CURRENT_DATE + 12, 'low'
    );

-- 6. Task Dependencies (5 active blockers + 1 completed dependency)
INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES
    (
        (SELECT id FROM tasks WHERE title = 'Upgrade API rate-limiting gateway'),
        (SELECT id FROM tasks WHERE title = 'Resolve distributed lock contention blocker')
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Document disaster recovery runbook'),
        (SELECT id FROM tasks WHERE title = 'Migrate legacy reporting schema')
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Build deterministic rule-baseline scorer'),
        (SELECT id FROM tasks WHERE title = 'Define synthetic task feature taxonomy')
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Validate imbalanced priority class weights'),
        (SELECT id FROM tasks WHERE title = 'Build deterministic rule-baseline scorer')
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Create priority explanation payload contract'),
        (SELECT id FROM tasks WHERE title = 'Build deterministic rule-baseline scorer')
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Build regression harness for SLA deadlines'),
        (SELECT id FROM tasks WHERE title = 'Resolve distributed lock contention blocker')
    );

-- 7. Initial Task History Records
INSERT INTO task_history (task_id, changed_by, old_status, new_status, changed_at) VALUES
    (
        (SELECT id FROM tasks WHERE title = 'Provision PostgreSQL connection pooler'),
        (SELECT id FROM users WHERE email = 'priya.manager@enterprisepm.local'),
        NULL, 'todo', NOW() - INTERVAL '25 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Provision PostgreSQL connection pooler'),
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'todo', 'in_progress', NOW() - INTERVAL '22 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Provision PostgreSQL connection pooler'),
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'in_progress', 'done', NOW() - INTERVAL '16 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Migrate legacy reporting schema'),
        (SELECT id FROM users WHERE email = 'priya.manager@enterprisepm.local'),
        NULL, 'todo', NOW() - INTERVAL '18 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Migrate legacy reporting schema'),
        (SELECT id FROM users WHERE email = 'ananya.dev@enterprisepm.local'),
        'todo', 'in_progress', NOW() - INTERVAL '14 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Resolve distributed lock contention blocker'),
        (SELECT id FROM users WHERE email = 'vikram.dev@enterprisepm.local'),
        'in_progress', 'blocked', NOW() - INTERVAL '6 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Define synthetic task feature taxonomy'),
        (SELECT id FROM users WHERE email = 'kabir.ml@enterprisepm.local'),
        'in_review', 'done', NOW() - INTERVAL '11 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Build deterministic rule-baseline scorer'),
        (SELECT id FROM users WHERE email = 'kabir.ml@enterprisepm.local'),
        'todo', 'in_progress', NOW() - INTERVAL '10 days'
    ),
    (
        (SELECT id FROM tasks WHERE title = 'Generate synthetic backlog benchmark set'),
        (SELECT id FROM users WHERE email = 'sneha.ml@enterprisepm.local'),
        'in_progress', 'in_review', NOW() - INTERVAL '3 days'
    );

COMMIT;
