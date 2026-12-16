import { deletePlan, savePlan, type PlanInput } from "@/app/actions/social"
import { bodyOf, json, withUser } from "@/lib/api-server"
import { loadSocial } from "@/lib/social-server"
import type { Plan } from "@/lib/social"

type Ctx = { params: Promise<{ id: string }> }

/** Busca el plan entre los tuyos: 404 si no existe o no estás en él, 403 si lo creó otra persona y quieres cambiarlo. */
const withPlan = ({ params }: Ctx, mine: boolean, handler: (plan: Plan) => Promise<Response>) => withUser(async (me) => {
  const { id } = await params
  const plan = (await loadSocial(me)).plans.find((p) => p.id === id)
  if (!plan) return json({ error: "Ese plan no existe." }, 404)
  if (mine && plan.by !== me) return json({ error: "Solo quien creó el plan puede cambiarlo." }, 403)
  return handler(plan)
})

/** GET /api/planes/:id */
export const GET = (_req: Request, ctx: Ctx) => withPlan(ctx, false, async (plan) => json({ plan }))

/** PUT /api/planes/:id: cambia el plan. */
export const PUT = (req: Request, ctx: Ctx) => withPlan(ctx, true, async ({ id }) => {
  const body = await bodyOf<PlanInput>(req)
  if (!body) return json({ error: "El cuerpo debe ser un objeto JSON." }, 400)
  const r = await savePlan({ ...body, id })
  return "error" in r ? json(r, 400) : json({ plan: r.social.plans.find((p) => p.id === id) })
})

/** DELETE /api/planes/:id: lo elimina para todos. */
export const DELETE = (_req: Request, ctx: Ctx) => withPlan(ctx, true, async ({ id }) => {
  await deletePlan(id)
  return new Response(null, { status: 204 })
})
