-- Verification Queries for Session 3 (Standard PostgreSQL 15-18)

-- (a) List overdue tasks assigned to a specific employee
SELECT
    t.id AS task_id,
    t.title,
    p.name AS project_name,
    u.name AS assignee_name,
    u.email AS assignee_email,
    t.status,
    t.priority,
    t.complexity,
    t.due_date,
    (CURRENT_DATE - t.due_date) AS days_overdue
FROM tasks t
JOIN users u ON u.id = t.assignee_id
JOIN projects p ON p.id = t.project_id
WHERE u.email = 'ananya.dev@enterprisepm.local'
  AND t.due_date < CURRENT_DATE
  AND t.status <> 'done'
ORDER BY t.due_date ASC, t.id ASC;

-- (b) Count tasks grouped by project and status (includes empty projects via LEFT JOIN)
SELECT
    p.id AS project_id,
    p.name AS project_name,
    p.status AS project_status,
    COALESCE(t.status, 'no_tasks') AS task_status,
    COUNT(t.id) AS task_count
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id, p.name, p.status, t.status
ORDER BY p.id ASC, task_status ASC;

-- (c) List tasks with active dependencies (upstream blocker task is not 'done')
SELECT
    t.id AS task_id,
    t.title AS task_title,
    t.status AS task_status,
    p.name AS project_name,
    blocker.id AS blocker_task_id,
    blocker.title AS blocker_title,
    blocker.status AS blocker_status
FROM task_dependencies td
JOIN tasks t ON t.id = td.task_id
JOIN projects p ON p.id = t.project_id
JOIN tasks blocker ON blocker.id = td.depends_on_task_id
WHERE blocker.status <> 'done'
  AND t.status <> 'done'
ORDER BY t.id ASC, blocker.id ASC;
