import { createHmac, randomUUID } from "node:crypto"

/* Registro de actividades de aprendizaje (LRS) con el estándar xAPI 1.0.3. Lo puro: validar y completar una declaración.
   La ruta es app/api/xapi/statements; lo que registra la app sale de lib/actividad.ts. Prueba: lib/xapi.check.ts */

const HOME = "https://misemestre.vercel.app"
export const XAPI_VERSION = "1.0.3"
export const MAX_STATEMENTS = 100

type Obj = Record<string, unknown>
export type Statement = Obj & { id: string; timestamp: string }

/** Quién, sin decir quién: un código que siempre es el mismo para la cuenta y del que no se puede sacar el usuario.
 *  ponytail: depende de BETTER_AUTH_SECRET; si esa clave se cambia, lo registrado antes queda sin dueño. */
export function actorOf(userId: string): string {
  const secret = process.env.BETTER_AUTH_SECRET || process.env.AUTH_SECRET || process.env.BETTER_AUTH_SECRETS // los nombres que acepta Better Auth
  if (!secret) throw new Error("Falta BETTER_AUTH_SECRET")
  return createHmac("sha256", secret).update(`xapi:${userId}`).digest("hex").slice(0, 32)
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isObj = (x: unknown): x is Obj => !!x && typeof x === "object" && !Array.isArray(x)
const isIri = (x: unknown) => typeof x === "string" && x.length <= 500 && /^[a-z][a-z0-9+.-]*:\S+$/i.test(x)
const KNOWN = ["id", "actor", "verb", "object", "result", "context", "timestamp", "stored", "authority", "version"]

/** Revisa una declaración y la deja lista para guardar, o devuelve por qué no sirve. El actor que venga escrito se
 *  ignora: siempre es el código anónimo de la sesión, así nadie registra a nombre de otro ni quedan nombres o correos. */
export function readStatement(raw: unknown, actor: string, now = new Date()): Statement | string {
  if (!isObj(raw)) return "Cada declaración debe ser un objeto JSON."
  const extra = Object.keys(raw).find((k) => !KNOWN.includes(k))
  if (extra) return `La propiedad «${extra.slice(0, 40)}» no es de xAPI.`
  if (raw.id !== undefined && !(typeof raw.id === "string" && UUID.test(raw.id))) return "«id» debe ser un UUID."
  if (!isObj(raw.verb) || !isIri(raw.verb.id)) return "Falta «verb.id» (una dirección que identifica la acción)."
  if (!isObj(raw.object) || !isIri(raw.object.id) || (raw.object.objectType ?? "Activity") !== "Activity") return "Falta «object.id» (una dirección que identifica la actividad)."
  if (raw.result !== undefined && !isObj(raw.result)) return "«result» debe ser un objeto."
  if (raw.context !== undefined && !isObj(raw.context)) return "«context» debe ser un objeto."
  if (raw.timestamp !== undefined && !(typeof raw.timestamp === "string" && /^\d{4}-\d\d-\d\dT/.test(raw.timestamp) && !isNaN(Date.parse(raw.timestamp)))) return "«timestamp» debe ser una fecha ISO 8601."
  const { verb, object, result, context } = raw
  return {
    id: ((raw.id as string) ?? randomUUID()).toLowerCase(),
    actor: { objectType: "Agent", account: { homePage: HOME, name: actor } },
    verb, object, ...(result ? { result } : {}), ...(context ? { context } : {}),
    timestamp: raw.timestamp ? new Date(raw.timestamp as string).toISOString() : now.toISOString(),
    stored: now.toISOString(),
    authority: { objectType: "Agent", account: { homePage: HOME, name: "mi-semestre" } },
    version: XAPI_VERSION,
  }
}
