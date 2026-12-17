import { json, withUser } from "@/lib/api-server"
import { GLOBAL_CONFIG_KEY, absenceStatus } from "@/lib/horario-data"
import { loadPlanner } from "@/lib/planner-server"

/** GET /api/faltas: cuántas llevas en cada materia, el máximo y cuántas te quedan (null si la materia no tiene máximo). */
export const GET = () => withUser(async (me) => {
  const p = await loadPlanner(me)
  return json({
    materias: p.subjects.map((s) => {
      const list = p.absences.filter((a) => a.subjectId === s.id)
      const st = absenceStatus(p.subjectConfigs[s.id], p.subjectConfigs[GLOBAL_CONFIG_KEY], list)
      return { id: s.id, nombre: s.name, unidad: st.unit === "hours" ? "horas" : "clases", faltas: st.used, maximo: st.limit, quedan: st.remaining, enRiesgo: st.atRisk, perdida: st.cancelled, fechas: list.map((a) => a.date).sort() }
    }),
  })
})
