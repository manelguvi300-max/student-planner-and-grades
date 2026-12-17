import { json, withUser } from "@/lib/api-server"
import { SETTINGS_ACCOUNT_KEY, accumulatedPoints, averageOf, countsInAverage, gradedAverage } from "@/lib/horario-data"
import { loadPlanner } from "@/lib/planner-server"

const r2 = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100)

/** GET /api/notas: notas por materia y promedio, con las mismas cuentas de la pestaña Notas. */
export const GET = () => withUser(async (me) => {
  const p = await loadPlanner(me)
  const hidden = p.hidden?.notas ?? []
  const visible = p.subjects.filter((s) => !hidden.includes(s.id))
  const { avg, graded } = averageOf(p.subjects, p.grades, p.subjectConfigs[SETTINGS_ACCOUNT_KEY]?.settings?.average !== "simple", hidden)
  return json({
    promedio: r2(avg),
    promedioCalificado: r2(graded),
    materias: visible.map((s) => {
      const list = p.grades[s.id] ?? []
      return { id: s.id, nombre: s.name, cuenta: countsInAverage(s, hidden), acumulado: r2(accumulatedPoints(list)), promedioCalificado: r2(gradedAverage(list)), notas: list.map((g) => ({ nombre: g.name, nota: g.score, porcentaje: g.weight })) }
    }),
  })
})
