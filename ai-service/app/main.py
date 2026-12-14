import os
from fastapi import FastAPI

app = FastAPI(
    title="Enterprise PM AI Service",
    version="0.1.0",
    description="Task prioritization inference service placeholder (Session 2 scaffold).",
)


@app.get("/health")
def health_check() -> dict[str, str]:
    """Return service health and current prioritization mode."""
    mode = os.getenv("AI_MODE", "rule-baseline-pending")
    return {
        "status": "ok",
        "service": "ai-service",
        "mode": mode,
    }
