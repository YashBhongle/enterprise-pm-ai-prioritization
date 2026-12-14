# Architecture Responsibilities

This document defines the strict separation of concerns across the four components of the **Enterprise Project Management System with AI-Based Task Prioritization**.

## Communication Boundaries

```text
[ Frontend (:5173) ] ──HTTP/JSON──▶ [ Backend API (:4000) ] ──SQL──▶ [ PostgreSQL ]
                                           │
                                           └──HTTP/JSON──▶ [ AI Service (:8000) ]
```

- The **Frontend** communicates **only** with the **Backend**. It never connects directly to PostgreSQL or the AI Service.
- The **Backend** owns all client-facing API contracts, authentication, business rules, database persistence, and AI Service calls.

---

## Component Responsibilities

### 1. Frontend (`/frontend` — React + TypeScript + Vite)
- Render the user interface, dashboards, task boards, and priority score/explanation views.
- Manage client-side UI state, routing, and user input validation.
- Attach authentication tokens (when implemented in Milestone 3) and call Backend REST endpoints over HTTP/JSON.
- Present clear loading, empty, and degraded/error states when backend or AI prioritization data is unavailable.

### 2. Backend (`/backend` — Node.js + Express)
- Act as the single API gateway and business-logic orchestrator for all client requests.
- Handle authentication (JWT), role-based access control (RBAC), request validation, and error handling.
- Execute CRUD operations and transactions against PostgreSQL.
- Call the AI Service (`/ai-service`) for task prioritization recommendations, persist or enrich results, and fall back gracefully if the AI Service is unreachable.

### 3. PostgreSQL Database
- Serve as the single authoritative system of record for users, roles, projects, tasks, dependencies, and priority audit logs.
- Enforce relational integrity (foreign keys, constraints, types) and ACID transactions.
- Provide indexed query performance for filtering, sorting, and reporting.
- Accept connections exclusively from the Backend service.

### 4. AI Service (`/ai-service` — Python + FastAPI + pandas + scikit-learn)
- Operate as a stateless scoring and inference microservice.
- Perform feature preprocessing (`pandas`), run the rule-based baseline and trained `scikit-learn` prioritization models, and return priority scores, tiers, and human-readable factor explanations.
- Train and evaluate models strictly on clearly labeled synthetic datasets (no production secrets or personal data).
- Remain decoupled from user authentication and primary database writes.
