"""
Standalone CLI & Python helper for making single-applicant or batch CSV
finance credit risk predictions using the trained models.

Examples:
  # 1. Single applicant prediction (interactive or flags):
  python predict.py --age 34 --employment Salaried --channel Online --income 1250000 --loan 420000 --dti 0.31 --credit-score 718 --late-payments 0

  # 2. Score an entire CSV file (raw or cleaned) and save predictions:
  python predict.py --csv finance_credit_risk.csv --out predictions.csv
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT_DIR / "backend"))

from ml_pipeline import clean_and_engineer, evaluate_applicant_with_models  # noqa: E402
from train_models import BUNDLE_PATH, train_and_save  # noqa: E402


def load_bundle():
    if not BUNDLE_PATH.exists():
        return train_and_save()
    return joblib.load(BUNDLE_PATH)


def predict_single(applicant_dict: dict, cutoff: float = 0.40) -> dict:
    bundle = load_bundle()
    return evaluate_applicant_with_models(applicant_dict, cutoff, bundle)


def predict_csv(csv_path: str, out_path: str, cutoff: float = 0.40) -> pd.DataFrame:
    bundle = load_bundle()
    raw_df = pd.read_csv(csv_path)
    cleaned = clean_and_engineer(raw_df, reference_stats=bundle["reference_stats"], fit=False)
    df_clean = cleaned["df_clean"]

    X_feat = df_clean[bundle["feature_columns"]].astype(float)
    probs = bundle["classifier"].predict_proba(X_feat)[:, 1]
    scores = np.clip(bundle["regressor"].predict(X_feat), 0.0, 100.0)

    out_df = df_clean.copy()
    out_df["predicted_default_probability"] = np.round(probs, 4)
    out_df["predicted_loan_default"] = (probs >= cutoff).astype(int)
    out_df["predicted_credit_risk_score"] = np.round(scores, 2)
    out_df["decision"] = np.where(
        probs >= cutoff,
        "DECLINE",
        np.where(probs >= max(0.05, cutoff - 0.12), "MANUAL REVIEW", "APPROVE"),
    )
    out_df["assigned_tranche"] = np.where(
        scores < 38.0,
        "Senior",
        np.where(scores <= 60.0, "Mezzanine", "Subordinated"),
    )
    out_df.to_csv(out_path, index=False)
    return out_df


def main():
    parser = argparse.ArgumentParser(description="HCL Capital Trust Finance Credit Risk Predictor")
    parser.add_argument("--csv", type=str, help="Path to input CSV file for batch prediction")
    parser.add_argument("--out", type=str, default="predictions.csv", help="Output CSV path for batch mode")
    parser.add_argument("--cutoff", type=float, default=0.40, help="Default probability cutoff threshold (0.10-0.90)")
    parser.add_argument("--age", type=float, default=34)
    parser.add_argument("--employment", type=str, default="Salaried", choices=["Salaried", "Self-Employed", "Retired", "Unemployed"])
    parser.add_argument("--channel", type=str, default="Online", choices=["Branch", "Agent", "Online", "Mobile App"])
    parser.add_argument("--income", type=float, default=1250000)
    parser.add_argument("--loan", type=float, default=420000)
    parser.add_argument("--dti", type=float, default=0.31)
    parser.add_argument("--credit-score", type=float, default=718)
    parser.add_argument("--previous-default", action="store_true")
    parser.add_argument("--late-payments", type=int, default=0)

    args = parser.parse_args()

    if args.csv:
        out_df = predict_csv(args.csv, args.out, cutoff=args.cutoff)
        print(f"Scored {len(out_df)} cleaned records from {args.csv} -> {args.out}")
        print("Decision breakdown:")
        print(out_df["decision"].value_counts())
    else:
        applicant = {
            "age": args.age,
            "employmentType": args.employment,
            "channel": args.channel,
            "annualIncomeInr": args.income,
            "loanAmountInr": args.loan,
            "debtToIncomeRatio": args.dti,
            "creditScore": args.credit_score,
            "previousDefault": args.previous_default,
            "latePayments12m": args.late_payments,
        }
        res = predict_single(applicant, cutoff=args.cutoff)
        print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
