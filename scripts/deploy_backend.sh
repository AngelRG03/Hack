#!/usr/bin/env bash
# Despliega el backend (API Gateway + Lambda + DynamoDB + S3) con AWS SAM.
# Requisitos: AWS CLI configurado (aws configure), AWS SAM CLI, Python 3.12.
# Variables opcionales: AWS_REGION, STACK, BEDROCK_MODEL_ID, LLM_MODE, DEMO_ACCESS_CODE,
#                       ALLOWED_ORIGIN, BUDGET_EMAIL
set -euo pipefail
cd "$(dirname "$0")/.."

STACK="${STACK:-teamflow-ai}"
REGION="${AWS_REGION:-us-east-2}"

params=("LlmMode=${LLM_MODE:-bedrock}" "BedrockModelId=${BEDROCK_MODEL_ID:-amazon.nova-lite-v1:0}")
[[ -n "${DEMO_ACCESS_CODE:-}" ]] && params+=("DemoAccessCode=${DEMO_ACCESS_CODE}")
[[ -n "${ALLOWED_ORIGIN:-}" ]] && params+=("AllowedOrigin=${ALLOWED_ORIGIN}")
[[ -n "${BUDGET_EMAIL:-}" ]] && params+=("BudgetEmail=${BUDGET_EMAIL}")

sam build
sam deploy --stack-name "$STACK" --region "$REGION" --parameter-overrides "${params[@]}"

API_URL=$(aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
  --query "Stacks[0].Outputs[?OutputKey=='ApiUrl'].OutputValue" --output text)
echo "$API_URL" > .api-url
echo
echo "API desplegada: $API_URL"
curl -s "$API_URL/health" && echo
