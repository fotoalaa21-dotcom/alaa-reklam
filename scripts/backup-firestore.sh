#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# External Firestore Backup Script (Google Cloud Storage Export)
# ------------------------------------------------------------------------------
# This script is SAFE and READY TO USE — it does NOT enable any paid service
# automatically. Run it only AFTER approving GCS bucket / IAM permissions.
#
# Required env vars (for real run):
#   GCP_PROJECT_ID        e.g. alaa-reklam
#   FIRESTORE_DATABASE_ID e.g. ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae
#   BACKUP_BUCKET         e.g. gs://alaa-reklam-firestore-backups
#
# Usage:
#   DRY_RUN=1 ./scripts/backup-firestore.sh       # Preview command only (default)
#   DRY_RUN=0 ./scripts/backup-firestore.sh       # Execute real gcloud export
#
# Recommended Collections (full DB backup if omitted):
#   users, orders, products, categories, coupons, payment_events,
#   idempotency_keys, subsites_registry, subscription_requests,
#   site_config, settings, admin_settings
#
# Restore to a TEST database (NEVER overwrite production blindly):
#   gcloud firestore import "${BACKUP_BUCKET}/<TIMESTAMP>" \
#     --project="${GCP_PROJECT_ID}" \
#     --database="<TEST_DATABASE_ID>"
# ==============================================================================

PROJECT_ID="${GCP_PROJECT_ID:-alaa-reklam}"
DATABASE_ID="${FIRESTORE_DATABASE_ID:-ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae}"
BUCKET="${BACKUP_BUCKET:-}"
DRY_RUN="${DRY_RUN:-1}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [[ -z "$BUCKET" ]]; then
  echo "ERROR: BACKUP_BUCKET is not set (e.g. gs://alaa-reklam-firestore-backups)." >&2
  echo "No backup was executed and no paid cloud resources were created." >&2
  exit 1
fi

if [[ "$BUCKET" != gs://* ]]; then
  echo "ERROR: BACKUP_BUCKET must start with gs://" >&2
  exit 1
fi

DEST="${BUCKET%/}/firestore-export-${TIMESTAMP}"
CMD=(
  gcloud firestore export "$DEST"
  "--project=${PROJECT_ID}"
  "--database=${DATABASE_ID}"
)

if [[ "$DRY_RUN" != "0" ]]; then
  echo "[DRY_RUN=1] Would execute:"
  printf '  %q' "${CMD[@]}"
  echo ""
  echo "Set DRY_RUN=0 after creating the GCS bucket and granting Datastore Import Export Admin."
  exit 0
fi

echo "Starting Firestore export to ${DEST}..."
"${CMD[@]}"
echo "Firestore export finished: ${DEST}"
