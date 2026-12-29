#!/usr/bin/env bash
set -euo pipefail

# Idempotent Cloud Run deployment script for VidyaSetu AI (v6.2.0)
# Prerequisites — create these secrets in Google Secret Manager (NEVER commit values):
#   - GEMINI_API_KEY
#   - SESSION_SIGNING_SECRET
#   - TEACHER_ACCESS_PASSPHRASE (optional contingency when Identity Platform is uninitialized)
#
# Grant roles/secretmanager.secretAccessor strictly at each individual secret
# to your Cloud Run runtime service account (least privilege).

: "${GOOGLE_CLOUD_PROJECT:?Set GOOGLE_CLOUD_PROJECT to your GCP project ID}"
REGION="${CLOUD_RUN_REGION:-asia-south1}"
SERVICE_NAME="${CLOUD_RUN_SERVICE:-vidyasetu-ai}"

gcloud run deploy "${SERVICE_NAME}" \
  --project="${GOOGLE_CLOUD_PROJECT}" \
  --region="${REGION}" \
  --source . \
  --execution-environment=gen2 \
  --cpu=2 \
  --memory=2Gi \
  --concurrency=40 \
  --min-instances=0 \
  --max-instances=1 \
  --timeout=3600 \
  --no-use-http2 \
  --no-cpu-throttling \
  --session-affinity \
  --allow-unauthenticated \
  --env-vars-file=cloud-run-env.yaml \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,SESSION_SIGNING_SECRET=SESSION_SIGNING_SECRET:latest,TEACHER_ACCESS_PASSPHRASE=TEACHER_ACCESS_PASSPHRASE:latest" \
  --quiet
