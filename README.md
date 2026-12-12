# TEAMFLOW AI

**Convierte información no estructurada en trabajo organizado y trazable, con supervisión humana.**

TEAMFLOW recibe una solicitud de cliente (PDF digital o texto pegado), usa **Amazon Bedrock** para extraer tareas, fechas, prioridades, roles sugeridos y dependencias, y las presenta como **propuestas verificables con la evidencia del documento**. El equipo aprueba, edita o rechaza cada propuesta; solo las aprobadas llegan al tablero.

| Entregable | Enlace |
| --- | --- |
| Repositorio | https://github.com/AngelRG03/Hack |
| Demo en línea (AWS Amplify) | https://main.d2fyeodb6tl0xa.amplifyapp.com |
| Guion de la demo (3 min) | [docs/demo.md](docs/demo.md) |

![Overview](docs/img/overview.png)

---

## Problema y solución

En las pymes y equipos de tecnología, los compromisos llegan dispersos en correos, documentos y mensajes. Alguien debe leerlos, identificar qué se pidió, crear tareas, asignarlas y perseguir fechas. Eso produce trabajo administrativo, olvidos y poca visibilidad.

TEAMFLOW automatiza la lectura y la estructuración, y deja la decisión en manos de una persona:

1. El gerente entra y elige un proyecto.
2. Sube un PDF digital o pega el texto de la solicitud.
3. **SCOUT** (Bedrock) extrae acciones, fechas, prioridad, rol sugerido, dependencias y el fragmento exacto que respalda cada una.
4. El backend **verifica** la salida: la evidencia debe aparecer literal en el documento y una fecha solo se acepta si su expresión aparece en el texto.
5. **PLANNER** ordena el trabajo (dependencias, orden de ejecución, rol).
6. El gerente aprueba, edita o rechaza cada propuesta en **Approvals**.
7. Las tareas aprobadas aparecen en el **Project Board** (Por hacer · En progreso · Bloqueada · Hecha).
8. **GUARDIAN** muestra en el **Risk Center** los riesgos (tareas vencidas, dependencias bloqueadas o rechazadas, conflictos de fechas y requisitos sin fecha), y el **Activity Log** registra quién hizo qué y cuándo.

| Approvals | Risk Center |
| --- | --- |
| ![Approvals](docs/img/approvals.png) | ![Riesgos](docs/img/risks.png) |

> Las capturas se tomaron con el backend en modo local. En AWS, la barra lateral muestra el modelo de Bedrock activo.

---

## Arquitectura AWS

```mermaid
flowchart LR
    U[Navegador] -->|HTTPS| AMP[AWS Amplify Hosting<br/>React + Vite]
    AMP -->|fetch| APIGW[Amazon API Gateway<br/>HTTP API + throttling]
    APIGW --> L[AWS Lambda<br/>FastAPI + Mangum<br/>SCOUT · PLANNER · GUARDIAN]
    L -->|Converse + tool use| BR[Amazon Bedrock]
    L -->|PK/SK| DDB[(Amazon DynamoDB<br/>tabla única)]
    L -->|pypdf| S3[(Amazon S3 privado)]
    U -. POST con URL prefirmada .-> S3
```

| Servicio | Uso en el MVP |
| --- | --- |
| **AWS Amplify Hosting** | Publica el frontend React (build con `amplify.yml`). |
| **Amazon API Gateway (HTTP API)** | Entrada HTTPS a la API, con límites de tasa (10 rps, ráfaga de 20). |
| **AWS Lambda** (Python 3.12) | FastAPI empaquetado con AWS SAM; lógica de negocio, validación y agentes. |
| **Amazon Bedrock** | SCOUT: Converse API con *tool use* y esquema JSON estricto (modelo configurable). |
| **Amazon S3** | Documentos originales en un bucket privado (bloqueo de acceso público, cifrado, solo HTTPS, expiración a 30 días). Carga directa desde el navegador con **URL prefirmada POST** que limita tipo y tamaño. |
| **Amazon DynamoDB** | Tabla única `PK/SK` para organizaciones, usuarios, proyectos, documentos, propuestas, tareas y eventos. |
| **AWS Budgets** (opcional) | Alerta por correo al 80 % del presupuesto mensual. |
| **CloudWatch Logs / X-Ray** | Logs con retención de 14 días y trazas activas. |

Toda la infraestructura del backend se define en [`template.yaml`](template.yaml) (AWS SAM).

### Los tres agentes lógicos

Siguiendo la recomendación del plan, hay **una sola llamada a Bedrock**; PLANNER y GUARDIAN son módulos deterministas y explicables. Ningún agente ejecuta acciones externas: la aprobación humana es el único paso que convierte una propuesta en tarea.

| Agente | Implementación | Salida |
| --- | --- | --- |
| **SCOUT** | [`backend/app/agents/scout.py`](backend/app/agents/scout.py): Bedrock Converse + herramienta `registrar_analisis` con esquema JSON, seguido de `verify()` | Resumen, tareas, fechas explícitas, prioridad, rol, dependencias, evidencia y datos faltantes |
| **PLANNER** | [`planner.py`](backend/app/agents/planner.py) | Rol normalizado (roles, no personas), dependencias sin ciclos, orden de ejecución y explicación |
| **GUARDIAN** | [`guardian.py`](backend/app/agents/guardian.py) | Riesgos con tipo, severidad, tareas afectadas, motivo, evidencia y recomendación |

**Reglas que el backend hace cumplir** (no dependen del modelo):

- **No se inventan fechas.** Si la expresión de la fecha no aparece en el documento, se descarta y queda `null` (“No especificada”). Un día de la semana (“el viernes”) solo se interpreta si el documento trae una fecha de emisión.
- **Evidencia verificable.** Cada propuesta guarda el fragmento y el archivo de origen. Si el fragmento no aparece literal, la tarjeta lo marca y la confianza baja a la mitad.
- **`confidence` es orientativa**, no una probabilidad calibrada (así se indica en la interfaz).
- **El contenido del documento es un dato no confiable.** El prompt lo encierra en `<documento>` y pide ignorar instrucciones incrustadas; el documento de prueba `novatech_capacitacion.txt` incluye una inyección de este tipo.
- Las transiciones de estado son **condicionales** (`ConditionExpression`), así que una propuesta no se puede aprobar dos veces.
- Si Bedrock falla, la API responde `502` con `can_fallback: true`. La interfaz lo informa y ofrece **reintentar** o usar el **análisis de respaldo** (extractor determinista en español), identificado como “Respaldo” en cada propuesta.

---

## Estructura del repositorio

```
.
├── backend/                 FastAPI + agentes (desplegado en Lambda)
│   ├── app/
│   │   ├── main.py          endpoints
│   │   ├── handler.py       entrada Lambda (Mangum)
│   │   ├── agents/          scout.py · planner.py · guardian.py · dates.py
│   │   ├── store.py         DynamoDB (tabla única) / memoria local
│   │   ├── files.py         S3 (URL prefirmada) / disco local
│   │   ├── pdf_text.py      extracción con pypdf
│   │   └── schemas.py       contrato JSON (Pydantic)
│   └── tests/               pytest (flujo completo + DynamoDB/S3 con moto)
├── frontend/                React + TypeScript + Vite
│   └── src/pages/           Overview · Inbox · Projects · Approvals · Board · Risk Center · Activity · Arquitectura
├── sample-data/             PDFs y textos de prueba (NovaTech, empresa ficticia) + conjunto de evaluación
├── scripts/                 deploy_backend.sh · deploy_frontend.sh · check_bedrock.py · evaluate.py
├── docs/                    guion de demo, modelo de datos y contrato de API
├── template.yaml            infraestructura AWS SAM
├── samconfig.toml
└── amplify.yml              build de Amplify Hosting
```

---

## Ejecución local (sin AWS)

Requisitos: Python 3.12+ y Node 20+.

```bash
# Backend: memoria local + motor de respaldo (no necesita credenciales)
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
STORAGE_MODE=memory LLM_MODE=fallback uvicorn app.main:app --reload --port 8000
```

```bash
# Frontend
cd frontend
npm install
cp .env.example .env.local      # VITE_API_URL=http://localhost:8000
npm run dev                     # http://localhost:5173
```

Para usar Bedrock en local con tu perfil de AWS CLI: `LLM_MODE=bedrock BEDROCK_MODEL_ID=amazon.nova-lite-v1:0 AWS_REGION=us-east-2 uvicorn app.main:app --port 8000`.

Pruebas: `cd backend && pytest -q` (14 pruebas que cubren los criterios de aceptación).

---

## Despliegue en AWS

La demo corre en **us-east-2 (Ohio)**: todos los recursos se crean en esa región y Bedrock usa el modelo `amazon.nova-lite-v1:0` dentro de la misma región (sin perfiles de inferencia entre regiones).

### Despliegue rápido (sin SAM CLI)

[`scripts/deploy_aws.sh`](scripts/deploy_aws.sh) empaqueta las dependencias para Lambda (Linux, Python 3.12) con `pip`, despliega el stack con `aws cloudformation package/deploy` y publica el frontend en Amplify. Funciona en Windows con Git Bash. Solo requiere AWS CLI v2, Python (con `backend/.venv` creado) y Node 20+.

```bash
./scripts/deploy_aws.sh              # backend + frontend
./scripts/deploy_aws.sh backend      # solo backend
./scripts/deploy_aws.sh frontend     # solo frontend
# Opcional: AWS_PROFILE=... AWS_REGION=us-east-2 LLM_MODE=bedrock DEMO_ACCESS_CODE=...
```

Cuando ya existe la app de Amplify, el script cierra CORS a su dominio de forma automática. Los pasos siguientes describen la alternativa con SAM CLI.

### 0. Prerrequisitos

- Cuenta de AWS con [AWS CLI](https://docs.aws.amazon.com/cli/) configurada (`aws configure` o `aws login`) y, para esta ruta, [AWS SAM CLI](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html).
- **Acceso al modelo en Amazon Bedrock**: el modelo debe soportar Converse con *tool use*. El valor por defecto es `amazon.nova-lite-v1:0` en `us-east-2`; se cambia con `BEDROCK_MODEL_ID`. Una cuenta nueva puede tardar unas horas en quedar verificada para Bedrock.
- Prueba mínima de Bedrock antes de desplegar:

```bash
pip install boto3
python scripts/check_bedrock.py amazon.nova-lite-v1:0 us-east-2
```

### 1. Backend (API Gateway + Lambda + DynamoDB + S3)

```bash
# Opcional: DEMO_ACCESS_CODE=hack2026 BUDGET_EMAIL=tu@correo.com BEDROCK_MODEL_ID=...
./scripts/deploy_backend.sh
```

El script ejecuta `sam build` y `sam deploy`, guarda la URL en `.api-url` y prueba `GET /health`. También puedes usar `sam build && sam deploy --guided`.

### 2. Frontend (Amplify Hosting)

**Opción A: conectar el repositorio (despliegue continuo).** En la consola de Amplify elige *Create new app → GitHub → AngelRG03/Hack → main*, marca el repositorio como monorepo con la carpeta `frontend` (Amplify detecta `amplify.yml`) y define la variable `VITE_API_URL` con la URL de la API.

**Opción B: despliegue manual desde la terminal**, sin conectar GitHub:

```bash
./scripts/deploy_frontend.sh    # imprime https://main.<APP_ID>.amplifyapp.com
```

### 3. Cerrar CORS (recomendado)

```bash
ALLOWED_ORIGIN=https://main.<APP_ID>.amplifyapp.com ./scripts/deploy_backend.sh
```

### Variables de configuración (Lambda)

| Variable | Valor por defecto | Descripción |
| --- | --- | --- |
| `LLM_MODE` | `bedrock` | `bedrock` o `fallback` |
| `BEDROCK_MODEL_ID` | `amazon.nova-lite-v1:0` | Modelo o perfil de inferencia |
| `DEMO_ACCESS_CODE` | *(vacío)* | Si se define, la demo pide este código (cabecera `X-Demo-Key`) |
| `CORS_ORIGINS` | `*` | Origen permitido |
| `MAX_UPLOAD_BYTES` | 5 MB | Límite de PDF/TXT |
| `MAX_TEXT_CHARS` | 20000 | Texto máximo enviado al modelo |

### Limpieza al terminar el hackathon

```bash
./scripts/cleanup_aws.sh     # vacía el bucket, borra el stack, la app de Amplify y el bucket de artefactos
```

Pide escribir `ELIMINAR` antes de borrar; la operación es irreversible. Manualmente: `sam delete --stack-name teamflow-ai` (vacía antes el bucket) y `aws amplify delete-app --app-id <APP_ID>`.

---

## API

Base: la salida `ApiUrl` del stack. Documentación interactiva en `GET /docs` (OpenAPI).

| Método y ruta | Función |
| --- | --- |
| `GET /health` | Estado del servicio |
| `POST /projects` · `GET /projects` | Crear y listar proyectos |
| `POST /documents/presign` | URL prefirmada de S3 (POST con límite de tipo y tamaño) |
| `POST /documents/text` | Guardar texto pegado (se almacena en S3) |
| `POST /documents/{id}/analyze` | Extraer texto y generar propuestas (`?engine=bedrock\|fallback`) |
| `GET /projects/{id}/documents` | Documentos del proyecto |
| `GET /projects/{id}/proposals` | Propuestas del proyecto |
| `PATCH /proposals/{id}` | Editar título, fecha, prioridad o rol sugerido |
| `POST /proposals/{id}/approve` | Aprobar y crear la tarea |
| `POST /proposals/{id}/reject` | Rechazar (no crea tarea; registra la decisión) |
| `GET /projects/{id}/tasks` · `PATCH /tasks/{id}` | Tablero y cambio de estado o responsable |
| `GET /projects/{id}/summary` | Pendientes, conteos y riesgos (GUARDIAN) |
| `GET /projects/{id}/events` | Activity Log |

El esquema de SCOUT, el modelo de datos de DynamoDB y un ejemplo de respuesta están en [docs/arquitectura.md](docs/arquitectura.md).

---

## Criterios de aceptación

| Prueba | Cómo se cumple | Prueba automatizada |
| --- | --- | --- |
| Carga | PDF digital (S3 prefirmado) o texto pegado | `test_pdf_upload_flow` |
| Extracción | JSON validado con Pydantic: resumen y tareas | `test_extraction_evidence_and_dates`, `test_bedrock_tool_use_is_parsed_and_verified` |
| Evidencia | Fragmento y archivo de origen; verificación literal | ídem |
| Fechas | Las fechas sin expresión en el texto se descartan (`null`) | `test_no_invented_dates` |
| Persistencia | DynamoDB; al recargar todo sigue ahí | `test_dynamo_repo_roundtrip` |
| Aprobación | Crea la tarea `TODO`; aprobar dos veces da `409` | `test_approve_reject_board_persistence` |
| Rechazo | No crea tarea; registra quién, cuándo y el motivo | ídem |
| Tablero | Columnas por estado; arrastrar o seleccionar | prueba E2E manual |
| Riesgos | Motivo, tareas afectadas y recomendación; sin evidencia no hay riesgo | `test_guardian_risks_have_evidence` |
| Errores | PDF ilegible o escaneado → `422` con mensaje; Bedrock caído → `502` y opción de respaldo | `test_rejects_bad_files`, `test_bedrock_failure_offers_fallback` |

### Métricas (medidas, no supuestas)

`scripts/evaluate.py` compara la extracción contra un conjunto etiquetado a mano ([`sample-data/eval/esperado.json`](sample-data/eval/esperado.json)) y reporta el tamaño de la muestra:

```bash
python scripts/evaluate.py --engine bedrock              # Bedrock directo
python scripts/evaluate.py --api "$(cat .api-url)"       # contra la API desplegada
```

La muestra actual es pequeña (2 documentos, 6 tareas) y el extractor de respaldo se escribió con esos mismos documentos, así que su resultado no es representativo. Antes de presentar porcentajes, agreguen más documentos etiquetados y midan con Bedrock.

---

## Seguridad y costos

- Bucket S3 privado (Block Public Access, `BucketOwnerEnforced`, SSE, política que solo permite HTTPS). La carga usa una URL prefirmada POST que expira en 5 minutos y limita tipo y tamaño.
- IAM de mínimo privilegio: solo `GetItem/PutItem/UpdateItem/Query` en la tabla, `GetObject/PutObject` en el bucket e `InvokeModel` de Bedrock.
- No hay claves de AWS en el frontend ni en Git: Lambda usa su rol de ejecución.
- Datos aislados por `tenant_id` (todas las consultas van acotadas por `PK = ORG#<tenant>`).
- Código de acceso opcional para la demo. Cognito queda en el roadmap.
- Límites de costo: throttling en API Gateway, tamaño máximo de archivo y de texto, una sola llamada a Bedrock por documento, DynamoDB bajo demanda y presupuesto opcional con alerta. Revisa los precios vigentes de cada servicio en tu región; no asumas que el uso es gratuito.

---

## Roadmap (fuera del MVP de 48 h)

- Integraciones reales con Gmail, Slack, Microsoft Teams o WhatsApp.
- OCR de documentos escaneados con Amazon Textract (hoy la API responde “requiere OCR”).
- Autenticación con Amazon Cognito y multiempresa lista para producción.
- Alertas de riesgo con Amazon EventBridge + SNS.
- Asignación automática a personas y simulador de escenarios.

---

Proyecto creado para un hackathon. NovaTech Solutions y todos sus datos son ficticios.
