#!/usr/bin/env bash
# Elimina TODOS los recursos de TeamFlow AI en AWS (irreversible: se pierden documentos, tareas y eventos).
#   - Bucket de documentos (se vacía) y stack CloudFormation (Lambda, API Gateway, DynamoDB, logs)
#   - App de Amplify Hosting
#   - Bucket de artefactos de despliegue
# Uso: ./scripts/cleanup_aws.sh        (pide escribir ELIMINAR para confirmar)
set -euo pipefail
cd "$(dirname "$0")/.."

export AWS_PROFILE="${AWS_PROFILE:-Hackaton}"
export AWS_REGION="${AWS_REGION:-us-east-2}"
STACK="${STACK:-teamflow-ai}"
clean() { tr -d '\r'; }

ACCOUNT=$(aws sts get-caller-identity --query Account --output text | clean)
ARTIFACTS="teamflow-artifacts-${ACCOUNT}-${AWS_REGION//-/}"
DOCS=$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='BucketName'].OutputValue" --output text 2>/dev/null | clean || true)
APP_ID=$(aws amplify list-apps --query "apps[?name=='teamflow-ai'].appId | [0]" --output text | clean)

echo "Proyecto $ACCOUNT, Región $AWS_REGION. Se eliminará:"
echo "  - Stack:              $STACK"
echo "  - Bucket documentos:  ${DOCS:-<no encontrado>}"
echo "  - App Amplify:        ${APP_ID:-<no encontrada>}"
echo "  - Bucket artefactos:  $ARTIFACTS"
read -r -p "Escribe ELIMINAR para continuar: " ok
[[ "$ok" == "ELIMINAR" ]] || { echo "Cancelado."; exit 1; }

if [[ -n "$DOCS" && "$DOCS" != "None" ]]; then
  aws s3 rm "s3://$DOCS" --recursive
fi
aws cloudformation delete-stack --stack-name "$STACK"
echo "Esperando a que se borre el stack..."
aws cloudformation wait stack-delete-complete --stack-name "$STACK"

if [[ -n "$APP_ID" && "$APP_ID" != "None" ]]; then
  aws amplify delete-app --app-id "$APP_ID" >/dev/null
fi
if aws s3api head-bucket --bucket "$ARTIFACTS" 2>/dev/null; then
  aws s3 rb "s3://$ARTIFACTS" --force
fi
rm -f .api-url .amplify-app-id
echo "Listo. Verifica en la consola que no queden recursos en $AWS_REGION."
