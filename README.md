# Enterprise Project Management System with AI-Based Task Prioritization

A full-stack project management platform combining structured project/task workflows with an AI-assisted task prioritization microservice, built incrementally across 6 milestones (12 sessions).

> **Synthetic Data Notice:** All ML datasets, experiments, model training, and prioritization benchmarks in `/ai-service` will use **clearly labeled synthetic data** generated specifically for coursework and evaluation—never real customer or proprietary enterprise data.

---

## Repository Structure

```text
.
├── frontend/      # React + TypeScript + Vite web application (port 5173)
├── backend/       # Node.js + Express API gateway & orchestrator (port 4000)
├── ai-service/    # Python + FastAPI + pandas + scikit-learn scoring service (port 8000)
├── docs/          # Kanban task board and architecture responsibility docs
├── .gitignore
└── README.md
```

---

## Prerequisites

Ensure the following tools are installed locally:
- **Node.js** (v18+ recommended; verified on v26.3.1) & **npm**
- **Python** (3.9.6+ supported; isolated via `venv`)
- **PostgreSQL** (`psql` / PostgreSQL server — connection configuration placeholder only in Milestone 1)
- **Git**

---

## Local Setup Instructions

### 1. Backend (`/backend`)
```bash
cd backend
cp .env.example .env
npm install
```

Environment variables in `backend/.env.example`:
- `PORT=4000` (port `4000` avoids macOS AirPlay Receiver collisions on port `5000`)
- `DATABASE_URL` (PostgreSQL connection placeholder for upcoming Milestone 2)
- `JWT_SECRET` (JWT signing secret placeholder for upcoming Milestone 3)
- `AI_SERVICE_URL=http://localhost:8000`
- `CORS_ORIGIN=http://localhost:5173`

### 2. AI Service (`/ai-service`)
```bash
cd ai-service
cp .env.example .env
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
```

### 3. Frontend (`/frontend`)
```bash
cd frontend
cp .env.example .env
npm install
```

Environment variables in `frontend/.env.example`:
- `VITE_API_BASE_URL=http://localhost:4000`

### 4. PostgreSQL (Placeholder Only in Milestone 1)
No database tables or migrations are created in Milestone 1. Keep `DATABASE_URL` configured in `backend/.env` as a placeholder until Session 3 (Milestone 2).

---

## Running Each Service Locally

Run each service in a separate terminal from the repository root:

1. **Start Backend** (`http://localhost:4000`):
   ```bash
   cd backend
   npm run dev
   ```
2. **Start AI Service** (`http://localhost:8000`):
   ```bash
   cd ai-service
   source .venv/bin/activate
   uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
   ```
3. **Start Frontend** (`http://localhost:5173`):
   ```bash
   cd frontend
   npm run dev
   ```

---

## Health-Check Verification

Verify each service responds cleanly:

- **Backend:**
  ```bash
  curl http://127.0.0.1:4000/api/health
  # {"status":"ok","service":"backend"}
  ```
- **AI Service:**
  ```bash
  curl http://127.0.0.1:8000/health
  # {"status":"ok","service":"ai-service","mode":"rule-baseline-pending"}
  ```
- **Frontend:** Open `http://localhost:5173` in a browser to see **"Enterprise PM System — Setup Verified"** and the live backend health check status.

---

## Project Documentation
- [Task Board (6 Milestones / 12 Sessions)](docs/TASK_BOARD.md)
- [Architecture Responsibilities](docs/ARCHITECTURE_RESPONSIBILITIES.md)
