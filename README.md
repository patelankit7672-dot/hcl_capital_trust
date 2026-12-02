# hcl_capital_trust — HCL Capital Trust Finance Credit Risk & Underwriting Workbench

> This is my first ML project: manually cleaning raw financial data, engineering predictive features, and creating a full-stack credit risk prediction model for finance underwriting.

An end-to-end machine learning credit-risk system combining raw data cleaning, 38-feature engineering, scikit-learn classification & regression pipelines, a Flask REST API, a standalone CLI predictor, and a React/Vite Underwriting Workbench.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for system diagrams, pipeline stages, model selection theory, and API contracts.

---

## Project Structure

- `finance_credit_risk.csv` — Raw loan portfolio dataset (5,566 records, 25 columns).
- `finance_credit_risk_cleaned.csv` — Cleaned & feature-engineered dataset (5,465 records, 38 features + `credit_risk_score` + `loan_default`).
- `finance_ML_Project_QUESTIONS.ipynb` — Exploratory analysis and modeling notebook.
- `finance_Project_Brief.docx` — Project requirements brief.
- `backend/ml_pipeline.py` — Shared cleaning, 38-feature engineering, portfolio aggregation, and inference engine.
- `backend/train_models.py` — Trains and benchmarks 6 classifiers + 4 regressors and saves production artifacts.
- `backend/app.py` — Flask REST API (`/api/*`) + static frontend hosting (`dist/`).
- `models/credit_risk_bundle.joblib` — Serialized classifier/regressor pipelines, `reference_stats`, validation curves, drivers, and audit steps.
- `best_classifier.pkl` & `best_regressor.pkl` — Standalone `Pipeline(StandardScaler + model)` artifacts.
- `predict.py` — CLI & Python helper for single-applicant and batch CSV predictions.
- `hcl-capital-trust-—-underwriting-&-risk-workbench/` — React 19 + TypeScript + Tailwind v4 + Recharts frontend.

---

## Quick Start

### 1. Python Environment Setup
```bash
pip install -r requirements.txt
```

### 2. Train / Refresh ML Models (Optional — pre-trained artifacts included)
```bash
python backend/train_models.py
```

### 3. Build Frontend & Run Full-Stack App (Single Server on Port 5000)
```bash
cd "hcl-capital-trust-—-underwriting-&-risk-workbench"
npm install --legacy-peer-deps
node node_modules/vite/bin/vite.js build
cd ..
python backend/app.py
```
Open **http://127.0.0.1:5000** in your browser.

*(For Vite hot-reload dev mode, run `python backend/app.py` in terminal 1 and `node node_modules/vite/bin/vite.js --port=3000 --host=0.0.0.0` inside the frontend folder in terminal 2, then open `http://localhost:3000`.)*

---

## Using the Model via CLI or Python

### Single Applicant Prediction
```bash
python predict.py --age 34 --employment Salaried --channel Online --income 1250000 --loan 420000 --dti 0.31 --credit-score 718 --late-payments 0
```

### Batch CSV Scoring (Raw or Cleaned CSV)
```bash
python predict.py --csv finance_credit_risk.csv --out predictions.csv
```

### Direct Python Integration
```python
import joblib
import pandas as pd

clf = joblib.load("best_classifier.pkl")
reg = joblib.load("best_regressor.pkl")

df = pd.read_csv("finance_credit_risk_cleaned.csv")
X = df.drop(columns=["credit_risk_score", "loan_default"])

default_probs = clf.predict_proba(X)[:, 1]
risk_scores = reg.predict(X)
```
