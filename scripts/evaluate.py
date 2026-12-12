"""Mide la calidad de extracción con el conjunto etiquetado de sample-data/eval.

No inventa métricas: reporta solo lo observado y el tamaño de la muestra.

Uso:
  python scripts/evaluate.py --engine fallback            # extractor de respaldo (local)
  python scripts/evaluate.py --engine bedrock             # Bedrock directo (requiere credenciales AWS)
  python scripts/evaluate.py --api https://xxx.execute-api.us-east-2.amazonaws.com [--key CODIGO]
"""
import argparse
import json
import statistics
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))


def run_local(text, filename, engine):
    from app.agents import scout

    started = time.time()
    result, meta = scout.analyze(text, {"name": "Evaluación"}, filename, engine)
    tasks = [{"title": t.title, "due_date": t.due_date, "evidence_verified": t.evidence_verified} for t in result.tasks]
    return tasks, meta.get("latency_ms") or int((time.time() - started) * 1000)


def run_api(text, filename, base, key):
    def call(path, data=None):
        req = urllib.request.Request(base.rstrip("/") + path, method="POST",
                                     data=json.dumps(data).encode() if data else None,
                                     headers={"Content-Type": "application/json", **({"X-Demo-Key": key} if key else {})})
        with urllib.request.urlopen(req, timeout=60) as res:
            return json.loads(res.read())

    doc = call("/documents/text", {"project_id": "proj-01", "title": f"eval-{filename}", "text": text})
    started = time.time()
    out = call(f"/documents/{doc['id']}/analyze")
    tasks = [{"title": p["title"], "due_date": p["due_date"], "evidence_verified": p["evidence_verified"]} for p in out["proposals"]]
    return tasks, int((time.time() - started) * 1000)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=["fallback", "bedrock"], default="fallback")
    ap.add_argument("--api")
    ap.add_argument("--key", default="")
    args = ap.parse_args()

    gold = json.loads((ROOT / "sample-data/eval/esperado.json").read_text(encoding="utf-8"))
    expected_total = found = dates_ok = extracted_total = verified = 0
    latencies = []
    for doc in gold["documentos"]:
        text = (ROOT / "sample-data" / doc["archivo"]).read_text(encoding="utf-8")
        tasks, latency = run_api(text, doc["archivo"], args.api, args.key) if args.api else run_local(text, doc["archivo"], args.engine)
        latencies.append(latency)
        extracted_total += len(tasks)
        verified += sum(1 for t in tasks if t["evidence_verified"])
        for exp in doc["tareas"]:
            expected_total += 1
            match = next((t for t in tasks if all(k.lower() in t["title"].lower() for k in exp["claves"])), None)
            if match:
                found += 1
                dates_ok += int(match["due_date"] == exp["fecha"])
        print(f"- {doc['archivo']}: {len(tasks)} tareas extraídas en {latency} ms")

    print("\nResultados (muestra: %d documentos, %d tareas esperadas)" % (len(gold["documentos"]), expected_total))
    print(f"  Tareas correctamente extraídas: {found}/{expected_total} ({100 * found / expected_total:.0f}%)")
    print(f"  Fechas correctas (incluye null cuando no hay fecha): {dates_ok}/{found}")
    print(f"  Propuestas con evidencia verificable: {verified}/{extracted_total}")
    print(f"  Tiempo de procesamiento por documento: mediana {statistics.median(latencies)} ms")
    print(f"  Motor: {'API ' + args.api if args.api else args.engine}")


if __name__ == "__main__":
    main()
