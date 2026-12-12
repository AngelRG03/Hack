#!/usr/bin/env bash
# Publica el frontend en AWS Amplify Hosting con despliegue manual (sin conectar GitHub).
# Alternativa recomendada si el repo es tuyo: conectar el repo en la consola de Amplify (usa amplify.yml).
# Requisitos: AWS CLI, Node 20+, zip. Usa la URL guardada en .api-url por deploy_backend.sh
set -euo pipefail
cd "$(dirname "$0")/.."

REGION="${AWS_REGION:-us-east-2}"
APP_NAME="${AMPLIFY_APP_NAME:-teamflow-ai}"
BRANCH="${AMPLIFY_BRANCH:-main}"
API_URL="${VITE_API_URL:-$(cat .api-url 2>/dev/null || true)}"
[[ -z "$API_URL" ]] && { echo "Falta la URL de la API (ejecuta deploy_backend.sh o define VITE_API_URL)"; exit 1; }

echo "Compilando frontend contra $API_URL"
(cd frontend && npm ci && VITE_API_URL="$API_URL" npm run build)
rm -f frontend-dist.zip
(cd frontend/dist && zip -qr ../../frontend-dist.zip .)

APP_ID="${AMPLIFY_APP_ID:-$(aws amplify list-apps --region "$REGION" --query "apps[?name=='$APP_NAME'].appId | [0]" --output text)}"
if [[ -z "$APP_ID" || "$APP_ID" == "None" ]]; then
  APP_ID=$(aws amplify create-app --region "$REGION" --name "$APP_NAME" --platform WEB --query app.appId --output text)
  echo "App de Amplify creada: $APP_ID"
fi
aws amplify get-branch --region "$REGION" --app-id "$APP_ID" --branch-name "$BRANCH" >/dev/null 2>&1 \
  || aws amplify create-branch --region "$REGION" --app-id "$APP_ID" --branch-name "$BRANCH" >/dev/null

read -r JOB_ID UPLOAD_URL < <(aws amplify create-deployment --region "$REGION" --app-id "$APP_ID" \
  --branch-name "$BRANCH" --query "[jobId, zipUploadUrl]" --output text)
curl --fail -sS -H "Content-Type: application/zip" --upload-file frontend-dist.zip "$UPLOAD_URL"
aws amplify start-deployment --region "$REGION" --app-id "$APP_ID" --branch-name "$BRANCH" --job-id "$JOB_ID" >/dev/null

echo
echo "Demo publicada (tarda ~1 min): https://$BRANCH.$APP_ID.amplifyapp.com"
echo "Para restringir CORS: ALLOWED_ORIGIN=https://$BRANCH.$APP_ID.amplifyapp.com ./scripts/deploy_backend.sh"
