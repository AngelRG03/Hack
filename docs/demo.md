# Guion de la demo (3 minutos)

Empresa ficticia: **NovaTech Solutions**. Documentos en `sample-data/`.

## Preparación (antes de subir al escenario)

- [ ] Backend desplegado con `LLM_MODE=bedrock`; `python scripts/check_bedrock.py` responde OK.
- [ ] Abrir la URL de Amplify y entrar como **Ana Torres (Gerencia)**.
- [ ] Proyecto precreado **NovaTech — Soporte técnico** (se crea solo en el primer arranque).
- [ ] Tener a mano `novatech_solicitud.pdf` y `novatech_capacitacion.pdf`.
- [ ] Analizar antes `novatech_capacitacion.pdf`, aprobar sus 3 propuestas y mover **Instalar el entorno de pruebas** a **Bloqueada**. Así GUARDIAN tiene un riesgo preparado.
- [ ] Video de respaldo grabado con el flujo completo. Copia del texto del PDF lista para pegarse.
- [ ] Si Bedrock falla en vivo: botón **Usar análisis de respaldo** (queda identificado como “Respaldo”).

## Guion

| Tiempo | Qué mostrar | Qué decir |
| --- | --- | --- |
| 0:00–0:25 | **Overview**: tareas abiertas, propuestas, riesgos | “Los equipos reciben compromisos en documentos y mensajes. El trabajo administrativo consiste en convertirlos manualmente en tareas.” |
| 0:25–0:55 | **Inbox** → arrastrar `novatech_solicitud.pdf` | “TEAMFLOW guarda el archivo en S3 privado, Bedrock lee la solicitud y extrae acciones, fechas, prioridades y evidencia.” |
| 0:55–1:35 | **Approvals**: tarjetas 1-2-3, evidencia verificada, “Depende de…” | “No solo genera texto: crea propuestas estructuradas y explica de dónde salió cada tarea. ‘Cotizar 30 licencias’ no tiene fecha y el sistema no la inventa.” |
| 1:35–2:05 | Aprobar **Confirmar las especificaciones** → **Project Board** | “El usuario mantiene el control. La propuesta no se convierte en trabajo oficial hasta que alguien la aprueba.” |
| 2:05–2:35 | **Risk Center** (riesgo preparado y requisito sin fecha) | “GUARDIAN detecta dependencias bloqueadas o requisitos sin fecha y explica qué necesita atención y por qué.” |
| 2:35–3:00 | **Arquitectura AWS** y **Activity Log** | “AWS conecta procesamiento, IA, almacenamiento y aplicación. TEAMFLOW transforma información en ejecución trazable.” |

## Qué no prometer

Integraciones con Gmail, Slack, Teams o WhatsApp, OCR de escaneados, asignación automática a personas y multiempresa para producción están en el **roadmap**, no en la demo.
