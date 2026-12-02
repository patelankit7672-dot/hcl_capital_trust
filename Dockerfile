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

# Build model artifacts using the container's exact Python & scikit-learn versions
RUN python backend/train_models.py

EXPOSE 5000
CMD ["sh", "-c", "gunicorn --chdir backend --bind 0.0.0.0:${PORT:-5000} --workers 2 --timeout 120 app:app"]
