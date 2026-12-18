// Lo que leen los widgets de Android (carpeta android/): una foto compacta del semestre activo. Cálculo puro: lib/widget-datos.check.ts
import type { PlannerState } from "@/app/actions/planner"
import {
  COLORS_PALETTE, NO_HIDDEN, PASSING_GRADE, TODO_KINDS, SETTINGS_ACCOUNT_KEY, absenceStatus, accumulatedPoints, averageOf, coveredWeight, dailyGoalOf, findKind, focusStats, generalRule,
  activeSemester, enVacaciones, getSubject, goalPlan, gradedAverage, isSideActivity, kindsFromConfigs, resolveDone, semestersFromConfigs, studyFromConfigs, vividColors, withTimes, minutesToTime,
} from "@/lib/horario-data"
import { normalizeSettings, type Accent } from "@/lib/settings-data"
import { addDays, occurrences, personColors, planPeople, planWith, ymd, type Block, type Social } from "@/lib/social"

const DIAS = 60 // hasta dónde llega la agenda
const MAPA = 20 * 7 // días del mapa de estudio
/** Color de énfasis [claro, oscuro]: los mismos de app/globals.css ([data-accent]), en hexadecimal para Android. */
const ACENTO: Record<Accent, [string, string]> = {
  indigo: ["#4b53c2", "#98a7fa"], blue: ["#1762b6", "#73b6fa"], teal: ["#007277", "#65d2d2"], green: ["#21763c", "#7cd591"],
  orange: ["#aa4d0a", "#f6ab6b"], red: ["#be2132", "#fb817f"], pink: ["#b82771", "#f893bc"], violet: ["#773ac1", "#be9df7"],
}
const r2 = (n: number) => Math.round(n * 100) / 100

/** Fecha cuyos getters locales dan la hora del teléfono (`offset`: minutos al este de UTC), sin importar la zona del servidor. */
export const horaDe = (offset: number, at = new Date()) => new Date(at.getTime() + (offset + at.getTimezoneOffset()) * 60_000)

export function datosWidget(p: PlannerState, social: Social | null, nombre: string, now: Date, horarios: Record<string, Block[]> | null = null) {
  const c = p.subjectConfigs, oculto = p.hidden ?? NO_HIDDEN, hoy = ymd(now), hasta = addDays(hoy, DIAS)
  const ajustes = normalizeSettings(c[SETTINGS_ACCOUNT_KEY]?.settings)
  const sem = semestersFromConfigs(c), kinds = kindsFromConfigs(c)
  const ve = (id: string, lista: string[]) => !lista.includes(id)
  const materias = vividColors(p.subjects).map((s) => ({ id: s.id, n: s.name, bg: s.bg, b: s.border }))

  const agenda = resolveDone(p.exams, ajustes.eventDone, now)
    .filter((e) => !e.done && e.date <= hasta && (e.subjectId === "" || (getSubject(p.subjects, e.subjectId) && ve(e.subjectId, oculto.examenes))))
    .map((e) => {
      // ¿se da por hecho solo al pasar su hora? Entonces el widget lo quita él mismo, aunque no haya internet
      const auto = resolveDone([{ ...e, date: "2000-01-01" }], ajustes.eventDone, now)[0].done === true
      const tipo = findKind(kinds, e.kind)
      return { id: e.id, t: e.title || getSubject(p.subjects, e.subjectId)?.name || tipo.name, m: e.subjectId, k: tipo.name, f: e.date, h: e.time ?? "", ...(auto && { auto }), ...(TODO_KINDS.includes(e.kind) && { tarea: true }), ...(e.weight > 0 && { p: e.weight }) }
    })
  // Planes con amigos: los que no rechazaste, de aquí a dos semanas
  const planes = social ? occurrences(social.plans.filter((x) => x.answers[social.me] !== "no"), hoy, addDays(hoy, 13))
    .map(({ plan, date }) => ({ id: "", t: plan.title, m: "", k: `Plan con ${planWith(plan, social)}`, f: date, h: minutesToTime(plan.start), fin: plan.end, auto: true })) : []

  const enNotas = p.subjects.filter((s) => ve(s.id, oculto.notas) && !isSideActivity(s))
  const prom = averageOf(p.subjects, p.grades, ajustes.average === "creditos", oculto.notas)
  const estudio = studyFromConfigs(c), est = focusStats(estudio, now)
  // Amigos: tú primero y cada amigo con su color (el mismo de la web), su foto y sus clases; y los planes de la semana con quién va
  // en vacaciones el widget no muestra clases. ponytail: se decide con la fecha de hoy; el widget sincroniza cada 4 h,
  // así que el día que empiezan o terminan las clases puede tardar unas horas en cambiar
  const vac = enVacaciones(activeSemester(sem), hoy)
  const clases = withTimes(vac ? [] : p.classes).filter((x) => getSubject(p.subjects, x.subjectId)).sort((a, b) => a.day - b.day || a.startTime - b.startTime)
  const amigos = social && horarios ? (() => {
    const ids = [social.me, ...social.friends], colores = personColors(ids, COLORS_PALETTE)
    const mias: Block[] = clases.map((x) => ({ day: x.day, start: x.startTime, end: x.endTime, name: getSubject(p.subjects, x.subjectId)?.name }))
    return {
      gente: ids.map((id) => ({
        id, n: id === social.me ? "Tú" : social.people[id]?.name ?? "Sin nombre", ...(social.people[id]?.image && { img: social.people[id].image }), bg: colores[id].bg, b: colores[id].border,
        c: (id === social.me ? mias : horarios[id] ?? []).map((x) => [x.day, x.start, x.end, x.name ?? ""]),
      })),
      planes: occurrences(social.plans.filter((x) => x.answers[social.me] !== "no"), hoy, addDays(hoy, 6))
        .map(({ plan, date }) => ({ f: date, i: plan.start, fin: plan.end, t: plan.title, q: planPeople(plan, social).filter((id) => plan.answers[id] !== "no") })),
    }
  })() : null
  const porDia = new Map<string, number>()
  for (const e of estudio) porDia.set(e.d, (porDia.get(e.d) ?? 0) + e.m)
  return {
    v: 1,
    fecha: hoy,
    nombre: nombre.trim().split(/\s+/)[0] ?? "",
    sid: sem.activeId,
    semestre: sem.list.find((s) => s.id === sem.activeId)?.name ?? "",
    h12: ajustes.timeFormat === "12h",
    acento: ACENTO[ajustes.accent] ?? ACENTO.indigo,
    materias,
    clases: clases.map((x) => ({ d: x.day, i: x.startTime, f: x.endTime, m: x.subjectId, s: x.room || "" })),
    agenda: [...agenda, ...planes].sort((a, b) => a.f.localeCompare(b.f) || (a.h || "99").localeCompare(b.h || "99")).slice(0, 60),
    promedio: prom.avg === null ? null : r2(prom.avg),
    calificado: prom.graded === null ? null : r2(prom.graded),
    notas: enNotas.map((s) => {
      const g = p.grades[s.id] ?? [], meta = c[s.id]?.goal ?? PASSING_GRADE, plan = goalPlan(g, meta)
      return g.length ? { m: s.id, a: r2(accumulatedPoints(g)), g: r2(gradedAverage(g) ?? 0), c: r2(coveredWeight(g)), meta, e: plan.state, x: r2(Math.max(0, plan.needed)) } : { m: s.id, meta, e: "vacia" as const }
    }),
    faltas: p.subjects.filter((s) => ve(s.id, oculto.faltas)).map((s) => {
      const a = absenceStatus(c[s.id], generalRule(s, c), p.absences.filter((x) => x.subjectId === s.id))
      return { m: s.id, u: a.used, max: a.limit, hs: a.unit === "hours", e: a.cancelled ? "perdida" : a.atRisk ? "riesgo" : a.limit === null ? "sin" : "bien" }
    }),
    amigos,
    estudio: { hoy: est.today, meta: dailyGoalOf(c), racha: est.streak, dias: est.days.map((x) => x.min), mapa: Array.from({ length: MAPA }, (_, i) => porDia.get(addDays(hoy, i + 1 - MAPA)) ?? 0) },
  }
}
export type DatosWidget = ReturnType<typeof datosWidget>
