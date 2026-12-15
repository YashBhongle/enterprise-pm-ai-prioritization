# Project Task Board

**Project:** Enterprise Project Management System with AI-Based Task Prioritization  
**Structure:** 6 Qollabb Milestones mapped across 12 Sessions (**12 / 12 Complete**)

## Milestone-to-Session Map

| Milestone | Title | Sessions | Status |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | Set Up Project Framework | Sessions 1 & 2 | Done |
| **Milestone 2** | Design Database Structure | Session 3 | Done |
| **Milestone 3** | Implement User Access Security | Sessions 4, 5, 6 & 7 | Done |
| **Milestone 4** | Prepare Data for AI | Sessions 8 & 9 | Done |
| **Milestone 5** | Integrate AI Task Prioritization | Session 10 | Done |
| **Milestone 6** | Test and Document System | Sessions 11 & 12 | Done |

---

## Kanban Board

### To Do
_All 12 sessions completed across Milestones 1–6._

### In Progress
_No items in progress._

### Review
_No items awaiting review._

### Done
- [x] **Session 1 (Milestone 1 — Set Up Project Framework):** Problem framing, scope definition, and 4-layer architecture planning.
- [x] **Session 2 (Milestone 1 — Set Up Project Framework):** Create `/frontend`, `/backend`, `/ai-service`, and `/docs` scaffold; configure `.gitignore`; implement minimal health checks; document setup and responsibilities; initialize Git and verify all 3 services locally.
- [x] **Session 3 (Milestone 2 — Design Database Structure):** Design 9-table PostgreSQL `schema.sql` with constraints and indexes, create realistic `seed.sql` and `test_queries.sql`, document Mermaid `ER_DIAGRAM.md`, and verify execution on local PostgreSQL 18.4.
- [x] **Session 4 (Milestone 3 — Implement User Access Security):** Implement `bcryptjs` password hashing, JWT login/logout/`me` endpoints, and demo credential seed updates.
- [x] **Session 5 (Milestone 3 — Implement User Access Security):** Enforce RBAC roles (`admin`, `manager`, `employee`) and project/team access scoping middleware (`403` enforcement) documented in `/docs/ROLE_PERMISSION_MATRIX.md`.
- [x] **Session 6 (Milestone 3 — Implement User Access Security):** Build validated PostgreSQL-backed REST APIs (`/api/projects`, `/api/tasks`, `/api/teams`, `/api/users`, `/api/reports/summary`) with `task_history` and `audit_logs` tracking documented in `/docs/API_DOCUMENTATION.md`.
- [x] **Session 7 (Milestone 3 — Implement User Access Security):** Implement React + TypeScript enterprise UI (Login with demo credentials, Projects & Tasks, Teams & Workload, Timeline & Dependencies, and Reporting Dashboard).
- [x] **Session 8 (Milestone 4 — Prepare Data for AI):** Generate `2,000` clearly labeled `SYNTHETIC_DATA` task records (`generate_dataset.py` → `synthetic_tasks.csv`) with zero target leakage and document all columns in `/docs/DATASET_DICTIONARY.md`.
- [x] **Session 9 (Milestone 4 — Prepare Data for AI):** Implement fairness-aware weighted rule baseline (`baseline_rules.py`), run leak-free stratified 70/15/15 comparison across 5 models (`train_evaluate.py`), export `priority_model.joblib` + metadata JSON, and publish `/docs/MODEL_EVALUATION_REPORT.md`.
- [x] **Session 10 (Milestone 5 — Integrate AI Task Prioritization):** Expose FastAPI `POST /predict` loading `priority_model.joblib`, wire Node.js `POST /api/ai/prioritize` (3s timeout + `rule-fallback-v1.0`) and `POST /api/ai/recommendations/:id/feedback`, build React AI Prioritization Panel with Accept/Reject/Override, verify live/fallback/403 flows, and update docs.
- [x] **Session 11 (Milestone 6 — Test and Document System):** Add structured JSON logging with `x-request-id` and secret redaction, audit parameterized SQL queries, implement and pass the 20-point automated verification suite (`/docs/TEST_REPORT.md`), and verify PostgreSQL `pg_dump`/`psql` backup & restore (`/docs/BACKUP_AND_RECOVERY.md`).
- [x] **Session 12 (Milestone 6 — Test and Document System):** Author `Dockerfile`s, `docker-compose.yml`, and `render.yaml` deployment configurations, finalize root `README.md` with architecture, env table, testing, backup/restore, and synthetic-data disclosures, and complete Milestone 6.
