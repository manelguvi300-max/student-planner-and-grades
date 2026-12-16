import { savePlan, type PlanInput } from "@/app/actions/social"
import { bodyOf, json, withUser } from "@/lib/api-server"
import { loadSocial } from "@/lib/social-server"

/** GET /api/planes: tus planes con amigos y grupos. */
export const GET = () => withUser(async (me) => json({ planes: (await loadSocial(me)).plans }))

/** POST /api/planes: agenda un plan (y avisa a los demás). */
export const POST = (req: Request) => withUser(async (me) => {
  const body = await bodyOf<PlanInput>(req)
  if (!body) return json({ error: "El cuerpo debe ser un objeto JSON." }, 400)
  const r = await savePlan({ ...body, id: undefined })
  if ("error" in r) return json(r, 400)
  return json({ plan: r.social.plans.filter((p) => p.by === me).at(-1) }, 201) // vienen por orden de creación: el último es el nuevo
})
