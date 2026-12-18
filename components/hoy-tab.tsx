"use client"

import { useClock } from "@/lib/use-clock"
import { useState } from "react"
import { diaMes } from "@/components/fechas-semestre"
import { AlertTriangle, ArrowRight, BookCheck, CalendarDays, Check, CheckCircle2, ChevronRight, CircleAlert, ClipboardList, FileUp, Flame, Play, Plus, Timer, UserX } from "lucide-react"
import { Ring } from "@/components/ui/ring"
import { CountUp } from "@/components/ui/count-up"
import { fmtMin } from "@/components/focus"
import { cn, fmt } from "@/lib/utils"
import { useSettings } from "@/lib/settings"
import { SugerirApp } from "@/components/app-android"
import { PlanTag } from "@/components/amigos-parts"
import { addDays, occurrences, ymd, type Plan } from "@/lib/social"
import type { PlanView } from "@/lib/use-social"
import {
  DAYS,
  findKind,
  kindsFromConfigs,
  KIND_COLORS,
  PASSING_GRADE,
  gradeStatus,
  resolveDone,
  absenceStatus,
  generalRule,
  isSideActivity,
  averageOf,
  clashesOf,
  coveredWeight,
  getSubject,
  minutesToLabel,
  subjectVars,
  dailyGoalOf, focusStats, studyFromConfigs,
  type Absence,
  type ClassSession,
  type Exam,
  type Grade,
  type Subject,
  type SubjectConfig,
  activeSemester, enVacaciones, semestersFromConfigs,
} from "@/lib/horario-data"

type Props = {
  subjects: Subject[]
  classes: ClassSession[]
  grades: Record<string, Grade[]>
  exams: Exam[]
  absences: Absence[]
  subjectConfigs: Record<string, SubjectConfig>
  hiddenNotas: string[]
  /** Cambia de vista; `ver` = id del elemento al que hay que llevar */
  onNavigate: (tab: string, ver?: string) => void
  onFocus: () => void
  /** Abre «Armar horario» (desde la oferta de la universidad, en PDF o fotos) */
  onPlan: () => void
  /** Planes con amigos: van en la lista del día */
  plans: PlanView[]
  onOpenPlan: (p: Plan) => void
  /** Abre «¿Cuándo tienes clases?» (fechas del semestre) */
}

const fmtDur = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`)
const dateOf = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d) }
const dayName = (i: number) => (DAYS[i] ?? "").toLowerCase()
/** Lo que se necesita se redondea hacia arriba (mostrar 2,9 cuando hace falta 2,93 haría perder la materia) */
const up = (n: number) => Math.ceil(n * 10 - 1e-6) / 10


/** Título de cada bloque, con un enlace discreto a la vista completa */
function Heading({ id, title, action, onAction }: { id: string; title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between gap-3 px-1">
      <h2 id={id} className="font-semibold">{title}</h2>
      {action && (
        <button type="button" onClick={onAction} className="group flex h-11 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
          {action}
          <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </button>
      )}
    </div>
  )
}

const card = "surface overflow-hidden rounded-xl border bg-card"
// relative: los textos solo para lector de pantalla (sr-only) quedan dentro de la fila y no ensanchan la página
const row = "lift relative flex w-full items-center gap-3 px-4 py-3 text-left"
const tile = "surface lift min-w-0 rounded-xl border bg-card p-4 text-left"

export function HoyTab({ subjects, classes, grades, exams: savedExams, absences, subjectConfigs, hiddenNotas, onNavigate, onFocus, onPlan, plans, onOpenPlan }: Props) {
  const { settings } = useSettings()
  const now = useClock() // el mismo reloj que la cabecera y Horario
  const [allAlerts, setAllAlerts] = useState(false)
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)

  if (!now) return <div className="skeleton h-56 rounded-xl" aria-label="Cargando" />

  const nowMin = now.getHours() * 60 + now.getMinutes()
  const todayIdx = (now.getDay() + 6) % 7 // 0 = lunes … 6 = domingo
  const byStart = (a: ClassSession, b: ClassSession) => a.startTime - b.startTime
  const live = classes.filter((c) => getSubject(subjects, c.subjectId))
  // fuera de las fechas del semestre (vacaciones) no hay clases: la agenda y los planes siguen igual
  const sem = activeSemester(semestersFromConfigs(subjectConfigs))
  const vac = enVacaciones(sem, ymd(now))
  const todays = vac ? [] : live.filter((c) => c.day === todayIdx).sort(byStart)
  const current = todays.find((c) => c.startTime <= nowMin && nowMin < c.endTime)
  const next = todays.find((c) => c.startTime > nowMin)
  const clashes = clashesOf(live)

  // primera clase de los próximos días (cuando hoy ya no hay más)
  let later: { day: number; off: number; cls: ClassSession } | null = null
  if (!current && !next) {
    for (let off = 1; off <= 7 && !later; off++) {
      const d = (todayIdx + off) % 7
      if (enVacaciones(sem, addDays(ymd(now), off))) continue
      const cls = live.filter((c) => c.day === d).sort(byStart)[0]
      if (cls) later = { day: d, off, cls }
    }
  }

  // con el modo automático, lo de la agenda que ya pasó cuenta como hecho (sin cambiar lo guardado)
  const exams = resolveDone(savedExams, settings.eventDone, now)
    .filter((e) => e.subjectId === "" || getSubject(subjects, e.subjectId))
  const kinds = kindsFromConfigs(subjectConfigs)

  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const daysUntil = (s: string) => Math.round((dateOf(s).getTime() - today0) / 86_400_000)
  const byDate = (a: Exam, b: Exam) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99")
  const upcoming = exams.filter((e) => !e.done && daysUntil(e.date) >= 0).sort(byDate)
  const overdue = exams.filter((e) => !e.done && daysUntil(e.date) < 0).sort(byDate)
  const dueLabel = (n: number) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${n} días`)
  const tmin = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : undefined)
  const eventName = (e: Exam) => e.title || getSubject(subjects, e.subjectId)?.name || findKind(kinds, e.kind).name
  const eventColor = (e: Exam) => getSubject(subjects, e.subjectId)?.border ?? KIND_COLORS[findKind(kinds, e.kind).color]

  // notas: la misma cifra que «Tu promedio» en Notas (el acumulado ponderado, por créditos o simple según Ajustes),
  // solo con las materias que cuentan; lo calificado va como dato secundario
  const notas = averageOf(subjects, grades, settings.average === "creditos", hiddenNotas)

  // Para atender: lo atrasado de la agenda, faltas y notas. Siempre con una etiqueta de texto, no solo color.
  type Alert = { id: string; level: "bad" | "warn"; tag: string; title: string; text?: string; tab: string; ver: string }
  const alerts: Alert[] = []
  for (const e of overdue) {
    alerts.push({ id: `e${e.id}`, level: "bad", tag: "Atrasado", title: eventName(e), text: `venció el ${dateOf(e.date).toLocaleDateString("es-CO", { day: "numeric", month: "short" }).replace(/[.,]/g, "").replace(/ de /g, " ")}`, tab: "examenes", ver: e.id })
  }
  let absRisk = 0, absLost = 0, gradeRisk = 0, absLimit = false
  for (const s of subjects) {
    const st = absenceStatus(subjectConfigs[s.id], generalRule(s, subjectConfigs), absences.filter((a) => a.subjectId === s.id))
    if (st.remaining !== null) {
      absLimit = true
      if (st.cancelled) { absLost++; alerts.push({ id: `f${s.id}`, level: "bad", tag: "Perdida por faltas", title: s.name, tab: "faltas", ver: s.id }) }
      else if (st.atRisk) {
        absRisk++
        const text = st.unit === "hours" ? `te quedan ${fmt(st.remaining, st.remaining % 1 ? 1 : 0)} h` : st.remaining === 0 ? "ya no te quedan" : "te queda 1"
        alerts.push({ id: `f${s.id}`, level: "warn", tag: "Faltas", title: s.name, text, tab: "faltas", ver: s.id })
      }
    }
    if (hiddenNotas.includes(s.id) || isSideActivity(s)) continue
    const g = grades[s.id] ?? []
    if (coveredWeight(g) > 0) {
      const plan = gradeStatus(g) // la misma regla que Notas
      if (plan.state === "out" || plan.state === "lost") { gradeRisk++; alerts.push({ id: `n${s.id}`, level: "bad", tag: "Notas", title: s.name, text: `ya no alcanzas el ${fmt(PASSING_GRADE)}`, tab: "notas", ver: s.id }) }
      else if (plan.state === "risk") { gradeRisk++; alerts.push({ id: `n${s.id}`, level: "warn", tag: "Notas", title: s.name, text: `necesitas ${fmt(up(plan.needed))} en el ${plan.remaining} % que falta`, tab: "notas", ver: s.id }) }
    }
  }
  alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "bad" ? -1 : 1))
  const shownAlerts = allAlerts ? alerts : alerts.slice(0, 2)

  if (subjects.length === 0 && classes.length === 0) {
    return (
      <section className={cn(card, "animate-rise px-6 py-12 text-center")}>
        <h2 className="text-xl font-semibold">Empieza por tu horario</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Con tu horario, aquí verás cada día qué clase sigue, lo que se acerca en la agenda y los avisos de notas y faltas.
        </p>
        <div className="mx-auto mt-6 flex max-w-xs flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
          <button type="button" onClick={onPlan}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-opacity hover:opacity-90">
            <FileUp className="size-5" /> Armar con PDF o fotos
          </button>
          <button type="button" onClick={() => onNavigate("horario")}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-input bg-card px-5 font-medium transition-colors hover:bg-muted">
            <Plus className="size-5" /> Agregar clases a mano
          </button>
        </div>
        <p className="mx-auto mt-3 max-w-sm text-xs text-muted-foreground">Sirve tu horario inscrito o la oferta de grupos de tu universidad, en PDF o en fotos. Con la oferta te proponemos combinaciones sin cruces.</p>
      </section>
    )
  }

  // ── Lo que toca ahora ──
  const heroCls = current ?? next ?? later?.cls
  const heroSubject = heroCls ? getSubject(subjects, heroCls.subjectId) : undefined
  const pct = current ? Math.round(((nowMin - current.startTime) / (current.endTime - current.startTime)) * 100) : 0
  const heroLabel = current ? "Ahora" : next ? "Sigue" : later ? (later.off === 1 ? "Próxima clase · mañana" : `Próxima clase · el ${dayName(later.day)}`) : vac ? "Vacaciones" : todays.length ? "Por hoy terminaste las clases" : "Hoy no tienes clases"
  const heroClash = heroCls ? clashes.get(heroCls.id) : undefined

  // ── El día: hoy completo (lo que ya pasó, atenuado); si hoy no hay nada, el siguiente día con clases ──
  const todayEvents = exams.filter((e) => daysUntil(e.date) === 0)
  const plansIn = (days: number) => { const d = addDays(ymd(now), days); return occurrences(plans, d, d).map((o) => o.plan as PlanView) }
  const todayPlans = plansIn(0)
  const showNext = todays.length === 0 && todayEvents.length === 0 && todayPlans.length === 0 && later !== null
  const dayClasses = showNext ? live.filter((c) => c.day === later!.day).sort(byStart) : todays
  const dayEvents = showNext ? upcoming.filter((e) => daysUntil(e.date) === later!.off) : todayEvents
  const dayPlans = showNext ? plansIn(later!.off) : todayPlans
  type Item = { at: number; cls?: ClassSession; ev?: Exam; plan?: PlanView }
  // hoy: solo lo que falta (las clases que ya terminaron y los eventos hechos se van)
  const dayLine: Item[] = [
    ...dayClasses.filter((c) => showNext || c.endTime > nowMin).map((c) => ({ at: c.startTime, cls: c })),
    ...dayEvents.filter((e) => showNext || !e.done).map((e) => ({ at: tmin(e.time) ?? 24 * 60, ev: e })),
    ...dayPlans.filter((p) => showNext || p.end > nowMin).map((p) => ({ at: p.start, plan: p })),
  ].sort((a, b) => a.at - b.at)
  const dayTitle = showNext ? (later!.off === 1 ? "Mañana" : `Tu ${dayName(later!.day)}`) : "Lo que sigue hoy"
  const dayDone = !showNext && dayLine.length === 0 && dayClasses.length + dayEvents.length + dayPlans.length > 0
  // la agenda de al lado no repite lo que ya está en el día
  const agenda = upcoming.filter((e) => !dayEvents.includes(e))
  const teaser = agenda[0]

  // estudio de hoy (Enfoque)
  const { today: studied, streak } = focusStats(studyFromConfigs(subjectConfigs), now)
  const studyGoal = dailyGoalOf(subjectConfigs)
  const goalMet = studied >= studyGoal
  const studyPct = studyGoal > 0 ? Math.min(100, (studied / studyGoal) * 100) : 0

  const faltasTone = absLost ? "bad" : absRisk ? "warn" : "ok"
  const faltasText = absLost || absRisk
    ? [absLost ? `${absLost} perdida${absLost === 1 ? "" : "s"}` : "", absRisk ? `${absRisk} en riesgo` : ""].filter(Boolean).join(" · ")
    : !absences.length ? "Sin faltas" : absLimit ? "Todo en orden" : "Anotadas en total"
  const FaltasIcon = faltasTone === "bad" ? CircleAlert : faltasTone === "warn" ? AlertTriangle : CheckCircle2
  const faltasInk = faltasTone === "bad" ? "text-destructive" : faltasTone === "warn" ? "text-warning" : "text-muted-foreground"

  // La clase de «Ahora/Sigue» se ve como su bloque del Horario: la tarjeta toma el color de la materia (pastel plano en
  // claro; en oscuro, translúcido con borde de color). Al pasar a la siguiente clase, el color cambia con una transición.
  const tint = heroCls && heroSubject ? subjectVars(heroSubject) : undefined
  // texto secundario sobre el color: la misma tinta con menos peso, no el gris de siempre
  const soft = tint ? "opacity-80" : "text-muted-foreground"
  // El contorno de color va como outline: se pinta encima del relleno (con border, el relleno tapaba la curva de las esquinas).
  // 1,6 px y no 1: Chrome redondea el grosor a píxeles reales, y a escala 125 % 1 px queda en uno solo, que en la curva se ve
  // cortado; 1,6 px da 2 píxeles reales a 125 % y a 150 %, y sigue siendo 1 a 100 %.
  const hero = (
    <section aria-labelledby="h-ahora" className={cn(card, tint && "border-0 outline-[1.6px] -outline-offset-[1.6px] outline-[color:var(--sb)] transition-colors duration-700")} style={tint}>
      <div className={cn("p-4 sm:p-6", tint && "subject-fill transition-colors duration-700")}>
        <p className={cn("flex items-center gap-2 text-sm font-medium", vac && !heroCls && "sr-only", current ? (tint ? "" : "text-foreground") : soft)}>
          {current && heroSubject && (
            <span aria-hidden className="relative flex size-2.5">
              <span className="absolute inset-0 animate-ping rounded-full opacity-60" style={{ background: heroSubject.border }} />
              <span className="relative size-2.5 rounded-full" style={{ background: heroSubject.border }} />
            </span>
          )}
          {heroLabel}
        </p>
        {heroCls && heroSubject ? (
          <>
            <h2 id="h-ahora" className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{heroSubject.name}</h2>
            <p className={cn("mt-1", soft)}>
              <span className="num">{label(heroCls.startTime)} – {label(heroCls.endTime)}</span>
              {heroCls.room && ` · ${heroCls.room}`}
            </p>
            {heroClash && (
              <p className={cn("mt-2 flex items-start gap-2 text-sm font-medium", !tint && "text-warning")}>
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                Se cruza con {heroClash.map((c) => getSubject(subjects, c.subjectId)?.name).filter(Boolean).join(" y ")}
              </p>
            )}
            {current ? (
              <div className="mt-4">
                <div className={cn("h-2 overflow-hidden rounded-full", tint ? "bg-current/15" : "bg-foreground/10")} role="progressbar" aria-label="Avance de la clase" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="bar-fill h-full rounded-full transition-[width] duration-1000" style={{ width: `${pct}%`, background: heroSubject.border }} />
                </div>
                <p className="mt-2 text-sm">Termina en <span className="whitespace-nowrap font-semibold">{fmtDur(current.endTime - nowMin)}</span></p>
              </div>
            ) : next ? (
              <p className="mt-3 text-sm">Empieza en <span className="whitespace-nowrap font-semibold">{fmtDur(next.startTime - nowMin)}</span></p>
            ) : null}
          </>
        ) : (
          vac && sem ? (
          <div className="mt-1">
            <h2 id="h-ahora" className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              {sem.desde && ymd(now) < sem.desde ? `Tus clases empiezan el ${diaMes(sem.desde)}` : "Estás de vacaciones"}
            </h2>
            <p className="mt-1 text-muted-foreground">
              {sem.desde && ymd(now) < sem.desde ? "" : `El semestre terminó el ${diaMes(sem.hasta!)}. `}Anota tus planes, citas y viajes: la agenda sigue contigo.
            </p>
            {/* una acción principal (anotar) y una discreta (ver las clases); las fechas se cambian en Horario o en Ajustes */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => onNavigate("examenes", `nuevo:${ymd(now)}`)} className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-4 font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                <Plus className="size-4" /> Anotar algo
              </button>
              <button type="button" onClick={() => onNavigate("horario", "semestre")} className="inline-flex h-11 items-center gap-2 px-2 font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                <CalendarDays className="size-4" /> Ver tus clases del semestre
              </button>
            </div>
          </div>
          ) : (
          <div className="mt-1">
            <p id="h-ahora" className="text-muted-foreground">{live.length === 0 ? "Todavía no hay clases en tu horario." : "Nada más por hoy."}</p>
            {live.length === 0 && (
              <button type="button" onClick={() => onNavigate("horario")} className="mt-3 inline-flex h-11 items-center gap-2 rounded-lg border border-input px-4 font-medium transition-colors hover:bg-muted">
                <Plus className="size-4" /> Agregar clases
              </button>
            )}
          </div>
        ))}
      </div>

      {/* En el teléfono, lo próximo de la agenda en la misma tarjeta */}
      {teaser && (() => {
        const n = daysUntil(teaser.date)
        return (
          <button type="button" onClick={() => onNavigate("examenes", teaser.id)} className={cn("lift relative flex min-h-12 w-full items-center gap-3 border-t px-4 py-3 text-left tight:flex-wrap tight:gap-y-1 lg:hidden",
              // con el marco de color (un contorno por dentro), el fondo al pasar el mouse lo tapaba: la fila queda 2 px adentro
              tint && "mx-0.5 mb-0.5 w-[calc(100%-4px)] rounded-b-[calc(var(--radius-xl)-2px)]")}>
            <ClipboardList aria-hidden className="size-4 shrink-0 text-muted-foreground" /><span className="sr-only">Agenda: </span>
            <span className={cn("shrink-0 text-sm font-semibold", n <= 1 && "text-warning")}>{dueLabel(n)}</span>
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: eventColor(teaser) }} />
            <span className="min-w-0 flex-1 truncate text-sm tight:order-last tight:basis-full">{eventName(teaser)}</span>
            {agenda.length > 1 && <span className="num shrink-0 text-xs text-muted-foreground"><span className="sr-only">y </span>+{agenda.length - 1}</span>}
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )
      })()}
    </section>
  )

  // ── Cifras del semestre: estudio, promedio y faltas ──
  const stats = (
    <div>
      {/* Teléfono: una tarjeta con tres filas (aguantan el texto grande sin partirse en columnas) */}
      <section aria-label="Resumen" className={cn(card, "divide-y md:hidden")}>
        <button type="button" onClick={() => onNavigate("notas")} className={cn(row, "min-h-16")}>
          <BookCheck aria-hidden className="size-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Promedio</span>
            <span className={cn("block text-sm", gradeRisk ? "font-medium text-warning" : "text-muted-foreground")}>
              {notas.avg === null ? "Aún sin notas" : gradeRisk ? `${gradeRisk} en riesgo` : `Acumulado · de lo calificado ${fmt(notas.graded ?? 0, 2)}`}
            </span>
          </span>
          {notas.avg === null
            ? <span className="text-xl font-semibold text-muted-foreground">—</span>
            : <CountUp value={notas.avg} decimals={2} className="num text-xl font-semibold" />}
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <button type="button" onClick={() => onNavigate("faltas")} className={cn(row, "min-h-16")}>
          <UserX aria-hidden className="size-5 shrink-0 text-brand" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Faltas</span>
            <span className={cn("block text-sm", faltasTone !== "ok" ? cn("font-medium", faltasInk) : "text-muted-foreground")}>{faltasText}</span>
          </span>
          <CountUp value={absences.length} className="num text-xl font-semibold" />
          <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
        <div className="flex items-center">
          <button type="button" onClick={onFocus} className={cn(row, "min-h-16 flex-1 pr-2")}>
            <Timer aria-hidden className="size-5 shrink-0 text-brand" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Estudio de hoy</span>
              <span className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <span>{fmtMin(studied)} de {fmtMin(studyGoal)}</span>
                {streak > 1 && <span className="inline-flex items-center gap-0.5"><Flame aria-hidden className="size-3.5 text-warning" />{streak} días</span>}
              </span>
              <span aria-hidden className="mt-2 block h-1.5 overflow-hidden rounded-full bg-foreground/10">
                <span className={cn("bar-fill block h-full rounded-full", goalMet ? "bg-success" : "bg-brand")} style={{ width: `${studyPct}%` }} />
              </span>
            </span>
          </button>
          <button type="button" onClick={onFocus} aria-label={`Estudiar ahora. Hoy llevas ${fmtMin(studied)} de ${fmtMin(studyGoal)}`}
            className="mr-3 grid size-11 shrink-0 place-items-center rounded-full bg-brand/15 text-brand transition">
            <Play className="size-5 translate-x-px fill-current" />
          </button>
        </div>
      </section>

      {/* Tablet y PC: tres mosaicos */}
      <div className="hidden grid-cols-3 gap-3 md:grid">
        <button type="button" onClick={() => onNavigate("notas")} className={tile}>
          <span className="flex items-center justify-between text-sm text-muted-foreground">Promedio <BookCheck aria-hidden className="size-4 text-brand" /></span>
          {notas.avg === null
            ? <span className="mt-1 block text-2xl font-semibold">—</span>
            : <CountUp value={notas.avg} decimals={2} className="mt-1 block text-2xl font-semibold" />}
          <span className="mt-1.5 block text-xs text-muted-foreground">
            {notas.avg === null ? "Aún sin notas" : `Acumulado · de lo calificado ${fmt(notas.graded ?? 0, 2)}`}
          </span>
          {gradeRisk > 0 && <span className="mt-1 flex items-center gap-1 text-xs font-medium text-warning"><AlertTriangle aria-hidden className="size-3.5" />{gradeRisk} {gradeRisk === 1 ? "materia" : "materias"} en riesgo</span>}
        </button>
        <button type="button" onClick={() => onNavigate("faltas")} className={tile}>
          <span className="flex items-center justify-between text-sm text-muted-foreground">Faltas <UserX aria-hidden className="size-4 text-brand" /></span>
          <span className="mt-1 block text-2xl font-semibold"><CountUp value={absences.length} /></span>
          <span className={cn("mt-1.5 flex items-center gap-1 text-xs", faltasTone !== "ok" ? cn("font-medium", faltasInk) : "text-muted-foreground")}>
            {(faltasTone !== "ok" || absLimit) && <FaltasIcon aria-hidden className={cn("size-3.5 shrink-0", faltasTone === "ok" && "text-success")} />}{faltasText}
          </span>
        </button>
        <button type="button" onClick={onFocus} aria-label={`Estudio de hoy: ${fmtMin(studied)} de ${fmtMin(studyGoal)}. Abrir Enfoque`} className={tile}>
          <span className="flex items-center justify-between text-sm text-muted-foreground">Estudio de hoy <Timer aria-hidden className="size-4 text-brand" /></span>
          <span className="mt-1 flex items-center gap-2.5">
            <Ring value={studied / studyGoal} size={30} stroke={4} className={goalMet ? "text-success" : "text-brand"} />
            <span className="whitespace-nowrap text-2xl font-semibold">{fmtMin(studied)}</span>
          </span>
          <span className="mt-1.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
            {goalMet ? "Meta cumplida" : `Meta: ${fmtMin(studyGoal)}`}
            {streak > 1 && <> · <Flame aria-hidden className="size-3.5 text-warning" />{streak} días</>}
          </span>
        </button>
      </div>
    </div>
  )

  const alertList = alerts.length > 0 && (
    <section aria-labelledby="h-atender">
      <Heading id="h-atender" title="Para atender" />
      <ul className={cn(card, "divide-y")}>
        {shownAlerts.map((a) => {
          const Icon = a.level === "bad" ? CircleAlert : AlertTriangle
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onNavigate(a.tab, a.ver)} className={cn(row, "items-start")}>
                <Icon aria-hidden className={cn("mt-0.5 size-[18px] shrink-0", a.level === "bad" ? "text-destructive" : "text-warning")} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{a.title}</span>
                  <span className="block text-sm text-muted-foreground">
                    <span className={cn("font-medium", a.level === "bad" ? "text-destructive" : "text-warning")}>{a.tag}</span>
                    {a.text && ` · ${a.text}`}
                  </span>
                </span>
                <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          )
        })}
        {alerts.length > 2 && (
          <li>
            <button type="button" onClick={() => setAllAlerts((v) => !v)} aria-expanded={allAlerts} className="lift h-12 w-full text-sm font-medium text-muted-foreground hover:text-foreground">
              {allAlerts ? "Ver menos" : `Ver ${alerts.length - 2} más`}
            </button>
          </li>
        )}
      </ul>
    </section>
  )

  // ── El día como lista: hora, barra del color de la materia, y lo que está en curso marcado con texto ──
  const dayList = (
    <section aria-labelledby="h-dia">
      <Heading id="h-dia" title={dayTitle} action="Ver horario" onAction={() => onNavigate("horario")} />
      {dayLine.length === 0 ? (
        <p className={cn(card, "px-4 py-6 text-center text-muted-foreground")}>{dayDone ? "Ya pasó todo lo de hoy." : "Sin clases hoy. Un buen día para ponerte al día."}</p>
      ) : (
        <ol className={cn(card, "divide-y")}>
          {dayLine.map((it, i) => {
            const prev = dayLine[i - 1]
            // «Libre» solo entre dos clases seguidas
            const gap = it.cls && prev?.cls ? it.cls.startTime - prev.cls.endTime : 0
            if (it.plan) {
              const p = it.plan
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => onOpenPlan(p)} className={cn(row, "min-h-16")}>
                    <span className="num w-12 shrink-0 whitespace-nowrap h12:w-20 text-sm font-semibold">{label(p.start)}</span>
                    <span aria-hidden className="h-10 w-1 shrink-0 rounded-full bg-brand" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">hasta <span className="num">{label(p.end)}</span> · {[p.who, p.place].filter(Boolean).join(" · ")}</span>
                      <PlanTag plan={p} className="mt-0.5 text-xs font-medium text-brand" />
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              )
            }
            if (it.ev) {
              const e = it.ev
              const s = getSubject(subjects, e.subjectId)
              const k = findKind(kinds, e.kind)
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => onNavigate("examenes", e.id)} className={cn(row, "min-h-16")}>
                    <span className={cn("num w-12 shrink-0 whitespace-nowrap h12:w-20 text-sm", e.done ? "text-muted-foreground" : "font-semibold")}>{e.time ? label(tmin(e.time)!) : "—"}</span>
                    <span aria-hidden className={cn("size-2.5 shrink-0 rotate-45 rounded-[3px]", e.done && "opacity-40")} style={{ background: eventColor(e) }} />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate font-medium", e.done && "text-muted-foreground line-through")}>{eventName(e)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[k.name, e.title ? s?.name : "", e.weight > 0 ? `${e.weight} %` : ""].filter(Boolean).join(" · ")}</span>
                    </span>
                    {e.done
                      ? <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-success"><Check aria-hidden className="size-4 animate-pop" />Hecho</span>
                      : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                  </button>
                </li>
              )
            }
            const c = it.cls!
            const s = getSubject(subjects, c.subjectId)!
            const state = showNext ? "next" : c.endTime <= nowMin ? "done" : c.startTime <= nowMin ? "now" : "next"
            const clash = clashes.get(c.id)
            return (
              <li key={c.id}>
                {gap >= 30 && <p className="bg-muted/40 px-4 py-1.5 pl-[4.75rem] h12:pl-[6.75rem] text-xs text-muted-foreground">Libre · {fmtDur(gap)}</p>}
                <button type="button" onClick={() => onNavigate("horario", c.id)} className={cn(row, "min-h-16", state === "now" && "bg-foreground/[0.04]")}>
                  <span className={cn("num w-12 shrink-0 whitespace-nowrap h12:w-20 text-sm", state === "done" ? "text-muted-foreground" : "font-semibold")}>{label(c.startTime)}</span>
                  <span aria-hidden className={cn("h-10 w-1 shrink-0 rounded-full", state === "done" && "opacity-40")} style={{ background: s.border }} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate font-medium", state === "done" && "text-muted-foreground")}>
                      {s.name}{state === "done" && <span className="sr-only"> (terminó)</span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      hasta <span className="num">{label(c.endTime)}</span>{c.room && ` · ${c.room}`}
                    </span>
                    {clash && (
                      <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-warning">
                        <AlertTriangle aria-hidden className="size-3.5 shrink-0" />Se cruza con {clash.map((o) => getSubject(subjects, o.subjectId)?.name).filter(Boolean).join(" y ")}
                      </span>
                    )}
                  </span>
                  {state === "now" && (
                    <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-success">
                      <span aria-hidden className="size-1.5 animate-glow rounded-full bg-success" />En curso
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )

  const agendaList = (
    <section aria-labelledby="h-agenda">
      <Heading id="h-agenda" title="Tu agenda" action="Ver agenda" onAction={() => onNavigate("examenes")} />
      {agenda.length === 0 ? (
        <div className={cn(card, "px-4 py-5 text-center")}>
          <p className="text-muted-foreground">Nada programado por ahora.</p>
          <button type="button" onClick={() => onNavigate("examenes")} className="mt-2 inline-flex h-11 items-center gap-1.5 font-semibold underline-offset-4 hover:underline">
            <Plus className="size-4" /> Agregar un examen o entrega
          </button>
        </div>
      ) : (
        <ul className={cn(card, "divide-y")}>
          {agenda.slice(0, 4).map((e) => {
            const s = getSubject(subjects, e.subjectId)
            const k = findKind(kinds, e.kind)
            const n = daysUntil(e.date)
            const d = dateOf(e.date)
            return (
              <li key={e.id}>
                <button type="button" onClick={() => onNavigate("examenes", e.id)} className={row}>
                  <span className="w-10 shrink-0 text-center leading-none">
                    <span className="num block text-lg font-semibold">{d.getDate()}</span>
                    <span className="block text-xs text-muted-foreground">{d.toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span>
                  </span>
                  <span aria-hidden className="h-10 w-1 shrink-0 rounded-full" style={{ background: eventColor(e) }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{eventName(e)}</span>
                    <span className="block truncate text-xs text-muted-foreground">{[k.name, e.title ? s?.name : "", e.weight > 0 ? `${e.weight} %` : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className={cn("shrink-0 text-sm", n <= 1 ? "font-semibold text-warning" : "text-muted-foreground")}>{dueLabel(n)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )

  return (
    <div className="stagger space-y-6">
      {hero}
      {!vac && stats}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {alertList && <div className="lg:hidden">{alertList}</div>}
          {dayList}
        </div>
        <div className="min-w-0 space-y-6">
          {alertList && <div className="max-lg:hidden">{alertList}</div>}
          <div className="max-lg:hidden">{agendaList}</div>
        </div>
      </div>
      <SugerirApp />
    </div>
  )
}
