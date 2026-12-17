# API REST de Mi semestre

Base: `https://misemestre.vercel.app/api` · Respuestas en JSON · Hay que tener la sesión iniciada (cookie); sin ella responde `401` (menos `/festivos`, que es pública; `/xapi/about`, que también es pública, y `/widget/hoy` y `/widget/datos`, que piden una clave).

| Método | Ruta | Qué hace | Responde |
|---|---|---|---|
| GET | `/materias` | Tus materias y sus créditos | `200 { total, materias }` |
| GET | `/notas` | Notas por materia y promedio | `200 { promedio, materias }` |
| GET | `/agenda` | Exámenes, entregas y eventos (`?pendientes=1`: solo lo que falta) | `200 { total, eventos }` |
| GET | `/faltas` | Faltas por materia y cuántas te quedan | `200 { materias }` |
| GET | `/amigos` | Amigos y solicitudes pendientes | `200 { amigos, recibidas, enviadas }` |
| POST | `/amigos` | Envía una solicitud con `{ "codigo": "K7MQ-4XP2" }` | `201` |
| DELETE | `/amigos/:id` | Quita a un amigo o cancela una solicitud | `204` |
| GET | `/grupos` | Tus grupos y sus integrantes | `200 { grupos }` |
| GET | `/festivos` | Festivos de Colombia (`?anio=2026`). Pública: no pide sesión. Consume la API [Nager.Date](https://date.nager.at) | `200 { total, festivos }` |
| GET | `/widget/hoy?clave=…` | Clases de hoy y pendientes para el widget del celular. No usa sesión sino la clave `WIDGET_KEY` (variable de Vercel) | `200 { clases, agenda }` |
| GET | `/widget/datos?tz=-300` | Todo lo que muestran los widgets de la app de Android. No usa sesión sino la clave del celular, en `Authorization: Bearer …` | `200 { … }` |
| GET | `/xapi/about` | Versión de xAPI. Pública | `200 { version }` |
| GET | `/xapi/statements` | Tu registro de actividad (LRS) | `200 { statements, more }` |
| POST | `/xapi/statements` | Guarda una declaración o una lista (máx. 100) | `200 [ids]` |
| PUT | `/xapi/statements?statementId=…` | Guarda una con el id que elijas | `204` |
| GET | `/horario` | Tus clases del semestre activo | `200 { total, clases }` |
| GET | `/planes` | Tus planes con amigos y grupos | `200 { planes }` |
| POST | `/planes` | Agenda un plan y avisa a los demás | `201 { plan }` |
| GET | `/planes/:id` | Un plan | `200 { plan }` |
| PUT | `/planes/:id` | Cambia un plan (solo quien lo creó) | `200 { plan }` |
| DELETE | `/planes/:id` | Lo elimina para todos (solo quien lo creó) | `204` |

Errores: `{ "error": "texto" }` con `400` (datos inválidos), `401` (sin sesión), `403` (no es tuyo), `404` (no existe), `500`, o `502` si falla el servicio externo de festivos.

Cuerpo de POST y PUT. `start` y `end` son minutos desde medianoche (840 = 2:00 PM). Va `withId` (un amigo) o `groupId` (un grupo):

```json
{ "title": "Estudiar", "place": "Biblioteca", "date": "2026-12-18", "start": 840, "end": 960, "weekly": false, "withId": "id-del-amigo" }
```

## LRS (xAPI)

Un *Learning Record Store* guarda actividades de aprendizaje con el estándar xAPI 1.0.3: quién, qué hizo y sobre qué. La app registra eventos completados, notas agregadas (sin su valor) y sesiones de Enfoque (con su duración), solo si se activa en Ajustes → Tus datos.

- **Anónimo:** el actor es un código HMAC del usuario. Si el envío trae otro actor, se reemplaza. Cada quien lee solo lo suyo.
- **Filtros de GET:** `statementId`, `verb`, `activity`, `since`, `until`, `limit` (máx. 100), `ascending`. Si hay más, `more` trae la dirección de la página siguiente.
- **Reintentos:** enviar dos veces el mismo `id` no lo duplica; se conserva el primero.
- **No incluye** lo que la app no usa: buscar por `agent` o `registration`, adjuntos, anulaciones (*voiding*) ni las API de estado y perfiles.

```js
await (await fetch("/api/xapi/statements", {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-Experience-API-Version": "1.0.3" },
  body: JSON.stringify({
    verb: { id: "http://adlnet.gov/expapi/verbs/completed", display: { es: "completó" } },
    object: { id: "https://misemestre.vercel.app/xapi/tarea/prueba" },
  }),
})).json()
await (await fetch("/api/xapi/statements?limit=5")).json()
```

## Probarla

Con la app abierta y la sesión iniciada, en la consola del navegador (F12):

```js
await (await fetch("/api/horario")).json()
await (await fetch("/api/planes")).json()
```

La app usa esta misma API: en F12 → Red, al agendar un plan sale `POST /api/planes` con `201`.

## Cómo está hecha

- Rutas: una carpeta por recurso en `app/api/` (Next.js Route Handlers).
- Sesión y respuestas: `lib/api-server.ts` (Better Auth).
- Validación, permisos y base de datos: `app/actions/social.ts` (Drizzle + PostgreSQL).
- LRS: validación y actor anónimo en `lib/xapi.ts`; lo que registra la app, en `lib/actividad.ts`; tabla `xapi_statement`.
- Los planes los consume la app: `lib/api-client.ts`, desde `components/plan-dialog.tsx`.
