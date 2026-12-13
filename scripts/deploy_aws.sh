#!/usr/bin/env bash
# Despliegue completo (backend + frontend) SIN SAM CLI, probado en Windows con Git Bash.
# Requisitos: AWS CLI v2, Python 3.x (con backend/.venv creado), Node 20+.
# Uso:  ./scripts/deploy_aws.sh            -> backend + frontend
#       ./scripts/deploy_aws.sh backend    -> solo backend
#       ./scripts/deploy_aws.sh frontend   -> solo frontend
# Variables opcionales: AWS_PROFILE, AWS_REGION, LLM_MODE, BEDROCK_MODEL_ID, DEMO_ACCESS_CODE
set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_PROFILE="${AWS_PROFILE:-Hackaton}"
export AWS_REGION="${AWS_REGION:-us-east-2}"
STACK="${STACK:-teamflow-ai}"
LLM_MODE="${LLM_MODE:-bedrock}"
MODEL="${BEDROCK_MODEL_ID:-amazon.nova-lite-v1:0}"
WHAT="${1:-all}"
PY="./backend/.venv/Scripts/python"; [[ -x "$PY" ]] || PY="./backend/.venv/bin/python"
export PATH="/c/Program Files/nodejs:$PATH"
clean() { tr -d '\r'; }

ACCOUNT=$(aws sts get-caller-identity --query Account --output text | clean)
ARTIFACTS="teamflow-artifacts-${ACCOUNT}-${AWS_REGION//-/}"
APP_ID=$(aws amplify list-apps --query "apps[?name=='teamflow-ai'].appId | [0]" --output text | clean)
[[ "$APP_ID" == "None" ]] && APP_ID=""
ORIGIN="${ALLOWED_ORIGIN:-${APP_ID:+https://main.$APP_ID.amplifyapp.com}}"

deploy_backend() {
  echo ">> Empaquetando backend (Linux, Python 3.12)"
  rm -rf .build && mkdir -p .build/backend
  grep -v '^#' backend/requirements.txt | grep -v '^boto3' | grep -v '^$' > .build/req.txt
  "$PY" -m pip install -q -r .build/req.txt --target .build/backend \
    --platform manylinux2014_x86_64 --implementation cp --python-version 3.12 --only-binary=:all:
  cp -r backend/app .build/backend/
  find .build/backend -name __pycache__ -type d -exec rm -rf {} +
  sed 's#CodeUri: backend/#CodeUri: .build/backend/#' template.yaml > template.build.yaml

  aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null || {
    aws s3api create-bucket --bucket "$ARTIFACTS" --create-bucket-configuration LocationConstraint="$AWS_REGION" >/dev/null
    aws s3api put-public-access-block --bucket "$ARTIFACTS" --public-access-block-configuration \
      BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  }
  aws cloudformation package --template-file template.build.yaml --s3-bucket "$ARTIFACTS" \
    --s3-prefix teamflow-ai --output-template-file packaged.yaml >/dev/null

  params=("LlmMode=$LLM_MODE" "BedrockModelId=$MODEL")
  [[ -n "$ORIGIN" ]] && params+=("AllowedOrigin=$ORIGIN")
  [[ -n "${DEMO_ACCESS_CODE:-}" ]] && params+=("DemoAccessCode=$DEMO_ACCESS_CODE")
  echo ">> Desplegando stack $STACK en $AWS_REGION"
  aws cloudformation deploy --template-file packaged.yaml --stack-name "$STACK" \
    --capabilities CAPABILITY_IAM CAPABILITY_AUTO_EXPAND --no-fail-on-empty-changeset \
    --parameter-overrides "${params[@]}"
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text | clean > .api-url
  echo ">> API: $(cat .api-url)"; curl -s "$(cat .api-url)/health"; echo
}

deploy_frontend() {
  API_URL=$(clean < .api-url)
  echo ">> Compilando frontend contra $API_URL"
  (cd frontend && npm ci --no-audit --no-fund && VITE_API_URL="$API_URL" npm run build)
  "$PY" -I -c "
import zipfile, os
src = 'frontend/dist'
with zipfile.ZipFile('frontend-dist.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for r, _, fs in os.walk(src):
        for f in fs:
            p = os.path.join(r, f); z.write(p, os.path.relpath(p, src).replace(os.sep, '/'))"

  if [[ -z "$APP_ID" ]]; then
    APP_ID=$(aws amplify create-app --name teamflow-ai --platform WEB --query app.appId --output text | clean)
  fi
  aws amplify get-branch --app-id "$APP_ID" --branch-name main >/dev/null 2>&1 \
    || aws amplify create-branch --app-id "$APP_ID" --branch-name main --stage PRODUCTION >/dev/null
  for J in $(aws amplify list-jobs --app-id "$APP_ID" --branch-name main \
      --query "jobSummaries[?status=='PENDING'].jobId" --output text | clean); do
    aws amplify stop-job --app-id "$APP_ID" --branch-name main --job-id "$J" >/dev/null
  done
  OUT=$(aws amplify create-deployment --app-id "$APP_ID" --branch-name main \
    --query "[jobId, zipUploadUrl]" --output text | clean)
  JOB=$(cut -f1 <<<"$OUT"); URL=$(cut -f2 <<<"$OUT")
  curl --fail -sS -H "Content-Type: application/zip" --upload-file frontend-dist.zip "$URL"
  aws amplify start-deployment --app-id "$APP_ID" --branch-name main --job-id "$JOB" >/dev/null
  for _ in $(seq 1 30); do
    S=$(aws amplify get-job --app-id "$APP_ID" --branch-name main --job-id "$JOB" \
      --query job.summary.status --output text | clean)
    [[ "$S" == SUCCEED || "$S" == FAILED ]] && break; sleep 5
  done
  echo ">> Frontend ($S): https://main.$APP_ID.amplifyapp.com"
  if [[ -z "$ORIGIN" ]]; then echo "   Ejecuta de nuevo 'backend' para cerrar CORS a ese dominio."; fi
}

case "$WHAT" in
  backend) deploy_backend ;;
  frontend) deploy_frontend ;;
  *) deploy_backend; deploy_frontend ;;
esac
