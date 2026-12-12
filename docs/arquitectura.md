# Arquitectura, modelo de datos y contrato JSON

## Flujo de procesamiento

1. React pide `POST /documents/presign`. La API valida el tipo (PDF/TXT) y el tamaño, crea el registro `DOC#` con estado `UPLOADING` y devuelve una URL prefirmada **POST** de S3 (expira en 5 min y fija `Content-Type` y `content-length-range`).
2. El navegador sube el archivo directamente al bucket privado.
3. `POST /documents/{id}/analyze`: la API confirma que el objeto existe, extrae el texto con **pypdf** (si no hay texto digital responde `422 requiere OCR`) y lo limita a `MAX_TEXT_CHARS`.
4. **SCOUT** llama a Bedrock (Converse API) con la herramienta `registrar_analisis` y su esquema JSON. La respuesta se valida con Pydantic y después `verify()` revisa la evidencia literal, las fechas, los roles y las referencias de dependencias.
5. **PLANNER** agrega orden de ejecución, rol y explicación.
6. Las propuestas se guardan en DynamoDB con estado `PENDING_APPROVAL`, y cada paso queda en un `EVENT#`.
7. React muestra las tarjetas de revisión. Al aprobar, una actualización condicional pasa la propuesta a `APPROVED` y crea el registro `TASK#`.
8. `GET /projects/{id}/summary` ejecuta **GUARDIAN** sobre propuestas, tareas y documentos.

## Modelo de datos (tabla única)

| Entidad | PK | SK | Atributos principales |
| --- | --- | --- | --- |
| Organización | `ORG#demo` | `PROFILE` | name, created_at |
| Usuario | `ORG#demo` | `USER#user-01` | name, email, role |
| Proyecto | `ORG#demo` | `PROJECT#proj-01` | name, description, status, created_at |
| Documento | `ORG#demo` | `DOC#doc-…` | project_id, s3_key, filename, content_type, status, summary, missing_information, analysis (motor, modelo, latencia, tokens) |
| Propuesta | `ORG#demo` | `PROPOSAL#prop-…` | project_id, source_doc_id, source_filename, title, description, due_date, due_date_text, priority, suggested_role, evidence, evidence_verified, confidence, depends_on, execution_order, status, decided_by, decided_at |
| Tarea | `ORG#demo` | `TASK#task-…` | project_id, proposal_id, title, assignee, role, due_date, status, priority, depends_on_proposals |
| Evento | `ORG#demo` | `EVENT#<timestamp>#event-…` | actor, action, entity_id, timestamp, details |

Todos los registros incluyen `tenant_id`.

Estados: propuesta `PENDING_APPROVAL | APPROVED | REJECTED`; tarea `TODO | IN_PROGRESS | BLOCKED | DONE`; proyecto `ACTIVE | PAUSED | COMPLETED`; documento `UPLOADING | UPLOADED | ANALYZED | FAILED | NEEDS_OCR`.

## Esquema de salida de SCOUT (tool use)

```json
{
  "type": "object",
  "properties": {
    "summary": {
      "type": "string",
      "description": "Resumen de la solicitud en 1-3 oraciones"
    },
    "reference_date": {
      "type": "string",
      "description": "Fecha de emisión YYYY-MM-DD; omitir si no existe"
    },
    "tasks": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "ref": {
            "type": "string"
          },
          "title": {
            "type": "string"
          },
          "description": {
            "type": "string"
          },
          "due_date": {
            "type": "string",
            "description": "YYYY-MM-DD; omitir si el texto no da la fecha"
          },
          "due_date_text": {
            "type": "string",
            "description": "Expresión literal de la fecha en el texto"
          },
          "priority": {
            "type": "string",
            "enum": [
              "HIGH",
              "MEDIUM",
              "LOW"
            ]
          },
          "suggested_role": {
            "type": "string"
          },
          "evidence": {
            "type": "string"
          },
          "depends_on": {
            "type": "array",
            "items": {
              "type": "string"
            }
          },
          "confidence": {
            "type": "number",
            "description": "Estimación orientativa entre 0 y 1"
          }
        },
        "required": [
          "ref",
          "title",
          "evidence",
          "priority",
          "depends_on",
          "confidence"
        ]
      }
    },
    "missing_information": {
      "type": "array",
      "items": {
        "type": "string"
      }
    }
  },
  "required": [
    "summary",
    "tasks",
    "missing_information"
  ]
}
```

## Ejemplo de análisis (documento `novatech_solicitud`)

También sirve como JSON de respaldo del plan de contingencia: [`sample-data/scout_respaldo_novatech.json`](../sample-data/scout_respaldo_novatech.json).

```json
{
  "summary": "Solicitud de propuesta para NovaTech Solutions. Se identificaron 3 acciones: Preparar propuesta comercial para implementar el servicio de soporte técnico; Cotizar 30 licencias; Confirmar las especificaciones.",
  "reference_date": "2026-12-07",
  "tasks": [
    {
      "ref": "T1",
      "title": "Preparar propuesta comercial para implementar el servicio de soporte técnico",
      "description": "Necesitamos una propuesta comercial para implementar el servicio de soporte técnico. La propuesta debe incluir alcance, cronograma y costos.",
      "due_date": "2026-12-18",
      "due_date_text": "18 de diciembre de 2026",
      "priority": "MEDIUM",
      "suggested_role": "Comercial",
      "evidence": "Necesitamos una propuesta comercial para implementar el servicio de soporte técnico. La propuesta debe incluir alcance, cronograma y costos. El equipo solicita recibir la propuesta el viernes 18 de diciembre de 2026.",
      "depends_on": [
        "T3"
      ],
      "confidence": 0.6
    },
    {
      "ref": "T2",
      "title": "Cotizar 30 licencias",
      "description": "También necesitamos una cotización para 30 licencias.",
      "due_date": null,
      "due_date_text": null,
      "priority": "MEDIUM",
      "suggested_role": "Comercial",
      "evidence": "También necesitamos una cotización para 30 licencias.",
      "depends_on": [],
      "confidence": 0.6
    },
    {
      "ref": "T3",
      "title": "Confirmar las especificaciones",
      "description": "Antes de enviarla, el área técnica debe confirmar las especificaciones.",
      "due_date": null,
      "due_date_text": null,
      "priority": "HIGH",
      "suggested_role": "Técnico",
      "evidence": "Antes de enviarla, el área técnica debe confirmar las especificaciones.",
      "depends_on": [],
      "confidence": 0.6
    }
  ],
  "missing_information": [
    "No se especifica fecha para «Cotizar 30 licencias».",
    "No se especifica fecha para «Confirmar las especificaciones»."
  ]
}
```

## Riesgos que detecta GUARDIAN

| Tipo | Severidad | Condición (solo con evidencia) |
| --- | --- | --- |
| `OVERDUE` | Alta | Fecha límite anterior a hoy y estado distinto de DONE |
| `DUE_SOON` | Media | Vence en 2 días o menos |
| `BLOCKED` | Media | Tarea marcada como BLOCKED |
| `DEPENDENCY_BLOCKED` | Alta | Depende de una tarea bloqueada |
| `DEPENDENCY_REJECTED` | Alta | Depende de una propuesta rechazada |
| `DATE_CONFLICT` | Alta | El requisito vence después que la tarea que lo necesita |
| `DEPENDENCY_NO_DATE` | Media | Tarea con fecha que depende de un requisito sin fecha |
| `ORDER_VIOLATION` | Media | La tarea avanzó mientras su requisito sigue pendiente |
| `MISSING_DATE` | Baja | Tarea aprobada sin fecha límite |
| `MISSING_INFO` | Baja | Dato faltante reportado por SCOUT (distinto de fechas) |
