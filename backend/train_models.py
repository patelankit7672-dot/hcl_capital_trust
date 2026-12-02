"""
Train and evaluate all Credit Risk Classification and Regression models from
finance_credit_risk.csv / finance_credit_risk_cleaned.csv and save production artifacts.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor, VotingClassifier
from sklearn.linear_model import LinearRegression, LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier, KNeighborsRegressor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

from ml_pipeline import EXPECTED_FEATURE_COLUMNS, clean_and_engineer

RANDOM_STATE = 42
ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_CSV_PATH = ROOT_DIR / "finance_credit_risk.csv"
CLEANED_CSV_PATH = ROOT_DIR / "finance_credit_risk_cleaned.csv"
MODELS_DIR = ROOT_DIR / "models"
BUNDLE_PATH = MODELS_DIR / "credit_risk_bundle.joblib"


def _eval_clf(model: Any, X_te: pd.DataFrame, y_te: pd.Series) -> dict[str, float]:
    preds = model.predict(X_te)
    probs = model.predict_proba(X_te)[:, 1]
    return {
        "accuracy": round(float(accuracy_score(y_te, preds)) * 100.0, 2),
        "precision": round(float(precision_score(y_te, preds, zero_division=0)) * 100.0, 2),
        "recall": round(float(recall_score(y_te, preds, zero_division=0)) * 100.0, 2),
        "f1": round(float(f1_score(y_te, preds, zero_division=0)), 4),
        "rocAuc": round(float(roc_auc_score(y_te, probs)), 4),
    }


def _eval_reg(model: Any, X_te: pd.DataFrame, y_te: pd.Series) -> dict[str, float]:
    preds = model.predict(X_te)
    return {
        "r2": round(float(r2_score(y_te, preds)), 4),
        "rmse": round(float(np.sqrt(mean_squared_error(y_te, preds))), 2),
        "mae": round(float(mean_absolute_error(y_te, preds)), 2),
    }


def train_and_save() -> dict[str, Any]:
    if not RAW_CSV_PATH.exists():
        raise FileNotFoundError(f"Raw CSV not found: {RAW_CSV_PATH}")

    raw_df = pd.read_csv(RAW_CSV_PATH)
    cleaned_info = clean_and_engineer(raw_df, fit=True)
    df_clean = cleaned_info["df_clean"]

    # Also save/sync finance_credit_risk_cleaned.csv if missing; if present, prefer its exact column order
    if CLEANED_CSV_PATH.exists():
        existing_clean = pd.read_csv(CLEANED_CSV_PATH)
        feature_cols = [c for c in existing_clean.columns if c not in {"loan_default", "credit_risk_score"}]
        # Use the provided cleaned CSV for training to ensure exact alignment with user's cleaned file
        df_model = existing_clean.copy()
    else:
        feature_cols = list(EXPECTED_FEATURE_COLUMNS)
        df_model = df_clean.copy()
        df_model.to_csv(CLEANED_CSV_PATH, index=False)

    X = df_model[feature_cols].astype(float)
    y_clf = df_model["loan_default"].astype(int)
    y_reg = df_model["credit_risk_score"].astype(float)

    # Classification 80/20 stratified split
    X_tr_c, X_te_c, y_tr_c, y_te_c = train_test_split(
        X, y_clf, test_size=0.2, stratify=y_clf, random_state=RANDOM_STATE
    )

    clf_specs = [
        (
            "logreg-bal",
            "Logistic Regression (Balanced)",
            Pipeline(
                [
                    ("scaler", StandardScaler()),
                    ("model", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=RANDOM_STATE)),
                ]
            ),
            True,
            "Highest F1 and balanced recall for loss capture",
        ),
        (
            "gnb",
            "Gaussian Naive Bayes",
            Pipeline([("scaler", StandardScaler()), ("model", GaussianNB())]),
            False,
            "Higher precision, lower default capture",
        ),
        (
            "voting",
            "Soft Voting Ensemble",
            Pipeline(
                [
                    ("scaler", StandardScaler()),
                    (
                        "model",
                        VotingClassifier(
                            estimators=[
                                ("lr", LogisticRegression(max_iter=1000, random_state=RANDOM_STATE)),
                                ("rf", RandomForestClassifier(n_estimators=200, max_depth=10, random_state=RANDOM_STATE, n_jobs=-1)),
                                ("nb", GaussianNB()),
                            ],
                            voting="soft",
                        ),
                    ),
                ]
            ),
            False,
            "Top ROC-AUC ranking; requires threshold tuning",
        ),
        (
            "knn",
            "K-Nearest Neighbours",
            Pipeline([("scaler", StandardScaler()), ("model", KNeighborsClassifier(n_neighbors=5))]),
            False,
            "Weak discrimination near random baseline",
        ),
        (
            "dt6",
            "Decision Tree (depth=6)",
            DecisionTreeClassifier(max_depth=6, random_state=RANDOM_STATE),
            False,
            "Conservative leaf purity; misses majority defaults",
        ),
        (
            "rf300",
            "Random Forest (300 trees)",
            RandomForestClassifier(n_estimators=300, max_depth=10, random_state=RANDOM_STATE, n_jobs=-1),
            False,
            "Predicts majority non-default class at 0.50 cutoff",
        ),
    ]

    classification_rows = []
    best_classifier = None
    for cid, name, est, recommended, note in clf_specs:
        est.fit(X_tr_c, y_tr_c)
        metrics = _eval_clf(est, X_te_c, y_te_c)
        classification_rows.append(
            {
                "id": cid,
                "model": name,
                **metrics,
                "recommended": recommended,
                "note": note,
            }
        )
        if recommended:
            best_classifier = est

    # Threshold trade-off curve for recommended classifier
    probs_bal = best_classifier.predict_proba(X_te_c)[:, 1]
    threshold_curve = []
    for t_int in range(10, 95, 5):
        t = round(t_int / 100.0, 2)
        preds_t = (probs_bal >= t).astype(int)
        threshold_curve.append(
            {
                "threshold": t,
                "precision": round(float(precision_score(y_te_c, preds_t, zero_division=0)) * 100.0, 2),
                "recall": round(float(recall_score(y_te_c, preds_t, zero_division=0)) * 100.0, 2),
                "f1": round(float(f1_score(y_te_c, preds_t, zero_division=0)), 4),
            }
        )

    # Extract top underwriting drivers from Logistic Regression (Balanced) standardized coefficients
    lr_model = best_classifier.named_steps["model"]
    coefs = lr_model.coef_[0]
    abs_coefs = np.abs(coefs)
    max_abs = float(abs_coefs.max()) if len(abs_coefs) > 0 and abs_coefs.max() > 0 else 1.0
    top_indices = np.argsort(abs_coefs)[::-1][:8]
    drivers = []
    for idx in top_indices:
        c_val = float(coefs[idx])
        drivers.append(
            {
                "feature": feature_cols[idx],
                "direction": "+ Risk" if c_val >= 0 else "- Risk",
                "importance": int(round((abs(c_val) / max_abs) * 100)),
                "coefficient": f"{c_val:+.3f}",
            }
        )

    # Regression 80/20 split
    X_tr_r, X_te_r, y_tr_r, y_te_r = train_test_split(
        X, y_reg, test_size=0.2, random_state=RANDOM_STATE
    )

    reg_specs = [
        (
            "linreg",
            "Linear Regression",
            Pipeline([("scaler", StandardScaler()), ("model", LinearRegression())]),
            True,
        ),
        (
            "rf-reg",
            "Random Forest",
            RandomForestRegressor(n_estimators=300, max_depth=12, random_state=RANDOM_STATE, n_jobs=-1),
            False,
        ),
        (
            "dt-reg",
            "Decision Tree",
            DecisionTreeRegressor(max_depth=8, random_state=RANDOM_STATE),
            False,
        ),
        (
            "knn-reg",
            "KNN",
            Pipeline([("scaler", StandardScaler()), ("model", KNeighborsRegressor(n_neighbors=7))]),
            False,
        ),
    ]

    regression_rows = []
    best_regressor = None
    for rid, name, est, recommended in reg_specs:
        est.fit(X_tr_r, y_tr_r)
        metrics = _eval_reg(est, X_te_r, y_te_r)
        regression_rows.append(
            {
                "id": rid,
                "model": name,
                **metrics,
                "recommended": recommended,
            }
        )
        if recommended:
            best_regressor = est

    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    bundle = {
        "classifier": best_classifier,
        "regressor": best_regressor,
        "classifier_name": "Logistic Regression (Balanced)",
        "regressor_name": "Linear Regression",
        "feature_columns": feature_cols,
        "reference_stats": cleaned_info["reference_stats"],
        "validation": {
            "classificationModels": classification_rows,
            "regressionModels": regression_rows,
            "thresholdCurve": threshold_curve,
            "testSize": int(len(y_te_c)),
            "trainSize": int(len(y_tr_c)),
            "defaultPrevalencePct": round(float(y_clf.mean()) * 100.0, 2),
        },
        "drivers": drivers[:6],
        "baseline_audit_steps": cleaned_info["audit_steps"],
        "baseline_raw_rows": cleaned_info["raw_rows"],
        "baseline_clean_rows": int(len(df_model)),
    }

    joblib.dump(bundle, BUNDLE_PATH)
    # Also save full Pipeline artifacts to best_classifier.pkl & best_regressor.pkl in project root
    joblib.dump(best_classifier, ROOT_DIR / "best_classifier.pkl")
    joblib.dump(best_regressor, ROOT_DIR / "best_regressor.pkl")

    return bundle


if __name__ == "__main__":
    result = train_and_save()
    print("Saved bundle to:", BUNDLE_PATH)
    print("Classification Validation:")
    for row in result["validation"]["classificationModels"]:
        print(" ", row)
    print("Regression Validation:")
    for row in result["validation"]["regressionModels"]:
        print(" ", row)
    print("Top Drivers:")
    for d in result["drivers"]:
        print(" ", d)
