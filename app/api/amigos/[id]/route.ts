import { removeFriend } from "@/app/actions/social"
import { json, withUser } from "@/lib/api-server"
import { findPair } from "@/lib/social-server"

/** DELETE /api/amigos/:id: quita a un amigo, rechaza su solicitud o cancela la tuya. */
export const DELETE = (_req: Request, { params }: { params: Promise<{ id: string }> }) => withUser(async (me) => {
  const { id } = await params
  if (!(await findPair(me, id))) return json({ error: "Esa persona no está entre tus amigos." }, 404)
  await removeFriend(id)
  return new Response(null, { status: 204 })
})
