# AI Task Prioritization Model Evaluation Report

**Dataset:** [synthetic_tasks.csv](../ai-service/data/synthetic_tasks.csv) (`n = 2,000`, `data_type = "synthetic"`)  
**Winning Artifact:** [priority_model.joblib](../ai-service/models/priority_model.joblib) & [priority_model_metadata.json](../ai-service/models/priority_model_metadata.json) (`model_version = 1.0.0-synthetic`)

---

## 1. Experimental Protocol (Zero Data Leakage)

- **Stratified Split (`random_state = 42`):**
  - Training: `1,400` rows (`70%`)
  - Validation (hyperparameter tuning & model selection): `300` rows (`15%`)
  - Held-Out Test (final benchmark, touched once): `300` rows (`15%`)
- **Leakage Controls:** Preprocessing (`StandardScaler` for Logistic Regression) is encapsulated inside `sklearn.pipeline.Pipeline` and fit **exclusively on `X_train`**. Metadata columns (`task_id`, `data_source`) and post-outcome attributes are excluded via `FORBIDDEN_LEAKAGE_COLUMNS` assertions.
- **Rule-Based Baseline Formula ([baseline_rules.py](../ai-service/app/baseline_rules.py)):**
  `Priority Score = 0.35*urgency + 0.25*business_impact + 0.20*dependencies + 0.10*complexity_effort + 0.10*capacity_risk_flag`, with cutoffs `critical >= 0.68`, `high >= 0.50`, `medium >= 0.33`.

---

## 2. Model Comparison Results

Selection criterion: **Validation Macro F1** (with Critical-class Recall as tie-breaker), avoiding reliance on Accuracy alone under class imbalance (`13.5%` critical).

| Model | Selected Config | Val Prec | Val Rec | Val Macro F1 | Val Crit Recall | Val Acc | Test Prec | Test Rec | **Test Macro F1** | **Test Crit Recall** | Test Acc |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Rule-Based Baseline** | `0.35u+0.25i+0.20d+0.10ce+0.10cr` | 0.7849 | 0.6858 | 0.6905 | 0.3500 | 0.7333 | 0.7908 | 0.7234 | 0.7333 | 0.5610 | 0.7400 |
| **Logistic Regression** | `C=0.5, class_weight=None` | 0.7687 | 0.7782 | 0.7727 | 0.8250 | 0.7867 | 0.7984 | 0.7833 | 0.7880 | 0.9024 | 0.7867 |
| **Decision Tree** | `max_depth=5, min_samples_leaf=10` | 0.8282 | 0.8241 | 0.8208 | 0.9500 | 0.8233 | 0.8450 | 0.8039 | 0.8137 | 0.9024 | 0.8133 |
| **Random Forest** | `n_estimators=250, max_depth=8, min_samples_leaf=2` | 0.8147 | 0.8244 | 0.8161 | 0.9500 | 0.8233 | 0.8396 | 0.8163 | 0.8190 | 0.9756 | 0.8167 |
| **Gradient Boosting (Winner)** | `n_estimators=120, lr=0.1, max_depth=3` | **0.8391** | **0.8508** | **0.8426** | **0.9500** | **0.8533** | **0.8479** | **0.8238** | **0.8312** | **0.9512** | **0.8233** |

**Key Takeaway:** Gradient Boosting outperforms the linear Rule-Based Baseline by **`+0.0979` Test Macro F1** (`0.8312` vs. `0.7333`) and **`+0.3902` Critical-class Recall** (`0.9512` vs. `0.5610`), because tree ensembles capture non-linear deadline × business-impact escalations and dependency bottleneck thresholds.

---

## 3. Winning Model Held-Out Test Confusion Matrix (`n = 300`)

Rows = actual priority, columns = predicted priority (`Gradient Boosting`):

| Actual \ Predicted | `critical` | `high` | `medium` | `low` | Support |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **`critical`** | **39** | 2 | 0 | 0 | 41 |
| **`high`** | 2 | **39** | 20 | 0 | 61 |
| **`medium`** | 0 | 5 | **78** | 12 | 95 |
| **`low`** | 0 | 0 | 12 | **91** | 103 |

- **Critical safety:** `39 / 41` (`95.12%`) critical tasks were correctly identified; the `2` misses went only to adjacent `high`, with **0** critical tasks misclassified as `medium` or `low`.
- Main error cluster sits at the `high` ↔ `medium` boundary (`20` `high` predicted as `medium`) where synthetic manager noise overlaps near the cutoff.

---

## 4. Feature Importances

Measured on the held-out test set via permutation importance (`f1_macro`, `15` repeats) alongside Gradient Boosting's intrinsic split gain importance:

| Feature | Permutation Macro F1 Drop (± Std) | Model-Native Gain Importance |
| :--- | ---: | ---: |
| `days_until_deadline` | `0.4997 ± 0.0198` | `0.4677` |
| `business_impact` | `0.2874 ± 0.0205` | `0.2473` |
| `dependency_count` | `0.1727 ± 0.0159` | `0.1656` |
| `estimated_hours` | `0.0117 ± 0.0092` | `0.0388` |
| `employee_current_load_pct` | `0.0067 ± 0.0135` | `0.0565` |
| `employee_past_ontime_rate` | `0.0062 ± 0.0059` | `0.0166` |
| `complexity` | `-0.0039 ± 0.0057` | `0.0075` |

*(Note: `estimated_hours` absorbs part of `complexity`'s variance due to their positive correlation in the synthetic data.)*

---

## 5. Side-by-Side Sample Test Predictions (`n = 5`)

| Task ID | Key Inputs | Ground Truth | Rule-Based Baseline (Score) | Gradient Boosting ML (Confidence) | Workload Alert / Human Review |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SYNTH-0766` | `-6d` overdue, impact `4`, deps `1`, comp `1`, `8.8h`, load `43.0%` | `critical` | `high` (`0.588`) | **`critical`** (`0.918`) | Alert: `False` / Review: `False` |
| `SYNTH-0917` | `-7d` overdue, impact `3`, deps `3`, comp `5`, `32.6h`, load `53.7%` | `critical` | `critical` (`0.685`) | **`critical`** (`0.993`) | Alert: `False` / Review: `False` |
| `SYNTH-0846` | `39d` out, impact `3`, deps `3`, comp `2`, `12.4h`, load `90.5%` | `low` | `low` (`0.323`) | **`low`** (`0.575`) | **Alert: `True` / Review: `True`** |
| `SYNTH-0832` | `7d` out, impact `4`, deps `0`, comp `4`, `25.8h`, load `70.0%` | `medium` | `high` (`0.503`) | **`medium`** (`0.900`) | Alert: `False` / Review: `False` |
| `SYNTH-0629` | `15d` out, impact `4`, deps `0`, comp `1`, `9.4h`, load `74.6%` | `low` | `medium` (`0.373`) | `medium` (`0.757`) | Alert: `False` / Review: `False` |

---

## 6. Fairness Audit, Synthetic Limitations & Human Review Policy

### Fairness Audit (Held-Out Test Set, `n = 300`)
- **Overload protection (`load >= 85%`):** Across `80` overloaded test tasks, **`0`** tasks were downgraded relative to a `60%` load counterfactual—confirming high workload triggers a capacity alert without unfairly deprioritizing the task.
- **Past on-time rate sensitivity:** Counterfactually varying `employee_past_ontime_rate` (`0.55` vs. `0.95`) shifted `6 / 300` (`2.0%`) predictions downward due to minor tree splits on noise (`native importance = 0.0166`). In production, `employee_past_ontime_rate` should be excluded or constrained monotonically so historical metrics cannot penalize individual assignees.

### Cases Requiring Human Manager Review (`98 / 300` flagged in test)
1. **Employee Overload (`employee_current_load_pct >= 85%`):** `80` test tasks flagged so managers rebalance workload or reassign capacity rather than relying on priority alone.
2. **Low Model Confidence (`max(class_probability) < 0.55`):** `29` ambiguous boundary tasks flagged for manager sign-off (and backed by `baseline_rules.py` transparency).
3. **Borderline Rule Score (`|score - cutoff| < 0.03`):** Surfaced as an explicit review reason in `baseline_rules.py`.

### Explicit Synthetic-Data Limitations
- Feature distributions and class boundaries reflect simulated policy rules rather than real enterprise delivery logs (`Pinsout` or historical sprint retrospectives).
- Qualitative context (task title urgency, executive escalations, external customer SLAs, skill-match fit) is absent from numerical features.
- Thresholds and model weights must be re-calibrated and re-audited once real historical data with manager feedback (`ai_recommendations.manager_action`) is collected in production.
