# System Architecture — HCL Capital Trust Credit Risk & Loan Default Prediction

This document explains the end-to-end architecture connecting the raw/cleaned datasets, the scikit-learn ML pipeline, the Flask REST API, the standalone CLI, and the React Underwriting & Risk Workbench.

---

## 1. High-Level Component Diagram

```mermaid
flowchart TB
    subgraph Data["1. Data Layer"]
        RAW["finance_credit_risk.csv (5,566 raw rows)"]
        CLEAN["finance_credit_risk_cleaned.csv (5,465 clean rows, 40 cols)"]
    end

    subgraph ML["2. Shared ML Pipeline & Training"]
        PIPE["backend/ml_pipeline.py\n(clean_and_engineer, build_applicant_feature_row,\nevaluate_applicant_with_models, compute_portfolio_snapshot)"]
        TRAIN["backend/train_models.py\n(80/20 split, Pipeline(StandardScaler + Model))"]
        ARTIFACTS["Saved Artifacts\n- models/credit_risk_bundle.joblib\n- best_classifier.pkl\n- best_regressor.pkl"]
    end

    subgraph Serving["3. Serving Interfaces"]
        API["backend/app.py (Flask REST API :5000)\n/api/health, /api/portfolio, /api/predict,\n/api/predict-batch, /api/validation,\n/api/audit, /api/upload-csv, /api/reset-dataset"]
        CLI["predict.py (Standalone CLI & Python Helper)\nSingle applicant flags + batch --csv scoring"]
    end

    subgraph Frontend["4. React / Vite Underwriting Workbench"]
        PROXY["vite.config.ts (/api -> 127.0.0.1:5000)"]
        CLIENT["src/utils/apiClient.ts"]
        UI["src/App.tsx\n- PortfolioPage\n- UnderwritingPage\n- ModelValidationPage\n- DataAuditPage"]
    end

    RAW --> PIPE
    CLEAN --> TRAIN
    PIPE --> TRAIN
    TRAIN --> ARTIFACTS
    ARTIFACTS --> API
    ARTIFACTS --> CLI
    PIPE --> API
    PIPE --> CLI
    API <--> PROXY
    PROXY <--> CLIENT
    CLIENT <--> UI
```

---

## 2. End-to-End Request & Prediction Flows

```mermaid
sequenceDiagram
    participant User as Underwriter / Browser
    participant UI as React Workbench
    participant API as Flask API (backend/app.py)
    participant ML as ml_pipeline.py + Scikit-Learn Pipelines

    User->>UI: Adjust applicant inputs / threshold
    UI->>API: POST /api/predict { applicant, cutoffThreshold }
    API->>ML: build_applicant_feature_row() -> 38 features
    ML->>ML: classifier.predict_proba(X) & regressor.predict(X)
    ML-->>API: defaultProbability, creditRiskScore, decision, tranche, reasonCodes
    API-->>UI: JSON Prediction Response (HTTP 200)
    UI-->>User: Live Underwriting Memo & Risk Drivers

    User->>UI: Upload new raw or cleaned CSV
    UI->>API: POST /api/upload-csv { fileName, csvText }
    API->>ML: clean_and_engineer(..., fit=False)
    ML->>ML: Score missing targets with trained models
    API-->>UI: Updated PortfolioSnapshot + Audit Log
```

---

## 3. Data Cleaning & Feature Engineering Pipeline (`backend/ml_pipeline.py`)

To eliminate **train-serve skew**, both training and live inference share `clean_and_engineer()`:

1. **Deduplication**: Drops exact duplicate records (`drop_duplicates()`).
2. **Currency Normalization (`_clean_currency`)**: Strips non-numeric currency formatting from `annual_income` and parses floats.
3. **Date Reconciliation**: Converts `date_of_application` to elapsed days (`days_since_reference = ref_max_date - parsed_dates`).
4. **Categorical Typo & Label Normalization**: Repairs spelling variants (`"Marreid"` -> `"Married"`, `"Singel"` -> `"Single"`), maps channel variants (`"Mobile"` / `"App"` -> `"Mobile App"`), standardizes employment/region casing, and drops `customer_id`.
5. **Missing Value Imputation**: Fills numeric nulls with training medians and categorical nulls with training modes stored in `reference_stats`.
6. **Domain Bounds & IQR Winsorization**: Removes out-of-domain records (`age` outside `18–100` or `credit_score` outside `300–900`) and clips `credit_score` to `[Q1 - 1.5*IQR, Q3 + 1.5*IQR]`.
7. **Feature Engineering**:
   - `loan_to_income_ratio` = `loan_amount_requested / (annual_income + 1.0)`
   - `years_employed_bin` = quartile buckets (`Low`, `Medium`, `High`, `Very High`)
   - `loans_x_macro` = `existing_loans_count * macroeconomic_index`
8. **One-Hot Encoding & Schema Alignment**: Applies `pd.get_dummies(..., drop_first=True)` and enforces all **38 ordered features** in `EXPECTED_FEATURE_COLUMNS`.

If an uploaded CSV is already in cleaned/engineered format (`is_already_cleaned_df`), the pipeline validates the 38-feature schema directly without double-transforming values.

---

## 4. Dual-Target ML Models & Imbalance Strategy (`backend/train_models.py`)

The system models two complementary credit targets from the 5,465 cleaned records (`19.74%` historical default prevalence):

| Task | Target Column | Selected Pipeline | Why Chosen | Holdout Validation Metrics |
| :--- | :--- | :--- | :--- | :--- |
| **Default Classification** | `loan_default` (0 / 1) | `Pipeline([StandardScaler(), LogisticRegression(max_iter=1000, class_weight="balanced")])` | Class weighting prevents majority-class collapse on 19.74% prevalence and maximizes default capture (F1 = 0.329, Recall = 52.31%) | Accuracy: `57.82%`, Precision: `23.99%`, Recall: `52.31%`, F1: `0.329`, ROC-AUC: `0.5904` |
| **Risk Score Regression** | `credit_risk_score` (0–100) | `Pipeline([StandardScaler(), LinearRegression()])` | Highest explained variance and lowest error across regression candidates for securitization tranche bucketing | `R²: 0.1258`, `RMSE: 11.66`, `MAE: 9.41` |

### Why `StandardScaler` Lives Inside `sklearn.pipeline.Pipeline`
Wrapping `StandardScaler` and the estimator together guarantees:
- Scaling statistics ($\mu$, $\sigma$) are fit strictly on the 80% training split (zero data leakage).
- Raw unscaled 38-feature DataFrames can be passed directly into `best_classifier.pkl` and `best_regressor.pkl` at runtime via CLI, API, or direct Python `joblib.load`.

### Underwriting Decision & Tranche Policy
- **Decision (`evaluate_applicant_with_models`)**:
  - `DECLINE` if `defaultProbability >= cutoffThreshold` (default policy `t = 0.40`)
  - `MANUAL REVIEW` if `defaultProbability >= max(0.05, cutoffThreshold - 0.12)` or (`previousDefault` and `dti >= 0.45`)
  - `APPROVE` otherwise
- **Securitization Tranche**:
  - `Senior`: `creditRiskScore < 38.0`
  - `Mezzanine`: `38.0 <= creditRiskScore <= 60.0`
  - `Subordinated`: `creditRiskScore > 60.0`
- **Auditable Reason Codes**: Deterministic policy indicators (`RC-01`..`RC-06` for risk flags, `MIT-01`..`MIT-04` for mitigating strengths).

---

## 5. API Contract Reference (`backend/app.py`)

- `GET /api/health` — Returns loaded classifier/regressor names, feature count (38), and active dataset metadata.
- `GET /api/portfolio?region=...&channel=...` — Filters active dataset by region/channel and computes portfolio KPIs, employment segment default rates, score histogram (20 bins), and standardized logistic driver weights.
- `POST /api/predict` — Evaluates `{ applicant, cutoffThreshold }` through `best_classifier` and `best_regressor`.
- `POST /api/predict-batch` — Scores an array of applicant JSON objects.
- `GET /api/validation` — Returns out-of-sample metrics across 6 classifiers and 4 regressors plus the `0.10–0.90` threshold trade-off curve.
- `GET /api/audit` — Returns the cleaning & engineering audit trail (`AUD-*`).
- `POST /api/upload-csv` — Cleans, engineers, scores missing targets, and activates a custom uploaded CSV.
- `POST /api/reset-dataset` — Restores the baseline `finance_credit_risk.csv` portfolio state.
