import { headers } from "next/headers"
import { auth } from "@/lib/auth"

/* Lo común de las rutas REST (/api/planes, /api/horario): sesión obligatoria, respuestas JSON y sin caché. Ver docs/api.md */

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } })

/** Corre la ruta con el id de quien tiene la sesión abierta; sin sesión responde 401. */
export async function withUser(handler: (userId: string) => Promise<Response>): Promise<Response> {
  try {
    const session = await auth.api.getSession({ headers: await headers() })
    return session?.user ? await handler(session.user.id) : json({ error: "Inicia sesión para usar la API." }, 401)
  } catch (e) {
    console.error("api", e)
    return json({ error: "Algo falló en el servidor. Inténtalo de nuevo." }, 500)
  }
}

/** El cuerpo de la petición, o null si no es un objeto JSON. */
export async function bodyOf<T>(req: Request): Promise<T | null> {
  const b = await req.json().catch(() => null)
  return b && typeof b === "object" && !Array.isArray(b) ? (b as T) : null
}
