# Synthetic Task Prioritization Dataset Dictionary

> **SYNTHETIC DATA NOTICE:** The dataset at [synthetic_tasks.csv](../ai-service/data/synthetic_tasks.csv) (`2,000` records, `data_source = "SYNTHETIC_DATA"`) is **100% synthetic data** generated reproducibly by [generate_dataset.py](../ai-service/scripts/generate_dataset.py) (`RANDOM_SEED = 42`). It does **not** represent historical Pinsout records or live enterprise employee data.

---

## 1. Schema & Observed Statistics (`n = 2,000`)

| Column | Role | Type & Range | Observed Mean ± Std | Description |
| :--- | :--- | :--- | :--- | :--- |
| `task_id` | Metadata (non-feature) | `string` (`SYNTH-0001`–`SYNTH-2000`) | — | Deterministic synthetic task identifier; excluded from model inputs. |
| `data_source` | Metadata (non-feature) | `string` (`"SYNTHETIC_DATA"`) | — | Explicit provenance marker preventing confusion with production data; excluded from model inputs. |
| `days_until_deadline` | Input feature | `int` (`-7` to `45`) | `13.73 ± 13.91` | Calendar days until due date; negative values denote overdue tasks. Drawn across overdue (`14%`), imminent (`22%`), near-term (`34%`), and backlog (`30%`) regimes. |
| `business_impact` | Input feature | `int` (`1` to `5`) | `3.08 ± 1.24` | Strategic/customer impact rating (`1 = minimal`, `5 = mission-critical`). |
| `dependency_count` | Input feature | `int` (`0` to `5`) | `1.49 ± 1.38` | Number of upstream/downstream dependency links associated with the task. |
| `complexity` | Input feature | `int` (`1` to `5`) | `3.03 ± 1.25` | Technical implementation complexity scale (`1 = trivial`, `5 = very high`). |
| `estimated_hours` | Input feature | `float` (`1.0` to `40.0`) | `18.68 ± 8.90` | Estimated engineering effort in hours, positively correlated with `complexity` plus task variance. |
| `employee_current_load_pct` | Input feature | `float` (`5.0` to `120.0`) | `71.47 ± 21.51` | Assignee's current capacity utilization (`>= 85%` triggers a manager workload risk alert). |
| `employee_past_ontime_rate` | Input feature | `float` (`0.50` to `1.00`) | `0.84 ± 0.10` | Simulated historical delivery reliability rate (`0.50`–`1.00`). |
| `priority` | Target label | `enum` (`critical`, `high`, `medium`, `low`) | — | Priority tier assigned by documented business policy + controlled judgment noise. |

---

## 2. Target Class Distribution

| Priority Tier | Count | Share (%) |
| :--- | ---: | ---: |
| `critical` | 269 | 13.5% |
| `high` | 406 | 20.3% |
| `medium` | 638 | 31.9% |
| `low` | 687 | 34.4% |
| **Total** | **2,000** | **100.0%** |

---

## 3. Labeling Policy & Zero Target Leakage

1. **Leakage Prevention:**
   - Only pre-execution scheduling and task metadata (`days_until_deadline`, `business_impact`, `dependency_count`, `complexity`, `estimated_hours`, `employee_current_load_pct`, `employee_past_ontime_rate`) are passed to models.
   - No post-completion columns (`actual_completion_delay`, `completed_on_time`, `final_priority`, `manager_action`, or final `status`) exist in `synthetic_tasks.csv` or `FEATURE_COLUMNS`.
2. **Documented Business Policy:**
   - Core score combines normalized deadline urgency (`0.33`), business impact (`0.25`), dependencies (`0.19`), complexity/effort (`0.09`), and non-negative capacity risk (`0.07`).
   - Non-linear domain escalations capture overdue/imminent spikes (`<= 0` days `+0.14`, `<= 3` days `+0.07`), multi-dependency bottlenecks (`>= 3` deps `+0.07`), and strategic urgency (`business_impact >= 4` and `days_until_deadline <= 5` `+0.10`).
   - Controlled Gaussian noise (`sigma = 0.042`) reflects human triage ambiguity near tier thresholds so evaluation realistically separates linear vs. non-linear models without artificial 100% accuracy.
3. **Fairness Policy:** `employee_past_ontime_rate` has zero negative weight in policy labeling, and high `employee_current_load_pct` contributes non-negatively to capacity risk rather than demoting task priority.
