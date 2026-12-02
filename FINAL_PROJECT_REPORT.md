# Final Project Report: HCL Capital Trust — Credit Risk Prediction & Underwriting Workbench

| Field | Details |
| :--- | :--- |
| **Student Name** | **Ankit Patel** |
| **ERP ID** | **0251BTCS074** |
| **Institution** | **DBS Global University** |
| **Project Title** | HCL Capital Trust — End-to-End Credit Risk Prediction & Underwriting Workbench |
| **GitHub Repository** | https://github.com/patelankit7672-dot/hcl_capital_trust |
| **Live Application** | https://hcl-capital-trust-2.antideploy.app |

---

## 1. Executive Summary & Problem Statement

Consumer and institutional lending requires balancing two competing objectives: capturing as many true loan defaults as possible before disbursement while assigning consistent, auditable risk grades for portfolio securitization. Raw financial application records contain formatting noise, missing fields, typographical errors, out-of-range anomalies, and heavy class imbalance (`19.74%` defaults vs. `80.26%` non-defaults).

This project implements a complete, production-deployed machine learning system starting from raw data cleaning (`finance_credit_risk.csv`, 5,566 records) and exploratory visual analysis (`finance_ML_Project_QUESTIONS.ipynb`), continuing through a reusable 38-feature scikit-learn pipeline (`backend/ml_pipeline.py`, `backend/train_models.py`), and culminating in a full-stack Flask + React Underwriting Workbench deployed on Antideploy.

### Dual Prediction Objectives
1. **Default Classification (`loan_default` ∈ {0, 1})**: Predict default probability $P(\text{default}=1 \mid X)$ using `Pipeline([StandardScaler(), LogisticRegression(class_weight="balanced")])`, achieving **52.31% recall** and **0.329 F1** on the imbalanced holdout set while avoiding majority-class collapse.
2. **Continuous Risk Indexing (`credit_risk_score` ∈ [0, 100])**: Predict continuous credit risk score using `Pipeline([StandardScaler(), LinearRegression()])` (`R² = 0.1258`, `RMSE = 11.66`, `MAE = 9.41`) to map borrowers into securitization tranches (`Senior < 38.0`, `Mezzanine 38.0–60.0`, `Subordinated > 60.0`).

---

## 2. System Architecture & Component Integration

All project modules share a single preprocessing and feature-alignment contract so training, batch scoring, CLI inference, and live browser predictions produce identical results.

```mermaid
flowchart TB
    subgraph Data["1. Data Assets"]
        RAW["finance_credit_risk.csv (5,566 raw rows)"]
        CLEAN["finance_credit_risk_cleaned.csv (5,465 clean rows, 38 features)"]
    end

    subgraph Core["2. Shared Pipeline & Training"]
        PIPE["backend/ml_pipeline.py\nclean_and_engineer(), build_applicant_feature_row()"]
        TRAIN["backend/train_models.py\n6 Classifiers + 4 Regressors"]
        PKL["Serialized Pipelines\nmodels/credit_risk_bundle.joblib\nbest_classifier.pkl & best_regressor.pkl"]
    end

    subgraph Runtime["3. Backend API, CLI & Container"]
        FLASK["backend/app.py (Flask + Gunicorn :5000)\n/api/portfolio, /api/predict, /api/validation,\n/api/audit, /api/upload-csv"]
        CLI["predict.py\nSingle-applicant & Batch CSV CLI"]
        DOCKER["Dockerfile -> Antideploy Cloud\nhttps://hcl-capital-trust-2.antideploy.app"]
    end

    subgraph UI["4. React / TypeScript Workbench"]
        CLIENT["src/utils/apiClient.ts"]
        PAGES["src/App.tsx\nPortfolioPage · UnderwritingPage\nModelValidationPage · DataAuditPage"]
    end

    RAW --> PIPE
    CLEAN --> TRAIN
    PIPE --> TRAIN
    TRAIN --> PKL
    PKL --> FLASK
    PKL --> CLI
    PIPE --> FLASK
    PIPE --> CLI
    FLASK <--> CLIENT
    CLIENT <--> PAGES
    FLASK --> DOCKER
```

---

## 3. Data Cleaning, EDA & Feature Engineering Pipeline

### 3.1 Cleaning & Feature Engineering Code (`backend/ml_pipeline.py`)

To prevent train–serve skew, `clean_and_engineer()` handles deduplication, currency parsing, date reconciliation, typo repair, missing-value imputation, domain bounds filtering, IQR winsorization, interaction/ratio engineering, and 38-column one-hot schema alignment:

```python
# Currency normalization & categorical typo repair
def _clean_currency(val: Any) -> float:
    if pd.isna(val):
        return np.nan
    cleaned = re.sub(r"[^0-9.\-]", "", str(val))
    if not cleaned or cleaned in {"-", "."}:
        return np.nan
    try:
        return float(cleaned)
    except ValueError:
        return np.nan

def _normalize_marital(val: Any) -> Any:
    if pd.isna(val):
        return np.nan
    s = str(val).strip()
    if s == "Marreid":
        return "Married"
    if s == "Singel":
        return "Single"
    return s

# Feature Engineering (domain ratios, quartile bins, macro interaction)
df["loan_to_income_ratio"] = df["loan_amount_requested"] / (df["annual_income"] + 1.0)
df["years_employed_bin"] = pd.cut(
    df["years_employed"],
    bins=edges,
    labels=["Low", "Medium", "High", "Very High"],
    include_lowest=True,
)
df["loans_x_macro"] = df["existing_loans_count"] * df["macroeconomic_index"]
```

### 3.2 Exploratory Data Analysis & Preprocessing Snapshots

During data cleaning and exploratory analysis, the following notebook diagnostics were captured:

#### Snapshot 1 (Q39): Employment Tenure Distribution by Loan Default
Examining `years_employed` across default classes (`0.0` vs. `1.0`) shows comparable medians (~6.8 years) with high-tenure outliers extending above 20 years.

![Years Employed by Loan Default](./report_images/01_q39_years_employed_boxplot.jpg)

#### Snapshot 2 (Q41): Age vs. Credit Risk Score Colored by Default
Plotting `age` against `credit_risk_score` shows default events (`1.0`, orange) strongly concentrated at higher `credit_risk_score` values (`> 50`), validating `credit_risk_score` as a structural default indicator.

![Age vs Credit Risk Score by Default](./report_images/02_q41_age_vs_risk_score.jpg)

#### Snapshots 3 & 4 (Q94): Multivariate Pairplot Across Numeric Features
Sampling 1,000 records across `age`, `years_employed`, `credit_score`, and `credit_risk_score` highlights clear separation on the `credit_risk_score` marginal density while individual demographic variables exhibit substantial overlap.

![Pairplot Top Features](./report_images/03_q94_pairplot_part1.jpg)

![Pairplot Bottom Features](./report_images/04_q94_pairplot_part2.jpg)

#### Snapshot 5 (Q97): Skewness Reduction on Interest Rate (`log1p`)
Applying `np.log1p(df['interest_rate'].clip(lower=0))` reduced severe positive skewness from **`11.0191`** down to **`0.2800`**, stabilizing linear model behavior against extreme rate outliers.

![Log1p Transformed Interest Rate](./report_images/05_q97_log1p_interest_rate.jpg)

---

## 4. Model Development, Validation & Diagnostic Analysis

### 4.1 Pipeline Training Code (`backend/train_models.py`)

Both production models wrap `StandardScaler` inside `sklearn.pipeline.Pipeline` so feature scaling is fit strictly on the 80% training split and preserved identically during inference:

```python
clf_pipeline = Pipeline([
    ("scaler", StandardScaler()),
    ("model", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42)),
])
clf_pipeline.fit(X_tr_c, y_tr_c)

reg_pipeline = Pipeline([
    ("scaler", StandardScaler()),
    ("model", LinearRegression()),
])
reg_pipeline.fit(X_tr_r, y_tr_r)
```

### 4.2 Holdout Evaluation Results (5,465 Cleaned Records, 80/20 Split)

#### Classification Benchmark (`loan_default`, 19.74% Positive Class)

| Model | Accuracy | Precision | Recall | F1 Score | ROC-AUC | Selection Note |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Logistic Regression (Balanced)** | **57.82%** | **23.99%** | **52.31%** | **0.3290** | **0.5904** | **Selected — highest F1 & default capture** |
| Gaussian Naive Bayes | 74.29% | 31.64% | 25.93% | 0.2850 | 0.5890 | Higher precision, lower recall |
| K-Nearest Neighbours | 78.13% | 28.30% | 6.94% | 0.1115 | 0.5019 | Weak discrimination near baseline |
| Soft Voting Ensemble | 79.05% | 30.30% | 4.63% | 0.0803 | 0.5924 | Top ROC-AUC, needs threshold tuning |
| Decision Tree (depth=6) | 78.50% | 22.86% | 3.70% | 0.0637 | 0.5707 | Misses majority defaults |
| Random Forest (300 trees) | 80.24% | 0.00% | 0.00% | 0.0000 | 0.5641 | Collapses to majority non-default at `t=0.50` |

#### Regression Benchmark (`credit_risk_score`, 0–100 Scale)

| Model | R² | RMSE | MAE | Selection Note |
| :--- | :---: | :---: | :---: | :--- |
| **Linear Regression** | **0.1258** | **11.66** | **9.41** | **Selected — best R², lowest RMSE & MAE** |
| Random Forest | 0.1014 | 11.82 | 9.51 | Competitive tree-based baseline |
| Decision Tree | -0.0284 | 12.65 | 10.05 | Overfits local splits |
| KNN | -0.0502 | 12.78 | 10.34 | High variance in 38-D space |

### 4.3 Model Evaluation & Interpretability Snapshots

#### Snapshot 6 (Q53): Confusion Matrix — Unweighted Logistic Regression
Without `class_weight="balanced"`, standard Logistic Regression predicted `876 TN`, `1 FP`, `215 FN`, and only `1 TP`, proving why class balancing and threshold tuning (`t = 0.40`) are essential for credit loss capture.

![Logistic Regression Confusion Matrix](./report_images/06_q53_logreg_confusion_matrix.jpg)

#### Snapshot 7 (Q59): Random Forest Classifier Top 15 Feature Importances
Tree split importance identifies `credit_score`, `debt_to_income_ratio`, `loan_to_income_ratio`, `annual_income`, and `interest_rate` as primary default drivers.

![Random Forest Top 15 Feature Importances](./report_images/07_q59_rf_top15_importances.jpg)

#### Snapshot 8 (Q62): KNN Elbow Search (`k = 1` to `25`)
Sweeping `k` across odd neighbors shows test accuracy stabilizing around `k = 13–15` (~80.1%) due to class imbalance.

![KNN Test Accuracy vs k](./report_images/08_q62_knn_accuracy_vs_k.jpg)

#### Snapshot 9 (Q68): ROC Curve Comparison Across Classifiers
Logistic Regression (`AUC = 0.59`) and Naive Bayes (`AUC = 0.59`) lead Decision Tree (`0.58`), Random Forest (`0.57`), and KNN (`0.51`).

![ROC Curve Comparison](./report_images/09_q68_roc_curve_comparison.jpg)

#### Snapshots 10 & 11 (Q72 & Q73): Linear Regression Fit & Residual Diagnostics
Actual vs. Predicted (`Q72`) shows monotonic positive trend, while Residuals vs. Predicted (`Q73`) stays centered symmetrically around `0` without severe funneling/heteroscedasticity.

![Linear Regression Actual vs Predicted](./report_images/10_q72_linreg_actual_vs_predicted.jpg)

![Residuals vs Predicted](./report_images/11_q73_residuals_vs_predicted.jpg)

#### Snapshot 12 (Q75): Random Forest Regressor Top 10 Feature Importances
Continuous `credit_risk_score` variance is driven most strongly by `credit_score`, `debt_to_income_ratio`, `annual_income`, `interest_rate`, and `days_since_reference`.

![RF Regressor Top 10 Feature Importances](./report_images/12_q75_rf_regressor_importances.jpg)

#### Snapshot 13 (Q88): Precision–Recall Curve (`Balanced Logistic Regression`)
Because ROC curves can look optimistic under `19.74%` class prevalence, the Precision–Recall curve (`AP = 0.27`) directly informs the institutional cutoff policy (`t = 0.40`).

![Precision-Recall Curve](./report_images/13_q88_precision_recall_curve.jpg)

#### Snapshot 14 (Q91): Partial Dependence Plot (`debt_to_income_ratio`)
Predicted default risk climbs sharply once `debt_to_income_ratio` passes `0.45–0.50`, directly supporting the institutional DTI policy threshold in the Underwriting Memo engine.

![Partial Dependence debt_to_income_ratio](./report_images/14_q91_pdp_debt_to_income.jpg)

#### Snapshot 15 (Q92): Learning Curve (`Balanced Logistic Regression`)
Training F1 (`~0.38`) and 5-fold CV F1 (`~0.37`) converge cleanly by `3,500` training samples, confirming low variance and no severe overfitting.

![Learning Curve](./report_images/15_q92_learning_curve.jpg)

---

## 5. Backend API, Frontend Integration & Cloud Deployment Code

### 5.1 Flask Prediction & Portfolio Endpoint (`backend/app.py`)
```python
@app.route("/api/predict", methods=["POST"])
def predict_single():
    data = request.get_json(silent=True) or {}
    applicant = data.get("applicant", data)
    cutoff = float(data.get("cutoffThreshold", 0.40))
    cutoff = float(np.clip(cutoff, 0.05, 0.95))

    result = evaluate_applicant_with_models(applicant, cutoff, MODEL_BUNDLE)
    return jsonify(result)
```

### 5.2 React Frontend API Client (`src/utils/apiClient.ts`)
```typescript
export function predictApplicant(
  applicant: ApplicantProfile,
  cutoffThreshold: number,
  signal?: AbortSignal
): Promise<PredictionApiResponse> {
  return requestJson<PredictionApiResponse>('/api/predict', {
    method: 'POST',
    body: JSON.stringify({ applicant, cutoffThreshold }),
    signal,
  });
}
```

### 5.3 Standalone CLI Scoring (`predict.py`)
```bash
# Single applicant prediction
python predict.py --age 34 --employment Salaried --channel Online --income 1250000 --loan 420000 --dti 0.31 --credit-score 718 --late-payments 0

# Batch CSV scoring (raw or cleaned CSV)
python predict.py --csv finance_credit_risk.csv --out predictions.csv
```

### 5.4 Multi-Stage Container Deployment (`Dockerfile`)
The production `Dockerfile` builds the Vite frontend (`node:22-slim`), installs Python dependencies, runs `python backend/train_models.py` inside `python:3.12-slim` so model artifacts match the container's runtime libraries, and launches Gunicorn on `0.0.0.0:$PORT`:

```dockerfile
FROM node:22-slim AS frontend-builder
WORKDIR /build
COPY ["hcl-capital-trust-—-underwriting-&-risk-workbench/package.json", "./package.json"]
COPY ["hcl-capital-trust-—-underwriting-&-risk-workbench/package-lock.json", "./package-lock.json"]
RUN npm install --legacy-peer-deps --no-audit --no-fund
COPY ["hcl-capital-trust-—-underwriting-&-risk-workbench/", "./"]
RUN node node_modules/vite/bin/vite.js build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    FRONTEND_DIST=/app/dist
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./backend/
COPY finance_credit_risk.csv finance_credit_risk_cleaned.csv predict.py ./
COPY --from=frontend-builder /build/dist ./dist
RUN python backend/train_models.py
EXPOSE 5000
CMD ["sh", "-c", "gunicorn --chdir backend --bind 0.0.0.0:${PORT:-5000} --workers 2 --timeout 120 app:app"]
```

---

## 6. Conclusion & Future Scope

This project successfully connects manual data cleaning, exploratory diagnostics, dual-target scikit-learn modeling, REST inference, CLI batch scoring, and a React Underwriting Workbench into a live cloud-hosted financial risk system (`https://hcl-capital-trust-2.antideploy.app`).

### Future Enhancements
1. Incorporate calibrated gradient-boosted trees (`XGBoost` / `LightGBM`) with probability calibration (`CalibratedClassifierCV`).
2. Add user authentication (`Neon Auth`) and persistent PostgreSQL storage for audit history of underwriting decisions.
3. Add SHAP per-applicant explanations inside the Underwriting Memo panel.
