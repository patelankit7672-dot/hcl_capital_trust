"""
Flask REST API backend connecting the trained ML models, raw/cleaned CSV datasets,
and the HCL Capital Trust Underwriting & Risk Workbench React frontend.
"""

from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from flask import Flask, jsonify, request, send_from_directory

from ml_pipeline import (
    clean_and_engineer,
    compute_portfolio_snapshot,
    evaluate_applicant_with_models,
)
from train_models import BUNDLE_PATH, CLEANED_CSV_PATH, ROOT_DIR, train_and_save

FRONTEND_DIST = (
    Path(os.environ["FRONTEND_DIST"])
    if os.environ.get("FRONTEND_DIST")
    else (
        ROOT_DIR / "dist"
        if (ROOT_DIR / "dist").exists()
        else ROOT_DIR / "hcl-capital-trust-—-underwriting-&-risk-workbench" / "dist"
    )
)

app = Flask(
    __name__,
    static_folder=str(FRONTEND_DIST) if FRONTEND_DIST.exists() else None,
    static_url_path="",
)


def _load_bundle() -> dict[str, Any]:
    if not BUNDLE_PATH.exists():
        return train_and_save()
    return joblib.load(BUNDLE_PATH)


MODEL_BUNDLE = _load_bundle()
BASELINE_DF = pd.read_csv(CLEANED_CSV_PATH)

ACTIVE_DATASET: dict[str, Any] = {
    "sourceName": "finance_credit_risk.csv",
    "isCustomUpload": False,
    "dfClean": BASELINE_DF,
    "rawRows": int(MODEL_BUNDLE["baseline_raw_rows"]),
    "cleanRows": int(len(BASELINE_DF)),
    "auditSteps": MODEL_BUNDLE["baseline_audit_steps"],
}


def _allowed_origins() -> set[str]:
    origins = {
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5000",
        "http://127.0.0.1:5000",
    }
    for env_key in ("APP_URL", "SITE_URL"):
        val = os.environ.get(env_key, "").strip().rstrip("/")
        if val:
            origins.add(val)
    return origins


@app.after_request
def add_cors_headers(response):
    origin = request.headers.get("Origin", "").strip().rstrip("/")
    if origin and origin in _allowed_origins():
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify(
        {
            "status": "ok",
            "classifier": MODEL_BUNDLE["classifier_name"],
            "regressor": MODEL_BUNDLE["regressor_name"],
            "featureCount": len(MODEL_BUNDLE["feature_columns"]),
            "activeDataset": ACTIVE_DATASET["sourceName"],
            "cleanRows": ACTIVE_DATASET["cleanRows"],
            "rawRows": ACTIVE_DATASET["rawRows"],
        }
    )


@app.route("/api/portfolio", methods=["GET"])
def get_portfolio():
    region = request.args.get("region", "All Regions")
    channel = request.args.get("channel", "All Channels")
    snapshot = compute_portfolio_snapshot(
        df_clean=ACTIVE_DATASET["dfClean"],
        raw_rows=ACTIVE_DATASET["rawRows"],
        source_name=ACTIVE_DATASET["sourceName"],
        is_custom_upload=ACTIVE_DATASET["isCustomUpload"],
        region_filter=region,
        channel_filter=channel,
        drivers=MODEL_BUNDLE["drivers"],
    )
    return jsonify(snapshot)


@app.route("/api/predict", methods=["POST"])
def predict_single():
    data = request.get_json(silent=True) or {}
    applicant = data.get("applicant", data)
    cutoff = float(data.get("cutoffThreshold", 0.40))
    cutoff = float(np.clip(cutoff, 0.05, 0.95))

    result = evaluate_applicant_with_models(applicant, cutoff, MODEL_BUNDLE)
    return jsonify(result)


@app.route("/api/predict-batch", methods=["POST"])
def predict_batch():
    """Score either JSON list of applicants or an uploaded CSV."""
    if "file" in request.files:
        file = request.files["file"]
        csv_text = file.read().decode("utf-8", errors="replace")
        raw_df = pd.read_csv(io.StringIO(csv_text))
        cleaned = clean_and_engineer(
            raw_df, reference_stats=MODEL_BUNDLE["reference_stats"], fit=False
        )
        df_feat = cleaned["df_clean"][MODEL_BUNDLE["feature_columns"]].astype(float)
    else:
        payload = request.get_json(silent=True) or {}
        records = payload.get("applicants", [])
        if not records:
            return jsonify({"error": "Provide 'file' upload or JSON 'applicants' list."}), 400
        cutoff = float(payload.get("cutoffThreshold", 0.40))
        results = [
            evaluate_applicant_with_models(rec, cutoff, MODEL_BUNDLE) for rec in records
        ]
        return jsonify({"count": len(results), "predictions": results})

    probs = MODEL_BUNDLE["classifier"].predict_proba(df_feat)[:, 1]
    scores = np.clip(MODEL_BUNDLE["regressor"].predict(df_feat), 0.0, 100.0)
    cutoff = float(request.form.get("cutoffThreshold", 0.40))

    predictions = []
    for i, (p, s) in enumerate(zip(probs, scores)):
        prob = float(p)
        score = round(float(s), 2)
        decision = "DECLINE" if prob >= cutoff else ("MANUAL REVIEW" if prob >= max(0.05, cutoff - 0.12) else "APPROVE")
        tranche = "Senior" if score < 38 else ("Mezzanine" if score <= 60 else "Subordinated")
        predictions.append(
            {
                "rowIndex": i,
                "defaultProbability": round(prob, 4),
                "predictedDefault": int(prob >= cutoff),
                "creditRiskScore": score,
                "decision": decision,
                "tranche": tranche,
            }
        )

    return jsonify(
        {
            "rawRows": cleaned["raw_rows"],
            "cleanRows": cleaned["clean_rows"],
            "auditSteps": cleaned["audit_steps"],
            "predictions": predictions,
        }
    )


@app.route("/api/validation", methods=["GET"])
def get_validation():
    return jsonify(MODEL_BUNDLE["validation"])


@app.route("/api/audit", methods=["GET"])
def get_audit():
    return jsonify(
        {
            "sourceName": ACTIVE_DATASET["sourceName"],
            "rawRows": ACTIVE_DATASET["rawRows"],
            "cleanRows": ACTIVE_DATASET["cleanRows"],
            "auditSteps": ACTIVE_DATASET["auditSteps"],
            "isCustomUpload": ACTIVE_DATASET["isCustomUpload"],
        }
    )


@app.route("/api/upload-csv", methods=["POST"])
def upload_csv():
    try:
        if "file" in request.files:
            file = request.files["file"]
            file_name = file.filename or "uploaded_dataset.csv"
            csv_text = file.read().decode("utf-8", errors="replace")
        else:
            body = request.get_json(silent=True) or {}
            file_name = body.get("fileName", "uploaded_dataset.csv")
            csv_text = body.get("csvText", "")

        if not csv_text.strip():
            return jsonify({"error": "Uploaded CSV file is empty."}), 400

        raw_df = pd.read_csv(io.StringIO(csv_text))
        cleaned = clean_and_engineer(
            raw_df, reference_stats=MODEL_BUNDLE["reference_stats"], fit=False
        )
        df_clean = cleaned["df_clean"]

        # If target columns are missing from the uploaded CSV, score them with the trained ML models!
        X_feat = df_clean[MODEL_BUNDLE["feature_columns"]].astype(float)
        if "loan_default" not in df_clean.columns:
            probs = MODEL_BUNDLE["classifier"].predict_proba(X_feat)[:, 1]
            df_clean["loan_default"] = (probs >= 0.40).astype(int)
        if "credit_risk_score" not in df_clean.columns:
            scores = np.clip(MODEL_BUNDLE["regressor"].predict(X_feat), 0.0, 100.0)
            df_clean["credit_risk_score"] = np.round(scores, 2)

        ACTIVE_DATASET["sourceName"] = file_name
        ACTIVE_DATASET["isCustomUpload"] = True
        ACTIVE_DATASET["dfClean"] = df_clean
        ACTIVE_DATASET["rawRows"] = int(cleaned["raw_rows"])
        ACTIVE_DATASET["cleanRows"] = int(cleaned["clean_rows"])
        ACTIVE_DATASET["auditSteps"] = cleaned["audit_steps"]

        snapshot = compute_portfolio_snapshot(
            df_clean=df_clean,
            raw_rows=cleaned["raw_rows"],
            source_name=file_name,
            is_custom_upload=True,
            region_filter="All Regions",
            channel_filter="All Channels",
            drivers=MODEL_BUNDLE["drivers"],
        )

        return jsonify(
            {
                "snapshot": snapshot,
                "audit": {
                    "sourceName": file_name,
                    "rawRows": cleaned["raw_rows"],
                    "cleanRows": cleaned["clean_rows"],
                    "auditSteps": cleaned["audit_steps"],
                    "isCustomUpload": True,
                },
            }
        )
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400


@app.route("/api/reset-dataset", methods=["POST"])
def reset_dataset():
    ACTIVE_DATASET["sourceName"] = "finance_credit_risk.csv"
    ACTIVE_DATASET["isCustomUpload"] = False
    ACTIVE_DATASET["dfClean"] = BASELINE_DF
    ACTIVE_DATASET["rawRows"] = int(MODEL_BUNDLE["baseline_raw_rows"])
    ACTIVE_DATASET["cleanRows"] = int(len(BASELINE_DF))
    ACTIVE_DATASET["auditSteps"] = MODEL_BUNDLE["baseline_audit_steps"]

    snapshot = compute_portfolio_snapshot(
        df_clean=BASELINE_DF,
        raw_rows=ACTIVE_DATASET["rawRows"],
        source_name="finance_credit_risk.csv",
        is_custom_upload=False,
        region_filter="All Regions",
        channel_filter="All Channels",
        drivers=MODEL_BUNDLE["drivers"],
    )
    return jsonify(
        {
            "snapshot": snapshot,
            "audit": {
                "sourceName": ACTIVE_DATASET["sourceName"],
                "rawRows": ACTIVE_DATASET["rawRows"],
                "cleanRows": ACTIVE_DATASET["cleanRows"],
                "auditSteps": ACTIVE_DATASET["auditSteps"],
                "isCustomUpload": False,
            },
        }
    )


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path: str):
    if not FRONTEND_DIST.exists():
        return jsonify(
            {
                "message": "Backend ML API is running. Start the Vite frontend dev server on port 3000 or run `npm run build` inside the frontend folder.",
                "endpoints": [
                    "/api/health",
                    "/api/portfolio",
                    "/api/predict",
                    "/api/predict-batch",
                    "/api/validation",
                    "/api/audit",
                    "/api/upload-csv",
                    "/api/reset-dataset",
                ],
            }
        )
    target = FRONTEND_DIST / path
    if path and target.exists() and target.is_file():
        return send_from_directory(str(FRONTEND_DIST), path)
    return send_from_directory(str(FRONTEND_DIST), "index.html")


if __name__ == "__main__":
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", 5000))
    print(f"Loaded ML Bundle: {MODEL_BUNDLE['classifier_name']} & {MODEL_BUNDLE['regressor_name']}")
    print(f"Active Dataset: {ACTIVE_DATASET['sourceName']} ({ACTIVE_DATASET['cleanRows']} clean rows)")
    app.run(host=host, port=port, debug=False)
