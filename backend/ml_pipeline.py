"""
Data cleaning, feature engineering, portfolio analytics, and ML inference pipeline
for HCL Capital Trust Credit Risk & Loan Default Prediction.
"""

from __future__ import annotations

import re
from typing import Any

import numpy as np
import pandas as pd

REGIONS = ["North", "South", "East", "West", "Central"]
CHANNELS = ["Branch", "Agent", "Online", "Mobile App"]
EMPLOYMENT_TYPES = ["Unemployed", "Self-Employed", "Retired", "Salaried"]

EXPECTED_FEATURE_COLUMNS = [
    "age",
    "years_employed",
    "credit_score",
    "existing_loans_count",
    "loan_amount_requested",
    "loan_term_months",
    "interest_rate",
    "debt_to_income_ratio",
    "num_credit_inquiries_last_6m",
    "late_payments_last_12m",
    "collateral_value",
    "num_dependents",
    "account_tenure_years",
    "previous_default_flag",
    "macroeconomic_index",
    "annual_income",
    "days_since_reference",
    "loan_to_income_ratio",
    "employment_type_Salaried",
    "employment_type_Self-Employed",
    "employment_type_Unemployed",
    "region_East",
    "region_North",
    "region_South",
    "region_West",
    "marital_status_Married",
    "marital_status_Single",
    "marital_status_Widowed",
    "education_level_Graduate",
    "education_level_High School",
    "education_level_Post-Graduate",
    "application_channel_Branch",
    "application_channel_Mobile App",
    "application_channel_Online",
    "years_employed_bin_Medium",
    "years_employed_bin_High",
    "years_employed_bin_Very High",
    "loans_x_macro",
]

ONE_HOT_PREFIXES = (
    "employment_type_",
    "region_",
    "marital_status_",
    "education_level_",
    "application_channel_",
    "years_employed_bin_",
)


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


def _normalize_employment(val: Any) -> Any:
    if pd.isna(val):
        return np.nan
    s = str(val).strip().lower()
    if not s or s == "nan":
        return np.nan
    if "unemp" in s:
        return "Unemployed"
    if "self" in s:
        return "Self-Employed"
    if "retir" in s:
        return "Retired"
    if "sal" in s:
        return "Salaried"
    return str(val).strip().title()


def _normalize_region(val: Any) -> Any:
    if pd.isna(val):
        return np.nan
    s = str(val).strip().lower()
    if not s or s == "nan":
        return np.nan
    for r in REGIONS:
        if r.lower() == s:
            return r
    return str(val).strip().title()


def _normalize_channel(val: Any) -> Any:
    if pd.isna(val):
        return np.nan
    s = str(val).strip().lower()
    if not s or s == "nan":
        return np.nan
    if s in {"mobile", "mobile app", "app"}:
        return "Mobile App"
    for c in CHANNELS:
        if c.lower() == s:
            return c
    return str(val).strip().title()


def _normalize_marital(val: Any) -> Any:
    if pd.isna(val):
        return np.nan
    s = str(val).strip()
    if s == "Marreid":
        return "Married"
    if s == "Singel":
        return "Single"
    return s


def is_already_cleaned_df(df: pd.DataFrame) -> bool:
    cols = set(df.columns)
    return "employment_type_Salaried" in cols and "loans_x_macro" in cols and "loan_to_income_ratio" in cols


def clean_and_engineer(
    raw_df: pd.DataFrame,
    reference_stats: dict[str, Any] | None = None,
    fit: bool = False,
) -> dict[str, Any]:
    """
    Clean raw credit risk CSV and engineer features matching finance_credit_risk_cleaned.csv.
    Returns cleaned DataFrame, audit log steps, row counts, and fitted reference_stats.
    """
    df = raw_df.copy()
    df.columns = df.columns.str.strip().str.lower().str.replace(" ", "_")
    raw_rows = len(df)

    # Support uploading an already-cleaned CSV directly
    if is_already_cleaned_df(df):
        for col in EXPECTED_FEATURE_COLUMNS:
            if col not in df.columns:
                df[col] = 0.0
        audit_steps = [
            {
                "stepId": "AUD-01",
                "stage": "Pre-Cleaned Intake",
                "operation": f"Detected pre-engineered schema ({raw_rows:,} rows, {len(df.columns)} columns)",
                "targetColumns": "all_columns",
                "recordsImpacted": f"{raw_rows:,} rows",
                "rowDelta": f"{raw_rows:,} -> {raw_rows:,}",
                "status": "Verified",
            }
        ]
        return {
            "df_clean": df,
            "raw_rows": raw_rows,
            "clean_rows": len(df),
            "audit_steps": audit_steps,
            "reference_stats": reference_stats or {},
        }

    # Step 1: Deduplication
    dup_count = int(df.duplicated().sum())
    df = df.drop_duplicates().reset_index(drop=True)
    after_dedup = len(df)

    # Step 2: Currency Parsing on annual_income
    currency_impacted = 0
    if "annual_income" in df.columns:
        inc_num = pd.to_numeric(df["annual_income"], errors="coerce")
        currency_impacted = int((df["annual_income"].notna() & inc_num.isna()).sum())
        df["annual_income"] = df["annual_income"].apply(_clean_currency)
    else:
        df["annual_income"] = np.nan

    # Step 3: Date Reconciliation -> days_since_reference
    dates_parsed = 0
    if "date_of_application" in df.columns:
        dates_parsed = int(df["date_of_application"].notna().sum())
        parsed_dates = pd.to_datetime(
            df["date_of_application"], format="mixed", errors="coerce"
        )
        ref_median_date = (
            pd.to_datetime(reference_stats["median_date"])
            if reference_stats and "median_date" in reference_stats
            else parsed_dates.median()
        )
        if pd.isna(ref_median_date):
            ref_median_date = pd.Timestamp("2025-06-01")
        parsed_dates = parsed_dates.fillna(ref_median_date)
        ref_max_date = (
            pd.to_datetime(reference_stats["max_date"])
            if reference_stats and "max_date" in reference_stats
            else parsed_dates.max()
        )
        df["days_since_reference"] = (ref_max_date - parsed_dates).dt.days.astype(float)
        df = df.drop(columns=["date_of_application"])
    elif "days_since_reference" not in df.columns:
        df["days_since_reference"] = (
            float(reference_stats["numeric_medians"].get("days_since_reference", 365.0))
            if reference_stats
            else 365.0
        )

    # Step 4: Category Normalization
    typo_count = 0
    if "marital_status" in df.columns:
        typo_count = int(df["marital_status"].isin(["Marreid", "Singel"]).sum())
        df["marital_status"] = df["marital_status"].apply(_normalize_marital)
    if "employment_type" in df.columns:
        df["employment_type"] = df["employment_type"].apply(_normalize_employment)
    if "region" in df.columns:
        df["region"] = df["region"].apply(_normalize_region)
    if "application_channel" in df.columns:
        df["application_channel"] = df["application_channel"].apply(_normalize_channel)

    # Drop identifier column if present
    if "customer_id" in df.columns:
        df = df.drop(columns=["customer_id"])

    # Step 5: Imputation (fit or reuse reference stats)
    if "loan_default" in df.columns:
        has_loan_default = True
        df["loan_default"] = pd.to_numeric(df["loan_default"], errors="coerce")
    else:
        has_loan_default = False

    if "credit_risk_score" in df.columns:
        has_risk_score = True
        df["credit_risk_score"] = pd.to_numeric(df["credit_risk_score"], errors="coerce")
    else:
        has_risk_score = False

    cat_cols = [
        c
        for c in [
            "employment_type",
            "region",
            "marital_status",
            "education_level",
            "application_channel",
        ]
        if c in df.columns
    ]
    exclude_num = {"loan_default", "credit_risk_score"}
    num_cols = [
        c
        for c in df.select_dtypes(include=[np.number]).columns
        if c not in exclude_num
    ]

    missing_cells = int(df[num_cols + cat_cols].isna().sum().sum())
    cols_with_na = int((df[num_cols + cat_cols].isna().sum() > 0).sum())

    if fit or reference_stats is None:
        numeric_medians = {
            c: float(df[c].median()) if not df[c].dropna().empty else 0.0
            for c in num_cols
        }
        categorical_modes = {
            c: (
                str(df[c].mode().iloc[0])
                if not df[c].dropna().empty
                else "Salaried"
            )
            for c in cat_cols
        }
    else:
        numeric_medians = reference_stats.get("numeric_medians", {})
        categorical_modes = reference_stats.get("categorical_modes", {})

    for c in num_cols:
        fill_val = numeric_medians.get(c, float(df[c].median()) if not df[c].dropna().empty else 0.0)
        df[c] = df[c].fillna(fill_val)

    for c in cat_cols:
        fill_val = categorical_modes.get(c, "Unknown")
        df[c] = df[c].fillna(fill_val)

    # Step 6: Domain Bounds & IQR Winsorization
    imp_mask = pd.Series(False, index=df.index)
    if "age" in df.columns:
        imp_mask = imp_mask | (df["age"] < 18) | (df["age"] > 100)
    if "credit_score" in df.columns:
        imp_mask = imp_mask | (df["credit_score"] < 300) | (df["credit_score"] > 900)
    domain_dropped = int(imp_mask.sum())
    df = df[~imp_mask].reset_index(drop=True)

    if len(df) == 0:
        raise ValueError("No valid rows remained after domain bounds validation (age 18-100, credit_score 300-900).")

    if "credit_score" in df.columns:
        if fit or reference_stats is None:
            q1 = float(df["credit_score"].quantile(0.25))
            q3 = float(df["credit_score"].quantile(0.75))
            iqr = q3 - q1
            cs_lower, cs_upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr
        else:
            cs_lower, cs_upper = reference_stats.get("credit_score_bounds", (421.5, 881.5))
        df["credit_score"] = df["credit_score"].clip(cs_lower, cs_upper)
    else:
        cs_lower, cs_upper = (421.5, 881.5)

    # Step 7: Feature Engineering
    if "loan_amount_requested" in df.columns and "annual_income" in df.columns:
        df["loan_to_income_ratio"] = df["loan_amount_requested"] / (df["annual_income"] + 1.0)
    else:
        df["loan_to_income_ratio"] = 0.0

    if "years_employed" in df.columns:
        if fit or reference_stats is None:
            _, bin_edges = pd.qcut(
                df["years_employed"],
                q=4,
                labels=["Low", "Medium", "High", "Very High"],
                retbins=True,
                duplicates="drop",
            )
            bin_edges_list = [float(x) for x in bin_edges]
        else:
            bin_edges_list = reference_stats.get("years_employed_bins", [0.0, 3.7, 6.8, 10.0, 30.0])
        edges = list(bin_edges_list)
        edges[0] = -np.inf
        edges[-1] = np.inf
        df["years_employed_bin"] = pd.cut(
            df["years_employed"],
            bins=edges,
            labels=["Low", "Medium", "High", "Very High"],
            include_lowest=True,
        )
    else:
        bin_edges_list = [0.0, 3.7, 6.8, 10.0, 30.0]
        df["years_employed_bin"] = "Medium"

    if "existing_loans_count" in df.columns and "macroeconomic_index" in df.columns:
        df["loans_x_macro"] = df["existing_loans_count"] * df["macroeconomic_index"]
    else:
        df["loans_x_macro"] = 0.0

    # Step 8: One-Hot Encoding (aligned to training schema)
    cat_encode_cols = [
        c
        for c in [
            "employment_type",
            "region",
            "marital_status",
            "education_level",
            "application_channel",
            "years_employed_bin",
        ]
        if c in df.columns
    ]
    df_encoded = pd.get_dummies(df, columns=cat_encode_cols, drop_first=True)

    # Ensure every expected feature column exists
    for col in EXPECTED_FEATURE_COLUMNS:
        if col not in df_encoded.columns:
            df_encoded[col] = False if col.startswith(ONE_HOT_PREFIXES) else float(numeric_medians.get(col, 0.0))

    # Build final ordered columns
    final_cols = list(EXPECTED_FEATURE_COLUMNS)
    if has_risk_score:
        final_cols.append("credit_risk_score")
    if has_loan_default:
        df_encoded["loan_default"] = df_encoded["loan_default"].fillna(0).astype(int)
        final_cols.append("loan_default")

    df_encoded = df_encoded[final_cols]

    if fit:
        ref_out = {
            "numeric_medians": numeric_medians,
            "categorical_modes": categorical_modes,
            "credit_score_bounds": [float(cs_lower), float(cs_upper)],
            "years_employed_bins": bin_edges_list,
            "max_date": str(ref_max_date.date()) if "ref_max_date" in locals() and pd.notna(ref_max_date) else "2026-06-30",
            "median_date": str(ref_median_date.date()) if "ref_median_date" in locals() and pd.notna(ref_median_date) else "2025-05-01",
            "feature_columns": EXPECTED_FEATURE_COLUMNS,
        }
    else:
        ref_out = reference_stats or {}

    clean_rows = len(df_encoded)
    status_label = "Verified" if fit else "Applied"
    audit_steps = [
        {
            "stepId": "AUD-01",
            "stage": "Deduplication",
            "operation": f"{dup_count:,} exact duplicate rows removed ({raw_rows:,} -> {after_dedup:,})",
            "targetColumns": "all_columns (exact hash)",
            "recordsImpacted": f"{dup_count:,} rows",
            "rowDelta": f"{raw_rows:,} -> {after_dedup:,}",
            "status": status_label,
        },
        {
            "stepId": "AUD-02",
            "stage": "Currency Parsing",
            "operation": f"{currency_impacted:,} text-formatted annual_income values ($, INR, commas) converted to float",
            "targetColumns": "annual_income",
            "recordsImpacted": f"{currency_impacted:,} cells",
            "rowDelta": f"{after_dedup:,} -> {after_dedup:,}",
            "status": status_label,
        },
        {
            "stepId": "AUD-03",
            "stage": "Date Reconciliation",
            "operation": f"{dates_parsed:,} mixed-format dates parsed into days_since_reference",
            "targetColumns": "date_of_application -> days_since_reference",
            "recordsImpacted": f"{dates_parsed:,} rows",
            "rowDelta": f"{after_dedup:,} -> {after_dedup:,}",
            "status": status_label,
        },
        {
            "stepId": "AUD-04",
            "stage": "Category Normalization",
            "operation": f"Casing/whitespace standardized on employment_type, region & channel; {typo_count:,} typos fixed in marital_status (Marreid, Singel)",
            "targetColumns": "employment_type, region, marital_status",
            "recordsImpacted": f"{typo_count:,} typos + casing",
            "rowDelta": f"{after_dedup:,} -> {after_dedup:,}",
            "status": status_label,
        },
        {
            "stepId": "AUD-05",
            "stage": "Imputation",
            "operation": f"Median/mode imputation applied across {cols_with_na} columns ({missing_cells:,} missing cells filled; 0 nulls left)",
            "targetColumns": f"{cols_with_na} numeric & categorical cols",
            "recordsImpacted": f"{missing_cells:,} cells (0 nulls left)",
            "rowDelta": f"{after_dedup:,} -> {after_dedup:,}",
            "status": status_label,
        },
        {
            "stepId": "AUD-06",
            "stage": "Domain Bounds",
            "operation": f"{domain_dropped:,} impossible rows dropped (age outside 18-100, credit_score outside 300-900 -> {clean_rows:,} final rows); IQR winsorization applied to credit_score ([{cs_lower:.1f}, {cs_upper:.1f}])",
            "targetColumns": "age, credit_score",
            "recordsImpacted": f"{domain_dropped:,} dropped + IQR cap",
            "rowDelta": f"{after_dedup:,} -> {clean_rows:,}",
            "status": status_label,
        },
    ]

    return {
        "df_clean": df_encoded,
        "raw_rows": raw_rows,
        "clean_rows": clean_rows,
        "audit_steps": audit_steps,
        "reference_stats": ref_out,
    }


def _decode_one_hot_series(df: pd.DataFrame, prefix: str, options: list[str], fallback: str) -> pd.Series:
    result = pd.Series(fallback, index=df.index, dtype=object)
    for opt in options:
        col = f"{prefix}{opt}"
        if col in df.columns:
            mask = df[col].astype(bool)
            result = result.where(~mask, opt)
    return result


def compute_portfolio_snapshot(
    df_clean: pd.DataFrame,
    raw_rows: int,
    source_name: str,
    is_custom_upload: bool,
    region_filter: str = "All Regions",
    channel_filter: str = "All Channels",
    drivers: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Compute real portfolio KPIs, segment rates, and score histogram from cleaned DataFrame."""
    work = df_clean.copy()
    work["_region"] = _decode_one_hot_series(work, "region_", ["East", "North", "South", "West"], "Central")
    work["_channel"] = _decode_one_hot_series(work, "application_channel_", ["Branch", "Mobile App", "Online"], "Agent")
    work["_employment"] = _decode_one_hot_series(
        work, "employment_type_", ["Salaried", "Self-Employed", "Unemployed"], "Retired"
    )

    if region_filter and region_filter != "All Regions":
        work = work[work["_region"] == region_filter]
    if channel_filter and channel_filter != "All Channels":
        work = work[work["_channel"] == channel_filter]

    clean_applications = int(len(work))
    default_count = int(work["loan_default"].sum()) if clean_applications > 0 and "loan_default" in work.columns else 0
    non_default_count = max(0, clean_applications - default_count)

    is_full = (region_filter == "All Regions") and (channel_filter == "All Channels")
    total_clean = len(df_clean)
    if is_full:
        est_raw = int(raw_rows)
    elif total_clean > 0:
        est_raw = round((clean_applications / total_clean) * raw_rows)
    else:
        est_raw = 0

    retention_pct = (clean_applications / est_raw * 100.0) if est_raw > 0 else 0.0
    default_rate_pct = (default_count / clean_applications * 100.0) if clean_applications > 0 else 0.0
    non_default_ratio = (non_default_count / default_count) if default_count > 0 else float(non_default_count)

    if clean_applications > 0 and "credit_risk_score" in work.columns:
        avg_risk_score = float(work["credit_risk_score"].mean())
        risk_score_skew = float(work["credit_risk_score"].skew()) if clean_applications > 2 else 0.0
        if np.isnan(risk_score_skew):
            risk_score_skew = 0.0
    else:
        avg_risk_score = 0.0
        risk_score_skew = 0.0

    # Employment segments
    segments = []
    for emp in EMPLOYMENT_TYPES:
        sub = work[work["_employment"] == emp]
        apps = int(len(sub))
        defs = int(sub["loan_default"].sum()) if apps > 0 and "loan_default" in sub.columns else 0
        rate = round((defs / apps * 100.0), 2) if apps > 0 else 0.0
        segments.append(
            {
                "segment": emp,
                "applications": apps,
                "defaults": defs,
                "defaultRate": rate,
                "isHighest": False,
            }
        )
    segments.sort(key=lambda x: x["defaultRate"], reverse=True)
    if segments and segments[0]["applications"] > 0:
        segments[0]["isHighest"] = True
        highest_seg = {"name": segments[0]["segment"], "defaultRatePct": segments[0]["defaultRate"]}
    else:
        highest_seg = {"name": "—", "defaultRatePct": 0.0}

    # Score distribution (20 bins of width 5 from 0..100)
    bins = []
    for i in range(20):
        start = i * 5
        end = start + 5
        bins.append(
            {
                "binLabel": f"{start}-{end}",
                "rangeStart": start,
                "rangeEnd": end,
                "midpoint": start + 2.5,
                "nonDefault": 0,
                "defaultCount": 0,
            }
        )

    if clean_applications > 0 and "credit_risk_score" in work.columns:
        scores = work["credit_risk_score"].clip(0.0, 99.999)
        bin_indices = np.floor(scores / 5.0).astype(int).clip(0, 19)
        defaults_arr = work["loan_default"].astype(int).values
        for b_idx, is_def in zip(bin_indices, defaults_arr):
            if is_def == 1:
                bins[b_idx]["defaultCount"] += 1
            else:
                bins[b_idx]["nonDefault"] += 1

    return {
        "sourceName": source_name,
        "isCustomUpload": is_custom_upload,
        "rawApplications": est_raw,
        "cleanApplications": clean_applications,
        "retentionPct": round(retention_pct, 2),
        "defaultCount": default_count,
        "nonDefaultCount": non_default_count,
        "defaultRatePct": round(default_rate_pct, 2),
        "nonDefaultRatio": round(non_default_ratio, 2),
        "avgRiskScore": round(avg_risk_score, 2),
        "riskScoreSkew": round(risk_score_skew, 2),
        "highestRiskSegment": highest_seg,
        "employmentSegments": segments,
        "drivers": drivers or [],
        "scoreDistribution": bins,
    }


def build_applicant_feature_row(
    payload: dict[str, Any],
    reference_stats: dict[str, Any],
    feature_columns: list[str] | None = None,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Convert frontend/CLI applicant JSON into a 1-row DataFrame aligned to the trained model features.
    """
    cols = feature_columns or EXPECTED_FEATURE_COLUMNS
    medians = reference_stats.get("numeric_medians", {})
    modes = reference_stats.get("categorical_modes", {})
    bin_edges = reference_stats.get("years_employed_bins", [0.0, 3.7, 6.8, 10.0, 30.0])

    row: dict[str, float] = {}
    for c in cols:
        if c.startswith(ONE_HOT_PREFIXES):
            row[c] = 0.0
        else:
            row[c] = float(medians.get(c, 0.0))

    age = float(np.clip(float(payload.get("age", medians.get("age", 34))), 18, 100))
    employment_type = _normalize_employment(payload.get("employmentType", payload.get("employment_type", "Salaried")))
    channel = _normalize_channel(payload.get("channel", payload.get("application_channel", "Online")))
    region = _normalize_region(payload.get("region", modes.get("region", "Central")))
    marital = _normalize_marital(payload.get("maritalStatus", payload.get("marital_status", modes.get("marital_status", "Married"))))
    education = str(payload.get("educationLevel", payload.get("education_level", modes.get("education_level", "Graduate")))).strip()

    annual_income = max(1.0, float(payload.get("annualIncomeInr", payload.get("annual_income", medians.get("annual_income", 52775.96)))))
    loan_amount = max(0.0, float(payload.get("loanAmountInr", payload.get("loan_amount_requested", medians.get("loan_amount_requested", 246447.0)))))
    dti = float(np.clip(float(payload.get("debtToIncomeRatio", payload.get("debt_to_income_ratio", 0.31))), 0.01, 0.99))
    credit_score = float(np.clip(float(payload.get("creditScore", payload.get("credit_score", 718))), 300, 900))
    prev_default = 1.0 if bool(payload.get("previousDefault", payload.get("previous_default_flag", False))) else 0.0
    late_payments = float(np.clip(float(payload.get("latePayments12m", payload.get("late_payments_last_12m", 0))), 0, 10))

    # Optional advanced fields (defaulting to dataset medians)
    years_employed = float(payload.get("yearsEmployed", payload.get("years_employed", medians.get("years_employed", 6.8))))
    existing_loans = float(payload.get("existingLoansCount", payload.get("existing_loans_count", medians.get("existing_loans_count", 1.0))))
    loan_term = float(payload.get("loanTermMonths", payload.get("loan_term_months", medians.get("loan_term_months", 60.0))))
    interest_rate = float(payload.get("interestRate", payload.get("interest_rate", medians.get("interest_rate", 11.5))))
    inquiries_6m = float(payload.get("numCreditInquiries6m", payload.get("num_credit_inquiries_last_6m", medians.get("num_credit_inquiries_last_6m", 1.0))))
    collateral = float(payload.get("collateralValue", payload.get("collateral_value", medians.get("collateral_value", 178908.43))))
    dependents = float(payload.get("numDependents", payload.get("num_dependents", medians.get("num_dependents", 1.0))))
    tenure = float(payload.get("accountTenureYears", payload.get("account_tenure_years", medians.get("account_tenure_years", 5.9))))
    macro_idx = float(payload.get("macroeconomicIndex", payload.get("macroeconomic_index", medians.get("macroeconomic_index", 99.855))))

    lti = loan_amount / (annual_income + 1.0)

    row["age"] = age
    row["years_employed"] = years_employed
    row["credit_score"] = credit_score
    row["existing_loans_count"] = existing_loans
    row["loan_amount_requested"] = loan_amount
    row["loan_term_months"] = loan_term
    row["interest_rate"] = interest_rate
    row["debt_to_income_ratio"] = dti
    row["num_credit_inquiries_last_6m"] = inquiries_6m
    row["late_payments_last_12m"] = late_payments
    row["collateral_value"] = collateral
    row["num_dependents"] = dependents
    row["account_tenure_years"] = tenure
    row["previous_default_flag"] = prev_default
    row["macroeconomic_index"] = macro_idx
    row["annual_income"] = annual_income
    row["loan_to_income_ratio"] = lti
    row["loans_x_macro"] = existing_loans * macro_idx

    # One-hot flags
    for key in [
        f"employment_type_{employment_type}",
        f"region_{region}",
        f"marital_status_{marital}",
        f"education_level_{education}",
        f"application_channel_{channel}",
    ]:
        if key in row:
            row[key] = 1.0

    # years_employed_bin
    edges = list(bin_edges)
    if len(edges) >= 5:
        if years_employed <= edges[1]:
            bin_label = "Low"
        elif years_employed <= edges[2]:
            bin_label = "Medium"
        elif years_employed <= edges[3]:
            bin_label = "High"
        else:
            bin_label = "Very High"
        bin_col = f"years_employed_bin_{bin_label}"
        if bin_col in row:
            row[bin_col] = 1.0

    parsed_summary = {
        "age": age,
        "employmentType": employment_type,
        "channel": channel,
        "annualIncomeInr": annual_income,
        "loanAmountInr": loan_amount,
        "debtToIncomeRatio": dti,
        "creditScore": credit_score,
        "previousDefault": bool(prev_default),
        "latePayments12m": int(late_payments),
        "loanToIncomeRatio": lti,
    }
    return pd.DataFrame([row], columns=cols), parsed_summary


def evaluate_applicant_with_models(
    payload: dict[str, Any],
    cutoff_threshold: float,
    model_bundle: dict[str, Any],
) -> dict[str, Any]:
    """Run trained classifier and regressor pipelines on a single applicant."""
    X_row, info = build_applicant_feature_row(
        payload,
        model_bundle["reference_stats"],
        model_bundle["feature_columns"],
    )

    classifier = model_bundle["classifier"]
    regressor = model_bundle["regressor"]

    default_prob = float(np.clip(classifier.predict_proba(X_row)[0, 1], 0.0, 1.0))
    raw_score = float(regressor.predict(X_row)[0])
    credit_risk_score = round(float(np.clip(raw_score, 0.0, 100.0)), 2)

    review_floor = max(0.05, cutoff_threshold - 0.12)
    if default_prob >= cutoff_threshold:
        decision = "DECLINE"
    elif default_prob >= review_floor or (info["previousDefault"] and info["debtToIncomeRatio"] >= 0.45):
        decision = "MANUAL REVIEW"
    else:
        decision = "APPROVE"

    if credit_risk_score < 38.0:
        tranche = "Senior"
        tranche_guidance = "Eligible for AAA/AA prime warehouse pool (risk score < 38.0)."
    elif credit_risk_score <= 60.0:
        tranche = "Mezzanine"
        tranche_guidance = "Eligible for BBB/BB mezzanine strip with standard subordination (38.0-60.0)."
    else:
        tranche = "Subordinated"
        tranche_guidance = "Restricted to first-loss equity / retained balance sheet (> 60.0)."

    # Auditable reason codes
    reasons: list[dict[str, str]] = []
    if info["previousDefault"]:
        reasons.append(
            {
                "code": "RC-01",
                "severity": "high",
                "text": "Prior default flag active on bureau file (top historical loss predictor).",
            }
        )
    if info["debtToIncomeRatio"] > 0.45:
        reasons.append(
            {
                "code": "RC-02",
                "severity": "high",
                "text": f"DTI ratio ({info['debtToIncomeRatio']:.2f}) exceeds 0.45 institutional policy guideline.",
            }
        )
    elif info["debtToIncomeRatio"] > 0.35:
        reasons.append(
            {
                "code": "RC-02",
                "severity": "moderate",
                "text": f"DTI ratio ({info['debtToIncomeRatio']:.2f}) sits in elevated 0.35-0.45 watch band.",
            }
        )

    if info["creditScore"] < 580:
        reasons.append(
            {
                "code": "RC-03",
                "severity": "high",
                "text": f"Bureau score ({int(info['creditScore'])}) falls below 580 subprime floor.",
            }
        )
    elif info["creditScore"] < 660:
        reasons.append(
            {
                "code": "RC-03",
                "severity": "moderate",
                "text": f"Bureau score ({int(info['creditScore'])}) is below 660 prime underwriting benchmark.",
            }
        )

    if info["employmentType"] == "Unemployed":
        reasons.append(
            {
                "code": "RC-04",
                "severity": "high",
                "text": "Unemployed segment carries 29.74% portfolio default rate (+10.0pp vs. portfolio avg).",
            }
        )

    if info["latePayments12m"] >= 3:
        reasons.append(
            {
                "code": "RC-05",
                "severity": "high",
                "text": f"{info['latePayments12m']} late payments recorded in trailing 12 months (policy cap: 2).",
            }
        )
    elif info["latePayments12m"] >= 1:
        s = "s" if info["latePayments12m"] > 1 else ""
        reasons.append(
            {
                "code": "RC-05",
                "severity": "moderate",
                "text": f"{info['latePayments12m']} delinquent payment event{s} in trailing 12 months.",
            }
        )

    lti = info["loanToIncomeRatio"]
    if lti > 1.5:
        reasons.append(
            {
                "code": "RC-06",
                "severity": "moderate",
                "text": f"Requested principal is {lti:.2f}x annual income (above 1.50x standard multiple).",
            }
        )

    if len(reasons) < 3 and not info["previousDefault"]:
        reasons.append(
            {
                "code": "MIT-01",
                "severity": "positive",
                "text": "No prior default record on credit bureau history.",
            }
        )
    if len(reasons) < 3 and info["creditScore"] >= 700:
        reasons.append(
            {
                "code": "MIT-02",
                "severity": "positive",
                "text": f"Strong bureau score ({int(info['creditScore'])}) within prime approval band.",
            }
        )
    if len(reasons) < 3 and info["debtToIncomeRatio"] <= 0.35:
        reasons.append(
            {
                "code": "MIT-03",
                "severity": "positive",
                "text": f"Conservative DTI ratio ({info['debtToIncomeRatio']:.2f}) supports debt service capacity.",
            }
        )
    if len(reasons) < 3 and info["latePayments12m"] == 0:
        reasons.append(
            {
                "code": "MIT-04",
                "severity": "positive",
                "text": "Clean 12-month payment history with zero recorded delinquencies.",
            }
        )

    return {
        "defaultProbability": round(default_prob, 4),
        "creditRiskScore": credit_risk_score,
        "decision": decision,
        "tranche": tranche,
        "trancheGuidance": tranche_guidance,
        "loanToIncomeRatio": round(lti, 4),
        "reasonCodes": reasons[:4],
        "classifierModel": model_bundle.get("classifier_name", "Logistic Regression (Balanced)"),
        "regressorModel": model_bundle.get("regressor_name", "Linear Regression"),
    }
