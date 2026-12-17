import { json, withUser } from "@/lib/api-server"
import { loadSocial } from "@/lib/social-server"

/** GET /api/grupos: tus grupos y quiénes están en cada uno. */
export const GET = () => withUser(async (me) => {
  const s = await loadSocial(me)
  return json({ grupos: s.groups.map((g) => ({ id: g.id, nombre: g.name, administras: g.ownerId === me, integrantes: g.memberIds.map((id) => ({ id, nombre: s.people[id]?.name ?? "" })) })) })
})
