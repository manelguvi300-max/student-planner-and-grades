import { cookies, headers } from "next/headers"
import { auth } from "@/lib/auth"

// Cierre de sesión en el servidor: revoca la sesión y borra SIEMPRE las cookies, aunque la revocación falle.
export async function POST(req: Request) {
  // Solo desde la propia app: otra página no puede cerrarte la sesión con un formulario oculto.
  // Sec-Fetch-Site lo pone el navegador; si falta (navegadores viejos), se compara el Origin con el host.
  const site = req.headers.get("sec-fetch-site")
  const origin = req.headers.get("origin")
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host")
  if (site ? site !== "same-origin" : origin && new URL(origin).host !== host) {
    return Response.json({ ok: false }, { status: 403, headers: { "Cache-Control": "no-store" } })
  }
  try {
    await auth.api.signOut({ headers: await headers() })
  } catch {}
  const jar = await cookies()
  for (const c of jar.getAll()) {
    if (c.name.includes("better-auth")) jar.set(c.name, "", { path: "/", maxAge: 0, secure: true, httpOnly: true, sameSite: "lax" })
  }
  // Sin Clear-Site-Data: con "cache", Chrome retiene la respuesta hasta vaciar todo su disco (en Android, hasta un minuto
  // en «Saliendo…»). No hace falta: las páginas con sesión no se guardan y clearOfflineCache borra las copias de la app.
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } })
}
