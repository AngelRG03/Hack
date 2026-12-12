"""Prueba mínima de Amazon Bedrock (paso 9 del plan): verifica región, permisos y modelo.

Uso:  python scripts/check_bedrock.py [MODEL_ID] [REGION]
"""
import sys
import time

import boto3

model = sys.argv[1] if len(sys.argv) > 1 else "amazon.nova-lite-v1:0"
region = sys.argv[2] if len(sys.argv) > 2 else "us-east-2"
client = boto3.client("bedrock-runtime", region_name=region)
start = time.time()
res = client.converse(
    modelId=model,
    messages=[{"role": "user", "content": [{"text": "Responde solo con la palabra: listo"}]}],
    inferenceConfig={"maxTokens": 10, "temperature": 0},
)
text = res["output"]["message"]["content"][0]["text"]
print(f"OK · modelo={model} · región={region} · {int((time.time() - start) * 1000)} ms · respuesta={text!r}")
