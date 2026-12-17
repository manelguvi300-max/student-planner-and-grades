import { json, withUser } from "@/lib/api-server"
import { loadPlanner } from "@/lib/planner-server"

/** GET /api/materias: las materias del semestre activo. */
export const GET = () => withUser(async (me) => {
  const { subjects } = await loadPlanner(me)
  return json({ total: subjects.length, materias: subjects.map((s) => ({ id: s.id, nombre: s.name, tipo: s.extra ? "actividad" : "materia", creditos: s.credits ?? null })) })
})
