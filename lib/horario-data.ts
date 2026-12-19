import type { CSSProperties } from "react"
import type { SavedPlan } from "@/lib/schedule-planner"
import { numFmt } from "@/lib/utils"

/** Un horario de asesoría de un profesor: un día de la semana y una franja (minutos desde medianoche). */
export type OfficeSlot = { id: string; day: number; start: number; end: number }

/**
 * Un profesor. Vive en un directorio propio (no dentro de una materia): así sus datos se escriben una sola vez
 * aunque dé varias materias, y se puede crear antes de asignarle alguna.
 */
export type Teacher = {
  id: string
  name: string
  email?: string
  phone?: string
  office?: string  // oficina / salón
  hours?: string   // nota de asesorías en texto libre ("previa cita por correo")
  slots?: OfficeSlot[] // horarios de asesoría estructurados (alimentan la vista Asesorías)
}

export type Subject = {
  id: string
  name: string
  bg: string
  border: string
  teacherIds?: string[] // profesores asignados (ids del directorio)
  credits?: number // créditos académicos (opcional): ponderan el promedio
  extra?: boolean // actividad extracurricular (sin este dato, materia académica)
  counts?: boolean // si cuenta para el promedio, cuando la persona eligió algo distinto a lo normal (ver countsInAverage)
  // Formatos anteriores (profesores dentro de la materia): se pasan al directorio con migrateTeachers().
  teachers?: Teacher[]
  teacherName?: string
  teacherEmail?: string
  teacherPhone?: string
  officeHours?: string
}

/** El directorio de profesores se guarda dentro de subjectConfigs (misma columna), bajo esta clave reservada. */
export const TEACHERS_KEY = "__teachers"

/* ───────────── Semestres ─────────────
 * El semestre ACTIVO vive en las columnas de siempre (materias, clases, notas…), así que todo el resto de la app no se entera.
 * Los demás semestres se guardan archivados dentro de subjectConfigs[SEMESTERS_KEY] (sin migrar la base de datos).
 * Se comparten entre semestres la regla global de faltas, las categorías y el estudio; los profesores van con cada semestre. */
export const SEMESTERS_KEY = "__semesters"

/** desde/hasta (AAAA-MM-DD): cuándo hay clases. Fuera de ese rango son vacaciones: las clases no salen, la agenda sí. */
export type Semester = { id: string; name: string; desde?: string; hasta?: string }
export type SemesterData = {
  subjects: Subject[]
  classes: ClassSession[]
  grades: Record<string, Grade[]>
  exams: Exam[]
  absences: Absence[]
  subjectConfigs: Record<string, SubjectConfig>
  hidden: HiddenMap
}
export type SemestersMeta = { list: Semester[]; activeId: string; archive: Record<string, SemesterData> }

/** Lo que ya estaba registrado antes de existir los semestres pertenece a este. */
export const DEFAULT_SEMESTER: Semester = { id: "2026-2", name: "2026-2" }

export const semestersFromConfigs = (c: Record<string, SubjectConfig>): SemestersMeta =>
  c[SEMESTERS_KEY]?.semesters ?? { list: [DEFAULT_SEMESTER], activeId: DEFAULT_SEMESTER.id, archive: {} }

export const activeSemester = (m: SemestersMeta): Semester | undefined => m.list.find((s) => s.id === m.activeId)

/** ¿Ese día cae fuera de las fechas de clases? Sin fechas puestas, nunca (el horario vale siempre). */
/** Lo personal que aún no pasa (eventos sin materia, de hoy en adelante): al empezar otro semestre se va con la persona. */
export const planesQueSiguen = (exams: Exam[], hoy: string) => exams.filter((e) => !e.subjectId && e.date >= hoy)
export const enVacaciones = (s: Semester | undefined, fecha: string) => !!s && ((!!s.desde && fecha < s.desde) || (!!s.hasta && fecha > s.hasta))

export const withSemesters = (c: Record<string, SubjectConfig>, semesters: SemestersMeta): Record<string, SubjectConfig> => ({ ...c, [SEMESTERS_KEY]: { semesters } })

/** Siguiente nombre sugerido: 2026-2 → 2027-1, 2026-1 → 2026-2. Si no sigue ese formato, queda vacío. */
export function nextSemesterName(name: string): string {
  const m = /^(\d{4})-([12])$/.exec(name.trim())
  if (!m) return ""
  return m[2] === "1" ? `${m[1]}-2` : `${Number(m[1]) + 1}-1`
}

export const teachersFromConfigs = (c: Record<string, SubjectConfig>): Teacher[] => c[TEACHERS_KEY]?.teachers ?? []
export const withDirectory = (c: Record<string, SubjectConfig>, teachers: Teacher[]): Record<string, SubjectConfig> => ({ ...c, [TEACHERS_KEY]: { teachers } })

/** Profesores asignados a una materia. */
export function teachersOf(s: Subject, directory: Teacher[]): Teacher[] {
  return (s.teacherIds ?? []).map((id) => directory.find((t) => t.id === id)).filter((t): t is Teacher => !!t)
}

/** Materias a las que está asignado un profesor. */
export const subjectsOf = (teacherId: string, subjects: Subject[]) => subjects.filter((s) => s.teacherIds?.includes(teacherId))

/** Pasa los profesores que estaban dentro de cada materia (formato anterior) al directorio. `changed` = hubo algo que migrar. */
export function migrateTeachers(subjects: Subject[], configs: Record<string, SubjectConfig>) {
  const directory = [...teachersFromConfigs(configs)]
  let changed = false
  const next = subjects.map((s) => {
    const old: Teacher[] = s.teachers ?? (s.teacherName || s.teacherEmail || s.teacherPhone || s.officeHours
      ? [{ id: `legacy-${s.id}`, name: s.teacherName ?? "", email: s.teacherEmail, phone: s.teacherPhone, hours: s.officeHours }]
      : [])
    if (!old.length && s.teachers === undefined) return s
    changed = true
    for (const t of old) if (!directory.some((d) => d.id === t.id)) directory.push(t)
    const ids = [...(s.teacherIds ?? [])]
    for (const t of old) if (!ids.includes(t.id)) ids.push(t.id)
    const { teachers: _t, teacherName: _n, teacherEmail: _e, teacherPhone: _p, officeHours: _o, ...rest } = s
    return { ...rest, teacherIds: ids }
  })
  return { subjects: next, configs: changed ? withDirectory(configs, directory) : configs, changed }
}

/** Iniciales para el avatar de un profesor: "María Pérez" → "MP". */
export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?"
}

export type ClassSession = {
  id: string
  subjectId: string
  day: number       // 0=Lunes … 4=Viernes
  startTime: number // minutos desde medianoche, ej: 360 = 6:00
  endTime: number   // minutos desde medianoche, ej: 480 = 8:00
  group: string
  room: string
  teacherId?: string // profesor que da esta clase (de los de la materia)
}

/**
 * Hasta julio de 2026 una clase guardaba su franja de dos horas (`block`: 0 = 6–8, 1 = 8–10…) y no sus horas. Quien no ha
 * vuelto a editar esas clases las tiene así en su cuenta: toda clase guardada pasa por aquí antes de usarse.
 * Si no trae ni horas ni franja, queda de 6 a 8, a la vista para corregirla.
 */
export function withTimes(classes: ClassSession[] | null | undefined): ClassSession[] {
  return (classes ?? []).map((c) => {
    if (Number.isFinite(c.startTime) && Number.isFinite(c.endTime)) return c
    const { block, ...rest } = c as ClassSession & { block?: number }
    const startTime = 360 + (Number(block) || 0) * 120
    return { ...rest, startTime, endTime: startTime + 120 }
  })
}

export type Grade = {
  id: string
  name: string
  score: number
  weight: number
}

export type Exam = {
  id: string
  subjectId: string  // "" = evento sin materia (una reunión, una actividad suelta…)
  date: string
  group: "individual" | "grupal"
  kind: string    // id de una categoría de la agenda (ver EventKind)
  weight: number
  notes?: string
  title?: string  // ej: "Parcial 1"
  time?: string   // "HH:MM"
  end?: string    // "HH:MM" hora de fin (opcional; sin ella dura una hora en el calendario)
  done?: boolean  // ya lo presenté / ya lo entregué
}

/* ───────────── Categorías de la agenda ─────────────
 * Hay unas de fábrica y cada persona puede crear las suyas (nombre + color).
 * Las personalizadas se guardan en subjectConfigs[KINDS_KEY]; se comparten entre semestres. */
export const KINDS_KEY = "__kinds"

// Colores de categoría: variables CSS con un tono por tema (globals.css), legibles como texto y como punto.
export const KIND_COLORS = {
  rose: "var(--k-rose)", orange: "var(--k-orange)", amber: "var(--k-amber)", emerald: "var(--k-emerald)",
  sky: "var(--k-sky)", indigo: "var(--k-indigo)", violet: "var(--k-violet)", slate: "var(--k-slate)",
} as const
export type KindColor = keyof typeof KIND_COLORS

/** personal = lo de fuera de la universidad: no va con materia ni vale nota */
export type EventKind = { id: string; name: string; color: KindColor; builtin?: boolean; personal?: boolean }

export const BUILTIN_KINDS: EventKind[] = [
  { id: "examen", name: "Examen", color: "rose", builtin: true },
  { id: "presentacion", name: "Presentación", color: "violet", builtin: true },
  { id: "tarea", name: "Tarea", color: "amber", builtin: true },
  { id: "entrega", name: "Entrega", color: "orange", builtin: true },
  { id: "reunion", name: "Reunión", color: "sky", builtin: true },
  { id: "actividad", name: "Actividad", color: "emerald", builtin: true },
  // lo de fuera de la universidad (también en vacaciones): sin materia ni nota
  { id: "personal", name: "Personal", color: "slate", builtin: true, personal: true },
  { id: "cita", name: "Cita", color: "sky", builtin: true, personal: true },
  { id: "salida", name: "Salida", color: "emerald", builtin: true, personal: true },
  { id: "viaje", name: "Viaje", color: "indigo", builtin: true, personal: true },
  { id: "cumple", name: "Cumpleaños", color: "rose", builtin: true, personal: true },
  { id: "trabajo", name: "Trabajo", color: "amber", builtin: true, personal: true },
  { id: "deporte", name: "Deporte", color: "orange", builtin: true, personal: true },
]

export const kindsFromConfigs = (c: Record<string, SubjectConfig>): EventKind[] => c[KINDS_KEY]?.kinds ?? []
export const withKinds = (c: Record<string, SubjectConfig>, kinds: EventKind[]): Record<string, SubjectConfig> => ({ ...c, [KINDS_KEY]: { kinds } })

/** Todas las categorías: las de fábrica primero, luego las propias. */
export const allKinds = (custom: EventKind[]): EventKind[] => [...BUILTIN_KINDS, ...custom]

/** Busca una categoría por id; si ya no existe (se borró), se muestra como un evento neutro. */
export const findKind = (custom: EventKind[], id: string): EventKind =>
  allKinds(custom).find((k) => k.id === id) ?? (id === PLAN_KIND.id ? PLAN_KIND : { id, name: "Evento", color: "slate" })
/** Los planes con amigos se ven en la agenda como un tipo más, pero se crean desde Amigos: no salen al elegir el tipo. */
export const PLAN_KIND: EventKind = { id: "__plan", name: "Plan con amigos", color: "indigo" }

/** Tipos que son algo por hacer o entregar: con "eventos" no se dan por hechos solos (que pase la fecha no significa que se entregó). */
/** Lo que se hace y se entrega: lo marcas tú, no se da por hecho solo. */
export const TODO_KINDS = ["tarea", "entrega"]

/**
 * Un evento sin marcar cuenta como hecho cuando ya pasó su hora (o su día, si no tiene hora):
 * "auto" = todos; "eventos" = todos menos tareas y entregas; "manual" = ninguno.
 * Lo que marques o desmarques a mano siempre manda (`done` definido). No cambia los datos guardados.
 */
export function resolveDone(exams: Exam[], mode: "auto" | "eventos" | "manual", now: Date): Exam[] {
  if (mode === "manual") return exams
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  const nowMin = now.getHours() * 60 + now.getMinutes()
  // con hora de fin, pasa cuando termina
  const passed = (e: Exam, t = e.end && e.time && e.end > e.time ? e.end : e.time) => e.date < today || (e.date === today && !!t && Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) <= nowMin)
  return exams.map((e) => (e.done === undefined && passed(e) && (mode === "auto" || !TODO_KINDS.includes(e.kind)) ? { ...e, done: true } : e))
}

export type Absence = {
  id: string
  subjectId: string
  date: string
  hours?: number  // horas que faltó ese día (solo cuando la regla cuenta en horas)
}

/** Cómo se fija el máximo de faltas de una materia. */
export type AbsenceMode = "calc" | "manual" | "none"
/** En qué se cuentan: clases completas (cada falta = 1 clase) u horas (cada falta registra cuántas horas faltó). */
export type AbsenceUnit = "classes" | "hours"

/**
 * Config de faltas. Se guarda en subjectConfigs por id de materia, y la regla GLOBAL
 * (la que usan todas las materias sin regla propia) bajo GLOBAL_CONFIG_KEY.
 */
export const GLOBAL_CONFIG_KEY = "__global"

export type SubjectConfig = {
  teachers?: Teacher[]  // solo en la entrada reservada TEACHERS_KEY: el directorio de profesores
  semesters?: SemestersMeta // solo en la entrada reservada SEMESTERS_KEY: la lista de semestres y los archivados
  kinds?: EventKind[]    // solo en la entrada reservada KINDS_KEY: las categorías propias de la agenda
  settings?: Record<string, unknown> // solo en la entrada reservada SETTINGS_ACCOUNT_KEY: los ajustes de la app
  custom?: boolean       // true = la materia tiene regla propia (mode/percent/maxAbsences); si no, usa la global
  mode?: AbsenceMode     // regla: "calc" | "manual" | "none"
  percent?: number       // regla "calc": % de las HD que se puede faltar (20 por defecto)
  maxAbsences?: number   // regla "manual": máximo escrito a mano (en clases u horas, según unit)
  unit?: AbsenceUnit     // regla: "classes" (por defecto) u "hours"
  directHours?: number   // datos de la materia: HD, horas de trabajo directo
  blockHours?: number    // horas por clase (bloque) con que se divide para contar clases enteras; 2 por defecto
  weeklyHours?: number   // nombre anterior de blockHours (se sigue leyendo)
  goal?: number          // meta de nota de la materia (3.0 por defecto)
  study?: StudyEntry[]   // solo en la entrada reservada STUDY_KEY: el registro del modo enfoque
  plan?: SavedPlan       // solo en la entrada reservada PLAN_KEY: el horario armado desde el PDF
}

/* ───────────── Modo enfoque: registro de estudio ─────────────
 * Una fila por día y materia con los minutos acumulados. Se guarda en subjectConfigs[STUDY_KEY]
 * (se comparte entre semestres; las materias que ya no existen simplemente no se muestran). */
export const STUDY_KEY = "__study"
export type StudyEntry = { d: string; s: string; m: number } // fecha YYYY-MM-DD, id de materia («» = sin materia), minutos

export const studyFromConfigs = (c: Record<string, SubjectConfig>): StudyEntry[] => c[STUDY_KEY]?.study ?? []
export const withStudy = (c: Record<string, SubjectConfig>, study: StudyEntry[]): Record<string, SubjectConfig> => ({ ...c, [STUDY_KEY]: { ...c[STUDY_KEY], study } })
/** Meta diaria de estudio en minutos (se guarda junto al registro, en `goal`). */
export const withStudyGoal = (c: Record<string, SubjectConfig>, goal: number): Record<string, SubjectConfig> => ({ ...c, [STUDY_KEY]: { ...c[STUDY_KEY], goal } })

/** Suma `minutes` al día y materia indicados; descarta lo de hace más de 180 días para que el registro no crezca sin límite. */
export function addStudy(list: StudyEntry[], date: string, subjectId: string, minutes: number): StudyEntry[] {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 180)
  const min = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`
  const kept = list.filter((e) => e.d >= min)
  const i = kept.findIndex((e) => e.d === date && e.s === subjectId)
  if (i < 0) return [...kept, { d: date, s: subjectId, m: minutes }]
  return kept.map((e, j) => (j === i ? { ...e, m: e.m + minutes } : e))
}

export const DEFAULT_DAILY_GOAL = 60
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Lo estudiado hoy, los últimos 7 días y la racha. */
export function focusStats(study: StudyEntry[], now: Date) {
  const byDay = new Map<string, number>()
  for (const e of study) byDay.set(e.d, (byDay.get(e.d) ?? 0) + e.m)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i))
    return { key: day(d), letter: d.toLocaleDateString("es", { weekday: "narrow" }), min: byDay.get(day(d)) ?? 0 }
  })
  const week = new Set(days.map((d) => d.key))
  const bySubject = new Map<string, number>()
  for (const e of study) if (week.has(e.d)) bySubject.set(e.s, (bySubject.get(e.s) ?? 0) + e.m)
  // racha: días seguidos con estudio, contando desde hoy (o desde ayer si hoy aún no hay nada)
  let streak = 0
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!byDay.get(day(d))) d.setDate(d.getDate() - 1)
  while (byDay.get(day(d))) { streak++; d.setDate(d.getDate() - 1) }
  return { today: days[6].min, days, week: days.reduce((n, x) => n + x.min, 0), streak, bySubject: [...bySubject].sort((a, b) => b[1] - a[1]) }
}

export const dailyGoalOf = (c: Record<string, SubjectConfig>) => c[STUDY_KEY]?.goal ?? DEFAULT_DAILY_GOAL

/** Plan para llegar a una meta de nota: qué promedio hace falta en lo que aún no se califica. */
export function goalPlan(grades: Grade[], goal: number) {
  const points = accumulatedPoints(grades)
  const remaining = 100 - coveredWeight(grades)
  const maxPossible = points + (remaining / 100) * 5
  if (remaining <= 0) return { state: points >= goal - 1e-9 ? ("done" as const) : ("lost" as const), needed: 0, points, remaining, maxPossible }
  const needed = (goal - points) / (remaining / 100)
  const state = needed <= 1e-9 ? ("secured" as const) : needed > 5 + 1e-9 ? ("out" as const) : ("open" as const)
  return { state, needed, points, remaining, maxPossible }
}

/** Cómo va una materia frente a la nota mínima. Una sola regla para Notas, Hoy y los avisos:
 *  en riesgo si en lo que falta necesitas más que la mínima (es lo mismo que ir por debajo de ella en lo calificado). */
export type GradeState = "none" | "lost" | "out" | "risk" | "ok" | "secured" | "done"
export function gradeStatus(grades: Grade[], pass = PASSING_GRADE) {
  const graded = gradedAverage(grades)
  const p = goalPlan(grades, pass)
  const state: GradeState = graded === null ? "none" : p.state === "open" ? (p.needed > pass + 1e-9 ? "risk" : "ok") : p.state
  return { ...p, state, graded }
}
/** Perdida, sin alcance o en riesgo: lo que cuenta como «en riesgo» en los resúmenes */
export const needsAttention = (s: GradeState) => s === "risk" || s === "out" || s === "lost"

const STOP = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al", "para", "por", "con", "o", "u"])
const VOWEL = /[aeiouáéíóúü]/i
/** Nombre corto para columnas angostas, sin partir palabras: «Arquitectura de Computadores» → «Arq. Comp.».
 *  Cada palabra larga se corta antes de su segunda vocal (tras una consonante), como se abrevia a mano. */
export function shortName(name: string, keep = 7): string {
  const words = name.split(/\s+/).filter((w) => w && !STOP.has(w.toLowerCase()))
  return words.map((w) => {
    if (w.length <= keep || /\d/.test(w)) return w
    for (let i = 3; i < w.length - 2; i++) if (VOWEL.test(w[i]) && !VOWEL.test(w[i - 1])) return `${w.slice(0, i)}.`
    return w
  }).join(" ")
}

export const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
export const DAY_SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"]

/** Lunes a viernes siempre; el sábado si tiene algo o si lo tiene el domingo (la semana no salta del viernes al domingo).
 *  Con «siete» (Ajustes → Horario → Días de la semana), los siete días siempre. */
export const visibleDays = (used: number[], siete = false) => (siete ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, ...(used.includes(5) || used.includes(6) ? [5] : []), ...(used.includes(6) ? [6] : [])])

/** Día de la semana como lo guarda la app: 0 = lunes … 6 = domingo. */
export const todayIndex = (d = new Date()) => (d.getDay() + 6) % 7

const SMALL_WORDS = new Set(["a", "al", "con", "de", "del", "e", "el", "en", "la", "las", "los", "o", "para", "por", "u", "y"])
/** "CÁLCULO DIFERENCIAL II" → "Cálculo Diferencial II" (solo si viene todo en mayúsculas, como en los PDF de la universidad). */
export function titleCase(name: string) {
  if (name !== name.toUpperCase()) return name
  return name.toLowerCase().replace(/\S+/g, (w, i: number) =>
    /^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(w) ? w.toUpperCase() : i > 0 && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1))
}

// Hora mínima por defecto: 6:00 (360 min), máxima por defecto: 20:00 (1200 min)
export const DEFAULT_START_HOUR = 6
export const DEFAULT_END_HOUR = 20

/** Convierte "HH:MM" a minutos desde medianoche */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number)
  return h * 60 + (m || 0)
}

/** Convierte minutos desde medianoche a "HH:MM" */
export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

export type TimeFormat = "24h" | "12h"

/** Minutos → "6:00" / "8:30" (24 h) o "6:00 AM" / "2:30 PM" (12 h). */
export function minutesToLabel(minutes: number, format: TimeFormat = "24h"): string {
  const h = Math.floor(minutes / 60)
  const mm = String(minutes % 60).padStart(2, "0")
  if (format === "24h") return `${h}:${mm}`
  return `${h % 12 || 12}:${mm} ${h < 12 ? "AM" : "PM"}`
}

/** Etiqueta del eje de horas: "6:00" (24 h) o "6 AM" (12 h). */
export function hourLabel(hour: number, format: TimeFormat = "24h"): string {
  return format === "24h" ? `${hour}:00` : `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`
}

export type ColorSwatch = {
  bg: string
  border: string
}

// Colores principales: pasteles con un toque más de color (80 % el pastel original, 20 % un tono vivo).
// El usuario puede agregar colores personalizados adicionales, que se guardan aparte.
export const COLORS_PALETTE: ColorSwatch[] = [
  { bg: "#fbeab4", border: "#dfb236" }, // crema
  { bg: "#f7a79f", border: "#e36659" }, // salmón
  { bg: "#a8caf0", border: "#5490d7" }, // azul
  { bg: "#cee5f6", border: "#7fb4de" }, // azul claro
  { bg: "#f6c495", border: "#e19349" }, // naranja
  { bg: "#b8dca5", border: "#74b258" }, // verde
  { bg: "#d8caf5", border: "#987cdd" }, // lila
  { bg: "#f6c3d9", border: "#df80ac" }, // rosa
  { bg: "#a9e0d6", border: "#3fa894" }, // menta
  { bg: "#dce8a8", border: "#97ad3a" }, // lima
  { bg: "#e8d5bf", border: "#b08a5f" }, // arena
  { bg: "#cfd6e2", border: "#7c8aa0" }, // pizarra
]

/** Variables CSS para pintar algo con el color de una materia; se usa con la clase "subject-fill" (globals.css),
 *  que en tema oscuro cambia el pastel por un tinte con borde saturado y texto claro. */
export const subjectVars = (s: Pick<Subject, "bg" | "border"> | undefined): CSSProperties =>
  ({ "--sbg": s?.bg ?? "var(--muted)", "--sb": s?.border ?? "var(--border)" }) as CSSProperties

/** Paletas anteriores, en el mismo orden (pastel original y la versión más viva que hubo un momento):
 *  las materias que las usan pasan al tono equivalente de la paleta actual. */
const OLD_PALETTE_BG = [
  ["#fbeec6", "#f5aaa3", "#aecdee", "#d8e7f6", "#f4c79c", "#bcdcab"],
  ["#fdd86a", "#ff9d8f", "#8fbdf6", "#a8dcf5", "#ffb978", "#a6dc8c", "#c8b4f6", "#f8a9cf"],
]
export function vividColors(subjects: Subject[]): Subject[] {
  return subjects.map((s) => {
    const bg = s.bg?.toLowerCase()
    const i = OLD_PALETTE_BG.reduce((found, list) => (found >= 0 ? found : list.indexOf(bg)), -1)
    return i < 0 ? s : { ...s, bg: COLORS_PALETTE[i].bg, border: COLORS_PALETTE[i].border }
  })
}

/* ───────────── Armar horario (desde el PDF de la universidad) ─────────────
 * La oferta leída, lo elegido y los vínculos código → materia viajan con cada semestre, en subjectConfigs[PLAN_KEY]. */
export const PLAN_KEY = "__plan"
export const planFromConfigs = (c: Record<string, SubjectConfig>): SavedPlan | undefined => c[PLAN_KEY]?.plan
export const withPlan = (c: Record<string, SubjectConfig>, plan: SavedPlan | undefined): Record<string, SubjectConfig> => {
  const { [PLAN_KEY]: _old, ...rest } = c
  return plan ? { ...rest, [PLAN_KEY]: { plan } } : rest
}

/** Genera un borde en tono más oscuro/saturado a partir de un color de fondo (hex). */
export function borderFromBg(hex: string): string {
  const clean = hex.replace("#", "")
  if (clean.length !== 6) return hex
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  const darken = (c: number) => Math.max(0, Math.round(c * 0.72))
  const toHex = (c: number) => c.toString(16).padStart(2, "0")
  return `#${toHex(darken(r))}${toHex(darken(g))}${toHex(darken(b))}`
}

/* Ajustes de la app (tema, formato de hora, colores propios…): viven en la cuenta, en subjectConfigs[SETTINGS_ACCOUNT_KEY],
 * compartidos entre semestres. Ver lib/settings.tsx. */
export const SETTINGS_ACCOUNT_KEY = "__settings"
export const withSettings = (c: Record<string, SubjectConfig>, settings: Record<string, unknown>): Record<string, SubjectConfig> =>
  ({ ...c, [SETTINGS_ACCOUNT_KEY]: { settings } })

export const PASSING_GRADE = 3.0
export const FINAL_WEIGHT = 25
export const DEFAULT_CLASSES: ClassSession[] = []

export function getSubject(subjects: Subject[], id: string) {
  return subjects.find((s) => s.id === id)
}

export function accumulatedPoints(grades: Grade[]) {
  return grades.reduce((acc, g) => acc + (g.score * g.weight) / 100, 0)
}

/** Promedio de lo calificado de una materia: la nota media de lo ya evaluado (4,0 si lleva 4,0 en todo lo calificado). */
export function gradedAverage(grades: Grade[]): number | null {
  const w = coveredWeight(grades)
  return w > 0 ? (accumulatedPoints(grades) * 100) / w : null
}

/** ¿Cuenta para el promedio? Manda lo que elija la persona; si no eligió, cuentan las materias académicas que se ven en Notas. */
export const countsInAverage = (s: Subject, hiddenNotas: string[] = []) => s.counts ?? (!s.extra && !hiddenNotas.includes(s.id))
/** Cambia si cuenta; si lo elegido es lo normal no se guarda nada, así sigue al tipo y a lo oculto. */
export const withCounts = (s: Subject, on: boolean, hiddenNotas: string[] = []): Subject => {
  const normal = { ...s, counts: undefined }
  return countsInAverage(normal, hiddenNotas) === on ? normal : { ...s, counts: on }
}
/** Actividad que no cuenta: va aparte en Notas y sus notas no dan avisos. */
export const isSideActivity = (s: Subject) => !!s.extra && !s.counts

/** Resumen de notas del semestre, entre las materias que cuentan (countsInAverage) y ya tienen notas. Con `byCredits` (el ajuste «Promedio»), cada
 *  materia pesa según sus créditos (sin créditos cuenta como 1); si no, todas pesan igual.
 *  - `avg`: promedio de las notas acumuladas (la cifra principal). Lo que aún no te califican cuenta como 0, así que sube
 *    a medida que te califican; con todo calificado, es el promedio real del semestre.
 *  - `graded`: promedio de lo calificado (dato secundario: "de lo que ya te calificaron vas con 3,9"). */
export function averageOf(subjects: Subject[], grades: Record<string, Grade[]>, byCredits = true, hiddenNotas: string[] = []) {
  const graded = subjects.filter((s) => countsInAverage(s, hiddenNotas) && coveredWeight(grades[s.id] ?? []) > 0)
  if (graded.length === 0) return { avg: null as number | null, graded: null as number | null, weighted: false }
  const w = (s: Subject) => (byCredits && s.credits && s.credits > 0 ? s.credits : 1)
  const total = graded.reduce((n, s) => n + w(s), 0)
  return {
    avg: graded.reduce((n, s) => n + accumulatedPoints(grades[s.id]) * w(s), 0) / total,
    graded: graded.reduce((n, s) => n + (gradedAverage(grades[s.id]) ?? 0) * w(s), 0) / total,
    weighted: byCredits && graded.some((s) => s.credits && s.credits > 0),
  }
}

/** Para dibujar lado a lado las clases de un día que se cruzan: columna de cada clase y cuántas columnas tiene su grupo. */
type Timed = Pick<ClassSession, "id" | "startTime" | "endTime">
export function clashColumns(list: Timed[]): Map<string, { col: number; cols: number }> {
  const out = new Map<string, { col: number; cols: number }>()
  const sorted = [...list].sort((a, b) => a.startTime - b.startTime || b.endTime - a.endTime)
  let group: Timed[] = [], ends: number[] = [], groupEnd = -1
  const close = () => { for (const c of group) out.get(c.id)!.cols = ends.length; group = []; ends = [] }
  for (const c of sorted) {
    if (c.startTime >= groupEnd) close()
    let col = ends.findIndex((e) => e <= c.startTime)
    if (col < 0) { col = ends.length; ends.push(c.endTime) } else ends[col] = c.endTime
    out.set(c.id, { col, cols: 1 })
    group.push(c)
    groupEnd = Math.max(groupEnd, c.endTime)
  }
  close()
  return out
}

/** Clases que se cruzan: para cada clase, las otras del mismo día que se solapan con ella. */
export function clashesOf(classes: ClassSession[]): Map<string, ClassSession[]> {
  const out = new Map<string, ClassSession[]>()
  for (const a of classes) {
    const others = classes.filter((b) => b.id !== a.id && b.day === a.day && a.startTime < b.endTime && b.startTime < a.endTime)
    if (others.length) out.set(a.id, others)
  }
  return out
}

export function coveredWeight(grades: Grade[]) {
  return grades.reduce((acc, g) => acc + g.weight, 0)
}

export function neededOnFinal(grades: Grade[], goal = PASSING_GRADE) {
  const points = accumulatedPoints(grades)
  return (goal - points) / (FINAL_WEIGHT / 100)
}

export const DEFAULT_PERCENT = 20
export const DEFAULT_BLOCK_HOURS = 2

/**
 * Faltas permitidas: el % de las HD, en horas. Contadas en clases se divide entre las horas por clase
 * (⌊ % × HD ÷ bloque ⌋); contadas en horas se deja tal cual.
 */
export function calcAbsenceLimit(directHours: number, blockHours: number, percent: number, unit: AbsenceUnit = "classes"): number {
  const hours = (directHours * percent) / 100
  return unit === "hours" ? Math.round(hours * 100) / 100 : Math.floor(hours / blockHours + 1e-9)
}

/** 9.6 → "9,6", 2 → "2" (coma decimal, como se escribe en Colombia) */
export const fmtHours = (n: number) => numFmt("es-CO", { maximumFractionDigits: 2 }).format(n)

/** ¿Tiene la materia su propia regla? (los datos con `mode` y sin `custom` vienen de cuando cada materia se configuraba sola). */
export const hasOwnRule = (cfg?: SubjectConfig) => cfg?.custom ?? cfg?.mode !== undefined

/** ¿Alguna materia de este semestre (o de uno archivado) ya tiene horas o regla? */
const faltasConfigured = (configs: Record<string, SubjectConfig>): boolean =>
  Object.entries(configs).some(([k, c]) => !k.startsWith("__") && (c.directHours || c.blockHours || c.weeklyHours || hasOwnRule(c))) ||
  Object.values(configs[SEMESTERS_KEY]?.semesters?.archive ?? {}).some((a) => faltasConfigured(a.subjectConfigs ?? {}))

/**
 * La regla que sigue una materia si no tiene una propia: la general, o ninguna (solo conteo) si es una actividad.
 * Quien no ha configurado nada empieza en «máximo fijo», sin cálculos; quien ya puso horas o reglas sin tocar la general
 * sigue con el cálculo de siempre (undefined). Al guardar algo, Faltas deja escrita la general para que no cambie sola.
 */
export const generalRule = (s: Subject | undefined, configs: Record<string, SubjectConfig>): SubjectConfig | undefined =>
  s?.extra ? { mode: "none" } : configs[GLOBAL_CONFIG_KEY] ?? (faltasConfigured(configs) ? undefined : { mode: "manual" })

/**
 * Regla efectiva de una materia: la suya si tiene regla propia, si no la global.
 * limit = null cuando no hay máximo (solo conteo) o falta algún dato (needsHours).
 */
export function resolveAbsence(cfg: SubjectConfig | undefined, global: SubjectConfig | undefined) {
  const custom = hasOwnRule(cfg)
  const rule = custom ? cfg! : (global ?? {})
  const mode: AbsenceMode = rule.mode ?? "calc"
  const unit: AbsenceUnit = mode === "none" ? "classes" : (rule.unit ?? "classes")
  const block = cfg?.blockHours || cfg?.weeklyHours || rule.blockHours || rule.weeklyHours || DEFAULT_BLOCK_HOURS
  const base = { mode, custom, unit, block }
  if (mode === "none") return { ...base, limit: null, needsHours: false }
  if (mode === "manual") return { ...base, limit: rule.maxAbsences ?? null, needsHours: false }
  const hd = cfg?.directHours
  if (!hd || hd <= 0) return { ...base, limit: null, needsHours: true }
  return { ...base, limit: calcAbsenceLimit(hd, block, rule.percent || DEFAULT_PERCENT, unit), needsHours: false }
}

/** Regla + lo que lleva gastado de faltas (clases u horas) y si está en riesgo o cancelada. */
export function absenceStatus(cfg: SubjectConfig | undefined, global: SubjectConfig | undefined, list: Absence[]) {
  const r = resolveAbsence(cfg, global)
  const used = r.unit === "hours" ? list.reduce((n, a) => n + (a.hours ?? r.block), 0) : list.length
  const remaining = r.limit === null ? null : Math.round((r.limit - used) * 100) / 100
  const cancelled = remaining !== null && remaining < 0
  // en riesgo: queda menos de una clase (1 clase, o las horas de un bloque)
  const atRisk = remaining !== null && !cancelled && remaining <= (r.unit === "hours" ? r.block : 1)
  return { ...r, used, remaining, cancelled, atRisk }
}

// Materias ocultas por pestaña (Notas, Exámenes, Faltas): se guardan con el planner y se sincronizan.
export type HiddenMap = Record<"notas" | "faltas" | "examenes", string[]>
export const NO_HIDDEN: HiddenMap = { notas: [], faltas: [], examenes: [] }
export function normalizeHidden(raw: unknown): HiddenMap {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof HiddenMap, unknown>>
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [])
  return { notas: list(r.notas), faltas: list(r.faltas), examenes: list(r.examenes) }
}
