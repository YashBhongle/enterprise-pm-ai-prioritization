# Enterprise Project Management System with AI-Based Task Prioritization

A full-stack, role-based enterprise project management platform integrated with a Python ML task prioritization microservice and deterministic rule-based fallback, delivered across 6 milestones (12 sessions).

> **Synthetic Data Notice:** All ML datasets, experiments, model training (`ai-service/models/priority_model.joblib`), and prioritization benchmarks in `/ai-service` use **clearly labeled synthetic data** (`SYNTHETIC_DATA` in [synthetic_tasks.csv](ai-service/data/synthetic_tasks.csv))—not real customer or historical Pinsout records. AI predictions carry a visible disclaimer and serve strictly for managerial decision support with human override controls.

---

## System Architecture

```text
+-----------------------------------+
|  Frontend (React + TS + Vite)     |  Port 5173
|  Login, Projects/Tasks, Teams,    |
|  Timeline, Reports, AI Panel      |
+-----------------+-----------------+
                  | HTTP/JSON (Bearer JWT + x-request-id)
                  v
+-----------------------------------+       SQL ($1, $2 params)       +------------------------+
|  Backend API (Node.js + Express)  +-------------------------------> | PostgreSQL 15–18       |
|  Auth/RBAC, Validation, Reports,  |                                 | 9 Relational Tables +  |
|  JSON Logging, 3s AI Fallback     |                                 | Indexes & Audit Logs   |
+-----------------+-----------------+                                 +------------------------+
                  | HTTP POST /predict (3s timeout)
                  | (Falls back to rule-fallback-v1.0 on timeout/error)
                  v
+-----------------------------------+
|  AI Service (Python + FastAPI)    |  Port 8000
|  Gradient Boosting + Rule Policy  |
|  Plain-English Factors & Warnings |
+-----------------------------------+
```

- The **Frontend** communicates exclusively with the **Backend** (`VITE_API_BASE_URL`).
- The **Backend** enforces RBAC, project/team scoping, input validation, PostgreSQL persistence, structured JSON logging (`x-request-id` + secret redaction), and 3-second AI timeout fallback.

---

## Repository Structure

```text
.
├── frontend/              # React + TypeScript + Vite web app + Dockerfile + nginx.conf
├── backend/               # Node.js + Express API, SQL schema/seed/queries, 20-point test suite
├── ai-service/            # Python FastAPI service, synthetic data generator, baseline & ML pipeline
├── scripts/               # PostgreSQL pg_dump/psql backup & restore scripts
├── docs/                  # Architecture, ER diagram, RBAC matrix, API docs, eval report, test & backup proofs
├── docker-compose.yml     # Multi-container local stack definition
├── render.yaml            # Render Blueprint for Backend & AI Service
└── README.md
```

---

## Prerequisites

- **Node.js** `v18+` (verified on `v26.3.1`) & **npm**
- **Python** `3.9.6+` (`venv`)
- **PostgreSQL** `15–18` (`psql`, `pg_dump`, `createdb`, `dropdb` — verified on `18.4`)
- **Git** (plus optional **Docker / Docker Compose** for containerized runs)

---

## Environment Variables

| Service | File Template | Variable | Purpose / Example |
| :--- | :--- | :--- | :--- |
| **Backend** | `backend/.env.example` | `PORT` | Backend HTTP port (`4000`) |
| **Backend** | `backend/.env.example` | `DATABASE_URL` | PostgreSQL DSN (local or Neon `?sslmode=require`) |
| **Backend** | `backend/.env.example` | `JWT_SECRET` | Secret key for signing 8h JWTs |
| **Backend** | `backend/.env.example` | `AI_SERVICE_URL` | Python AI service base URL (`http://127.0.0.1:8000`) |
| **Backend** | `backend/.env.example` | `CORS_ORIGIN` | Allowed frontend origin (`http://localhost:5173`) |
| **AI Service** | `ai-service/.env.example` | `PORT` | FastAPI port (`8000`) |
| **AI Service** | `ai-service/.env.example` | `AI_MODE` | Active mode label (`gb-synthetic-v1.0`) |
| **AI Service** | `ai-service/.env.example` | `LOG_LEVEL` | Uvicorn log level (`info`) |
| **Frontend** | `frontend/.env.example` | `VITE_API_BASE_URL` | Backend API URL (`http://localhost:4000`) |

---

## Local Setup & Startup

### 1. Database Setup (PostgreSQL)
```bash
createdb enterprise_pm
psql -d enterprise_pm -v ON_ERROR_STOP=1 -f backend/database/schema.sql
psql -d enterprise_pm -v ON_ERROR_STOP=1 -f backend/database/seed.sql
```

### 2. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
# Edit DATABASE_URL in backend/.env to match your local PostgreSQL role/database
npm install
npm run dev
```

### 3. AI Service (`/ai-service`)
```bash
cd ai-service
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 4. Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173` and use the demo credentials displayed on the Login screen (`Admin@123`, `Manager@123`, `Employee@123` — coursework demo accounts only).

---

## Verification & Testing Commands

```bash
# 1. Stage 2 SQL verification queries
psql -d enterprise_pm -v ON_ERROR_STOP=1 -f backend/database/test_queries.sql

# 2. Stage 4 synthetic data & ML model evaluation (reproducible seed=42)
ai-service/.venv/bin/python ai-service/scripts/generate_dataset.py
ai-service/.venv/bin/python ai-service/scripts/train_evaluate.py

# 3. Stage 6 automated 20-point full-stack verification suite
npm --prefix backend run test:verify

# 4. Frontend TypeScript & production build check
npm --prefix frontend run build
```

---

## Backup & Restore Commands

```bash
# Create timestamped SQL backup in ./backups/ (gitignored)
./scripts/backup_db.sh

# Restore into target database and verify 9-table row counts
./scripts/restore_db.sh backups/enterprise_pm_YYYYMMDD_HHMMSS.sql enterprise_pm
```
See [docs/BACKUP_AND_RECOVERY.md](docs/BACKUP_AND_RECOVERY.md) for verified restore drill logs.

---

## Deployment Architecture (Cloud & Containers)

### Option A: Cloud Deployment (Neon + Render + Cloudflare Pages / Vercel)
1. **Database (Neon):** Create a Neon PostgreSQL project, copy the pooled connection string (`?sslmode=require`), and run `backend/database/schema.sql` and `seed.sql` via `psql "$DATABASE_URL"`.
2. **Backend & AI Service (Render):** Deploy using the root [render.yaml](render.yaml) Blueprint:
   - `enterprise-pm-ai-service` (Python `3.9`, `/ai-service`, health check `/health`).
   - `enterprise-pm-backend` (Node.js, `/backend`, health check `/api/health`, setting `DATABASE_URL`, generated `JWT_SECRET`, `AI_SERVICE_URL`, and `CORS_ORIGIN`).
3. **Frontend (Cloudflare Pages or Vercel):** Connect `/frontend`, set build command `npm run build`, output directory `dist`, and environment variable `VITE_API_BASE_URL` pointing to your Render backend URL.

### Option B: Docker Compose
```bash
docker compose up --build
```
*(Starts `postgres`, `ai-service`, `backend`, and `frontend` with health checks and automatic schema/seed initialization.)*

---

## Synthetic Data & Model Limitations

- The ML prioritization model (`Gradient Boosting`, `gb-synthetic-v1.0`) was trained strictly on `2,000` synthetic records (`synthetic_tasks.csv`) rather than real enterprise sprint history.
- Numerical features exclude qualitative ticket text, external client escalations, and real-time calendar availability.
- Overloaded assignees (`employee_current_load_pct >= 85%`) and low-confidence predictions (`score < 0.55`) trigger explicit manager-review flags rather than automated task deprioritization.

---

## Project Documentation
- [Task Board (12/12 Sessions)](docs/TASK_BOARD.md)
- [Architecture Responsibilities](docs/ARCHITECTURE_RESPONSIBILITIES.md)
- [Entity-Relationship Diagram](docs/ER_DIAGRAM.md)
- [Role & Permission Matrix](docs/ROLE_PERMISSION_MATRIX.md)
- [REST API Documentation](docs/API_DOCUMENTATION.md)
- [Dataset Dictionary (Synthetic)](docs/DATASET_DICTIONARY.md)
- [Model Evaluation Report](docs/MODEL_EVALUATION_REPORT.md)
- [20-Point Verification Report](docs/TEST_REPORT.md)
- [Backup & Recovery Guide](docs/BACKUP_AND_RECOVERY.md)
