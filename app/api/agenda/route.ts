import { json, withUser } from "@/lib/api-server"
import { findKind, getSubject, kindsFromConfigs } from "@/lib/horario-data"
import { loadPlanner } from "@/lib/planner-server"

/** GET /api/agenda: exámenes, entregas y demás eventos, por fecha. Con ?pendientes=1, solo los que faltan por hacer. */
export const GET = (req: Request) => withUser(async (me) => {
  const pending = new URL(req.url).searchParams.get("pendientes") === "1"
  const p = await loadPlanner(me)
  const kinds = kindsFromConfigs(p.subjectConfigs)
  const eventos = p.exams
    .filter((e) => !pending || !e.done)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99"))
    .map((e) => ({ id: e.id, titulo: e.title ?? "", materia: getSubject(p.subjects, e.subjectId)?.name ?? null, tipo: findKind(kinds, e.kind).name, fecha: e.date, hora: e.time ?? null, hecho: !!e.done }))
  return json({ total: eventos.length, eventos })
})
