# Project Task Board

**Project:** Enterprise Project Management System with AI-Based Task Prioritization  
**Structure:** 6 Qollabb Milestones mapped across 12 Sessions

## Milestone-to-Session Map

| Milestone | Title | Sessions | Status |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | Set Up Project Framework | Sessions 1 & 2 | Done |
| **Milestone 2** | Design Database Structure | Session 3 | Done |
| **Milestone 3** | Implement User Access Security | Sessions 4, 5, 6 & 7 | Done |
| **Milestone 4** | Prepare Data for AI | Sessions 8 & 9 | To Do |
| **Milestone 5** | Integrate AI Task Prioritization | Session 10 | To Do |
| **Milestone 6** | Test and Document System | Sessions 11 & 12 | To Do |

---

## Kanban Board

### To Do
- [ ] **Session 8 (Milestone 4 — Prepare Data for AI):** Generate clearly labeled synthetic project/task datasets and document schema, distributions, and labeling assumptions.
- [ ] **Session 9 (Milestone 4 — Prepare Data for AI):** Build `pandas` feature engineering pipeline, deterministic rule-based priority baseline, and data quality checks in `/ai-service`.
- [ ] **Session 10 (Milestone 5 — Integrate AI Task Prioritization):** Train/evaluate `scikit-learn` prioritization model, expose FastAPI scoring endpoints, and wire Backend orchestration with graceful fallback.
- [ ] **Session 11 (Milestone 6 — Test and Document System):** Run automated unit, API, and cross-service integration tests covering auth, persistence, and AI scoring fallback behavior.
- [ ] **Session 12 (Milestone 6 — Test and Document System):** Finalize system/API documentation, synthetic-data transparency notes, and Milestone 6 demo verification.

### In Progress
_No items currently in progress (Sessions 4–7 completed; Session 8 is next)._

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
