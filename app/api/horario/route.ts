import { json, withUser } from "@/lib/api-server"
import { DAYS, getSubject, minutesToTime, withTimes } from "@/lib/horario-data"
import { loadPlanner } from "@/lib/planner-server"

/** GET /api/horario: tus clases del semestre activo, en orden. */
export const GET = () => withUser(async (me) => {
  const p = await loadPlanner(me)
  const clases = withTimes(p.classes)
    .filter((c) => getSubject(p.subjects, c.subjectId))
    .sort((a, b) => a.day - b.day || a.startTime - b.startTime)
    .map((c) => ({ id: c.id, materia: getSubject(p.subjects, c.subjectId)!.name, dia: DAYS[c.day], inicio: minutesToTime(c.startTime), fin: minutesToTime(c.endTime), salon: c.room || "" }))
  return json({ total: clases.length, clases })
})
