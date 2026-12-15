"""FastAPI AI Task Prioritization Microservice (Stage 5 / Session 10)."""

from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException
import joblib
import pandas as pd
from pydantic import BaseModel, Field

from app.baseline_rules import OVERLOAD_THRESHOLD_PCT, WEIGHTS, normalize_features

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = AI_SERVICE_ROOT / "models" / "priority_model.joblib"
METADATA_PATH = AI_SERVICE_ROOT / "models" / "priority_model_metadata.json"

DATA_DISCLAIMER = (
    "Generated using a synthetic-data prototype model; for managerial decision support only"
)
MODEL_VERSION_TAG = "gb-synthetic-v1.0"

_model_state: Dict[str, Any] = {
    "bundle": None,
    "metadata": None,
}


def load_model_artifacts() -> None:
    """Load serialized scikit-learn pipeline and metadata JSON cleanly."""
    if not MODEL_PATH.exists():
        raise RuntimeError(f"Trained model artifact missing at {MODEL_PATH}")
    _model_state["bundle"] = joblib.load(MODEL_PATH)
    if METADATA_PATH.exists():
        with open(METADATA_PATH, "r", encoding="utf-8") as fh:
            _model_state["metadata"] = json.load(fh)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_model_artifacts()
    yield


app = FastAPI(
    title="Enterprise PM AI Service",
    version="1.0.0",
    description="Synthetic-data task prioritization inference service.",
    lifespan=lifespan,
)


class TaskPredictRequest(BaseModel):
    days_until_deadline: int = Field(..., ge=-365, le=3650)
    business_impact: int = Field(..., ge=1, le=5)
    dependency_count: int = Field(..., ge=0, le=100)
    complexity: int = Field(..., ge=1, le=5)
    estimated_hours: float = Field(..., gt=0.0, le=1000.0)
    employee_current_load_pct: float = Field(..., ge=0.0, le=200.0)
    employee_past_ontime_rate: float = Field(..., ge=0.0, le=1.0)


class WorkloadWarning(BaseModel):
    active: bool
    employee_current_load_pct: float
    message: Optional[str] = None


class TaskPredictResponse(BaseModel):
    priority: str
    score: float
    model_version: str
    top_contributing_factors: List[str]
    workload_warning: WorkloadWarning
    human_review_recommended: bool
    data_disclaimer: str


def _build_plain_english_factors(payload: TaskPredictRequest) -> List[str]:
    """Generate ranked plain-English explanations matching the task inputs."""
    raw = payload.model_dump()
    norm = normalize_features(raw)

    candidates: List[tuple] = []

    if payload.days_until_deadline < 0:
        deadline_msg = (
            f"Task is {abs(payload.days_until_deadline)} day(s) overdue "
            "(high deadline urgency)"
        )
    elif payload.days_until_deadline <= 3:
        deadline_msg = (
            f"Deadline is imminent ({payload.days_until_deadline} day(s) remaining)"
        )
    elif payload.days_until_deadline <= 10:
        deadline_msg = f"Upcoming deadline in {payload.days_until_deadline} days"
    else:
        deadline_msg = (
            f"Extended deadline window ({payload.days_until_deadline} days remaining)"
        )
    candidates.append((WEIGHTS["urgency"] * norm["urgency"] + 0.05, deadline_msg))

    if payload.business_impact >= 4:
        impact_msg = f"High business impact rating ({payload.business_impact}/5)"
    elif payload.business_impact == 3:
        impact_msg = f"Moderate business impact rating ({payload.business_impact}/5)"
    else:
        impact_msg = f"Lower business impact rating ({payload.business_impact}/5)"
    candidates.append((WEIGHTS["business_impact"] * norm["business_impact"] + 0.04, impact_msg))

    if payload.dependency_count >= 3:
        dep_msg = (
            f"High dependency chain ({payload.dependency_count} linked prerequisite tasks)"
        )
    elif payload.dependency_count > 0:
        dep_msg = f"Linked to {payload.dependency_count} prerequisite task(s)"
    else:
        dep_msg = "No prerequisite task dependencies (0 linked)"
    candidates.append((WEIGHTS["dependencies"] * norm["dependencies"] + 0.02, dep_msg))

    if payload.complexity >= 4 or payload.estimated_hours >= 20.0:
        effort_msg = (
            f"Substantial scope (complexity {payload.complexity}/5, "
            f"{payload.estimated_hours:.1f}h estimated)"
        )
    else:
        effort_msg = (
            f"Manageable effort (complexity {payload.complexity}/5, "
            f"{payload.estimated_hours:.1f}h estimated)"
        )
    candidates.append((WEIGHTS["complexity_effort"] * norm["complexity_effort"], effort_msg))

    if payload.employee_current_load_pct >= OVERLOAD_THRESHOLD_PCT:
        load_msg = (
            f"Assignee workload is {payload.employee_current_load_pct:.1f}% "
            f"(>= {OVERLOAD_THRESHOLD_PCT:.0f}% threshold; capacity risk flagged without deprioritizing)"
        )
        candidates.append((WEIGHTS["capacity_risk_flag"] * norm["capacity_risk_flag"] + 0.15, load_msg))

    candidates.sort(key=lambda item: item[0], reverse=True)
    return [msg for _, msg in candidates[:4]]


@app.get("/health")
def health_check() -> Dict[str, str]:
    """Return service health and active model status."""
    mode = (
        MODEL_VERSION_TAG
        if _model_state["bundle"] is not None
        else os.getenv("AI_MODE", "rule-baseline-pending")
    )
    return {
        "status": "ok",
        "service": "ai-service",
        "mode": mode,
    }


@app.post("/predict", response_model=TaskPredictResponse)
def predict_priority(payload: TaskPredictRequest) -> TaskPredictResponse:
    """Predict task priority with confidence score, plain-English drivers, and review flags."""
    if _model_state["bundle"] is None:
        try:
            load_model_artifacts()
        except Exception as exc:
            raise HTTPException(status_code=503, detail=f"Model unavailable: {exc}") from exc

    bundle = _model_state["bundle"]
    pipeline = bundle["pipeline"]
    feature_columns: List[str] = bundle["feature_columns"]
    class_labels: List[str] = list(pipeline.classes_)

    row_dict = payload.model_dump()
    features_df = pd.DataFrame([[row_dict[col] for col in feature_columns]], columns=feature_columns)

    predicted_priority = str(pipeline.predict(features_df)[0])
    probs = pipeline.predict_proba(features_df)[0]
    pred_idx = class_labels.index(predicted_priority)
    confidence_score = round(max(0.0, min(1.0, float(probs[pred_idx]))), 4)

    overload_active = payload.employee_current_load_pct >= OVERLOAD_THRESHOLD_PCT
    workload_warning = WorkloadWarning(
        active=overload_active,
        employee_current_load_pct=round(float(payload.employee_current_load_pct), 1),
        message=(
            f"Assignee current workload is {payload.employee_current_load_pct:.1f}% (>= 85%). "
            "Review capacity or rebalance rather than lowering task priority."
            if overload_active
            else None
        ),
    )

    human_review_recommended = bool(confidence_score < 0.55 or overload_active)

    return TaskPredictResponse(
        priority=predicted_priority,
        score=confidence_score,
        model_version=MODEL_VERSION_TAG,
        top_contributing_factors=_build_plain_english_factors(payload),
        workload_warning=workload_warning,
        human_review_recommended=human_review_recommended,
        data_disclaimer=DATA_DISCLAIMER,
    )
