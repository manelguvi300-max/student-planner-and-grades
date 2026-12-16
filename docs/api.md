# API REST de Mi semestre

Base: `https://misemestre.vercel.app/api` · Respuestas en JSON · Hay que tener la sesión iniciada (cookie); sin ella responde `401`.

| Método | Ruta | Qué hace | Responde |
|---|---|---|---|
| GET | `/horario` | Tus clases del semestre activo | `200 { total, clases }` |
| GET | `/planes` | Tus planes con amigos y grupos | `200 { planes }` |
| POST | `/planes` | Agenda un plan y avisa a los demás | `201 { plan }` |
| GET | `/planes/:id` | Un plan | `200 { plan }` |
| PUT | `/planes/:id` | Cambia un plan (solo quien lo creó) | `200 { plan }` |
| DELETE | `/planes/:id` | Lo elimina para todos (solo quien lo creó) | `204` |

Errores: `{ "error": "texto" }` con `400` (datos inválidos), `401` (sin sesión), `403` (no es tuyo), `404` (no existe) o `500`.

Cuerpo de POST y PUT. `start` y `end` son minutos desde medianoche (840 = 2:00 PM). Va `withId` (un amigo) o `groupId` (un grupo):

```json
{ "title": "Estudiar", "place": "Biblioteca", "date": "2026-12-18", "start": 840, "end": 960, "weekly": false, "withId": "id-del-amigo" }
```

## Probarla

Con la app abierta y la sesión iniciada, en la consola del navegador (F12):

```js
await (await fetch("/api/horario")).json()
await (await fetch("/api/planes")).json()
```

La app usa esta misma API: en F12 → Red, al agendar un plan sale `POST /api/planes` con `201`.

## Cómo está hecha

- Rutas: `app/api/planes/route.ts`, `app/api/planes/[id]/route.ts`, `app/api/horario/route.ts` (Next.js Route Handlers).
- Sesión y respuestas: `lib/api-server.ts` (Better Auth).
- Validación, permisos y base de datos: `app/actions/social.ts` (Drizzle + PostgreSQL).
- Quien la consume: `lib/api-client.ts`, desde `components/plan-dialog.tsx`.
