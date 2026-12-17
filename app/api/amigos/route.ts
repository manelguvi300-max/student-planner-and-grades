import { requestFriend } from "@/app/actions/social"
import { bodyOf, json, withUser } from "@/lib/api-server"
import { loadSocial } from "@/lib/social-server"
import type { Social } from "@/lib/social"

const view = (s: Social) => {
  const names = (ids: string[]) => ids.map((id) => ({ id, nombre: s.people[id]?.name ?? "" }))
  return { amigos: names(s.friends), recibidas: names(s.incoming), enviadas: names(s.outgoing) }
}

/** GET /api/amigos: tus amigos y las solicitudes pendientes. */
export const GET = () => withUser(async (me) => json(view(await loadSocial(me))))

/** POST /api/amigos { "codigo": "K7MQ-4XP2" }: envía una solicitud (o acepta la que ya te había enviado). */
export const POST = (req: Request) => withUser(async () => {
  const codigo = (await bodyOf<{ codigo: unknown }>(req))?.codigo
  if (typeof codigo !== "string") return json({ error: "Falta el código de tu amigo." }, 400)
  const r = await requestFriend({ code: codigo })
  return "error" in r ? json({ error: "No encontramos ese código." }, 404) : json(view(r.social), 201)
})
