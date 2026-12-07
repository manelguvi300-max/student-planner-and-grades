"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, ArrowRight, Check, ChevronRight, CircleAlert, FileUp, Play, Plus } from "lucide-react"
import { dailyGoalOf, focusStats, fmtMin } from "@/components/focus"
import { cn, fmt, fmtDate } from "@/lib/utils"
import { useSettings } from "@/lib/settings"
import {
  DAYS,
  findKind,
  kindsFromConfigs,
  KIND_COLORS,
  PASSING_GRADE,
  goalPlan,
  resolveDone,
  absenceStatus,
  GLOBAL_CONFIG_KEY,
  averageOf,
  clashesOf,
  coveredWeight,
  getSubject,
  minutesToLabel,
  studyFromConfigs,
  type Absence,
  type ClassSession,
  type Exam,
  type Grade,
  type Subject,
  type SubjectConfig,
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
  /** Abre «Armar horario» (desde el PDF de la universidad) */
  onPlan: () => void
}

const fmtDur = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`)
const dateOf = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d) }
const dayName = (i: number) => (DAYS[i] ?? ["Sábado", "Domingo"][i - 5] ?? "").toLowerCase()

/** Fecha/hora actual, refrescada cada 30 s. null hasta montar (evita diferencias servidor/cliente). */
function useNow() {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Título de cada bloque, con un enlace opcional a la vista completa */
function Heading({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-2 flex min-h-11 items-center justify-between gap-3 px-1">
      <h2 className="text-lg font-semibold">{title}</h2>
      {action && (
        <button type="button" onClick={onAction} className="flex h-11 items-center gap-1 rounded-md text-sm font-medium text-brand underline-offset-4 hover:underline">
          {action}
          <ArrowRight className="size-4" />
        </button>
      )}
    </div>
  )
}

const card = "overflow-hidden rounded-xl border bg-card"
const row = "lift flex w-full items-center gap-3 px-4 py-3 text-left"

export function HoyTab({ subjects, classes, grades, exams: savedExams, absences, subjectConfigs, hiddenNotas, onNavigate, onFocus, onPlan }: Props) {
  const { settings } = useSettings()
  const now = useNow()
  const [allAlerts, setAllAlerts] = useState(false)
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)

  if (!now) return <div className="skeleton h-56 rounded-xl" aria-label="Cargando" />

  const nowMin = now.getHours() * 60 + now.getMinutes()
  const todayIdx = (now.getDay() + 6) % 7 // 0 = lunes … 6 = domingo
  const byStart = (a: ClassSession, b: ClassSession) => a.startTime - b.startTime
  const live = classes.filter((c) => getSubject(subjects, c.subjectId))
  const todays = live.filter((c) => c.day === todayIdx).sort(byStart)
  const current = todays.find((c) => c.startTime <= nowMin && nowMin < c.endTime)
  const next = todays.find((c) => c.startTime > nowMin)
  const clashes = clashesOf(live)

  // primera clase de los próximos días (cuando hoy ya no hay más)
  let later: { day: number; off: number; cls: ClassSession } | null = null
  if (!current && !next) {
    for (let off = 1; off <= 7 && !later; off++) {
      const d = (todayIdx + off) % 7
      const cls = live.filter((c) => c.day === d).sort(byStart)[0]
      if (cls) later = { day: d, off, cls }
    }
  }

  // con el modo automático, lo de la agenda que ya pasó cuenta como hecho (sin cambiar lo guardado)
  const exams = resolveDone(savedExams, settings.eventDone === "auto", now)
    .filter((e) => e.subjectId === "" || getSubject(subjects, e.subjectId))
  const kinds = kindsFromConfigs(subjectConfigs)

  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const daysUntil = (s: string) => Math.round((dateOf(s).getTime() - today0) / 86_400_000)
  const byDate = (a: Exam, b: Exam) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99")
  const upcoming = exams.filter((e) => !e.done && daysUntil(e.date) >= 0).sort(byDate)
  const overdue = exams.filter((e) => !e.done && daysUntil(e.date) < 0).sort(byDate)
  const dueLabel = (n: number) => (n === 0 ? "Hoy" : n === 1 ? "Mañana" : `En ${n} días`)

  // notas: promedio de lo calificado (cifra principal) y acumulado, sin contar las materias ocultas en Notas
  const notas = averageOf(subjects.filter((s) => !hiddenNotas.includes(s.id)), grades)

  // Para atender: lo atrasado de la agenda, faltas y notas. Siempre con etiqueta de texto, no solo color.
  type Alert = { id: string; level: "bad" | "warn"; tag: string; title: string; text: string; tab: string; ver: string }
  const alerts: Alert[] = []
  for (const e of overdue) {
    const s = getSubject(subjects, e.subjectId)
    alerts.push({ id: `e${e.id}`, level: "bad", tag: "Atrasado", title: e.title || s?.name || findKind(kinds, e.kind).name, text: `Venció el ${fmtDate(dateOf(e.date))}. Márcalo como hecho o cambia la fecha.`, tab: "examenes", ver: e.id })
  }
  let absRisk = 0, absLost = 0, gradeRisk = 0
  for (const s of subjects) {
    const st = absenceStatus(subjectConfigs[s.id], subjectConfigs[GLOBAL_CONFIG_KEY], absences.filter((a) => a.subjectId === s.id))
    if (st.remaining !== null) {
      if (st.cancelled) { absLost++; alerts.push({ id: `f${s.id}`, level: "bad", tag: "Perdida por faltas", title: s.name, text: "Superaste el máximo de faltas permitido.", tab: "faltas", ver: s.id }) }
      else if (st.atRisk) {
        absRisk++
        const text = st.unit === "hours" ? `Te quedan ${fmt(st.remaining, st.remaining % 1 ? 1 : 0)} h de faltas.` : st.remaining === 0 ? "Ya no te quedan faltas: la próxima la pierdes." : "Te queda 1 falta."
        alerts.push({ id: `f${s.id}`, level: "warn", tag: "Faltas", title: s.name, text, tab: "faltas", ver: s.id })
      }
    }
    if (hiddenNotas.includes(s.id)) continue
    const g = grades[s.id] ?? []
    if (coveredWeight(g) > 0) {
      const plan = goalPlan(g, PASSING_GRADE)
      if (plan.state === "out" || plan.state === "lost") { gradeRisk++; alerts.push({ id: `n${s.id}`, level: "bad", tag: "Notas", title: s.name, text: `Con lo que falta ya no alcanzas el ${fmt(PASSING_GRADE)}.`, tab: "notas", ver: s.id }) }
      else if (plan.state === "open" && plan.needed >= 4) { gradeRisk++; alerts.push({ id: `n${s.id}`, level: "warn", tag: "Notas", title: s.name, text: `Necesitas ${fmt(plan.needed)} de promedio en el ${plan.remaining} % que falta.`, tab: "notas", ver: s.id }) }
    }
  }
  alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "bad" ? -1 : 1))
  const shownAlerts = allAlerts ? alerts : alerts.slice(0, 3)

  if (subjects.length === 0 && classes.length === 0) {
    return (
      <section className="rounded-xl border bg-card px-6 py-12 text-center">
        <h2 className="text-xl font-semibold">Empieza por tu horario</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Con tu horario, aquí verás cada día qué clase sigue, lo que se acerca en la agenda y los avisos de notas y faltas.
        </p>
        <div className="mx-auto mt-6 flex max-w-xs flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
          <button type="button" onClick={onPlan}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-[filter] hover:brightness-110">
            <FileUp className="size-5" /> Armar con el PDF
          </button>
          <button type="button" onClick={() => onNavigate("horario")}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border border-input bg-card px-5 font-medium transition-colors hover:bg-muted">
            <Plus className="size-5" /> Agregar clases a mano
          </button>
        </div>
        <p className="mx-auto mt-3 max-w-sm text-xs text-muted-foreground">El PDF es la oferta de horarios que publica tu universidad; la app te propone combinaciones sin cruces.</p>
      </section>
    )
  }

  // ── Lo que toca ahora ──
  const heroCls = current ?? next ?? later?.cls
  const heroSubject = heroCls ? getSubject(subjects, heroCls.subjectId) : undefined
  const pct = current ? Math.round(((nowMin - current.startTime) / (current.endTime - current.startTime)) * 100) : 0
  const heroLabel = current ? "Ahora" : next ? "Sigue" : later ? (later.off === 1 ? "Mañana" : `El ${dayName(later.day)}`) : todays.length ? "Por hoy terminaste las clases" : "Hoy no tienes clases"
  const heroClash = heroCls ? clashes.get(heroCls.id) : undefined

  // lo que queda del día después de la clase de arriba (línea de tiempo con los huecos libres)
  const rest = todays.filter((c) => c !== heroCls && c.endTime > nowMin)
  const tmin = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : undefined)
  const todayEvents = exams.filter((e) => daysUntil(e.date) === 0).sort(byDate)
  type Item = { at: number; cls?: ClassSession; ev?: Exam }
  const byAt = (a: Item, b: Item) => a.at - b.at
  const todayLine: Item[] = [
    ...rest.map((c) => ({ at: c.startTime, cls: c })),
    ...todayEvents.map((e) => ({ at: tmin(e.time) ?? 24 * 60, ev: e })),
  ].sort(byAt)
  // si hoy ya no queda nada, la línea de tiempo muestra el siguiente día con clases (la primera ya está arriba)
  const showNext = todayLine.length === 0 && later !== null
  const nextDayEvents = showNext ? upcoming.filter((e) => daysUntil(e.date) === later!.off) : []
  const timeline: Item[] = showNext
    ? [
        ...live.filter((c) => c.day === later!.day && c !== later!.cls).map((c) => ({ at: c.startTime, cls: c })),
        ...nextDayEvents.map((e) => ({ at: tmin(e.time) ?? 24 * 60, ev: e })),
      ].sort(byAt)
    : todayLine
  const lineTitle = showNext ? (later!.off === 1 ? "Mañana" : `El ${dayName(later!.day)}`) : "Resto del día"
  // la agenda de abajo no repite lo que ya está en la línea de tiempo
  const agenda = upcoming.filter((e) => !todayEvents.includes(e) && !nextDayEvents.includes(e))

  // estudio de hoy (Enfoque)
  const { today: studied, streak } = focusStats(studyFromConfigs(subjectConfigs), now)
  const studyGoal = dailyGoalOf(subjectConfigs)
  const goalMet = studied >= studyGoal

  const hero = (
    <section id="ahora" className={card}>
      <div className="p-4 sm:p-6">
        <p className={cn("flex items-center gap-2 text-sm font-medium", current ? "text-now" : "text-muted-foreground")}>
          {current && <span aria-hidden className="size-2 rounded-full bg-now animate-glow" />}
          {heroLabel}
        </p>
        {heroCls && heroSubject ? (
          <>
            <h2 className="mt-1 flex items-start gap-2.5 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              <span aria-hidden className="mt-2.5 size-3 shrink-0 rounded-full sm:mt-3.5" style={{ background: heroSubject.border }} />
              {heroSubject.name}
            </h2>
            <p className="mt-1 text-muted-foreground">
              <span className="num">{label(heroCls.startTime)} – {label(heroCls.endTime)}</span>
              {heroCls.room && ` · ${heroCls.room}`}
            </p>
            {heroClash && (
              <p className="mt-2 flex items-center gap-2 text-sm font-medium text-warning">
                <AlertTriangle className="size-4 shrink-0" />
                Se cruza con {heroClash.map((c) => getSubject(subjects, c.subjectId)?.name).filter(Boolean).join(" y ")}
              </p>
            )}
            {current ? (
              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Avance de la clase" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: heroSubject.border }} />
                </div>
                <p className="mt-2 text-sm">Termina en {fmtDur(current.endTime - nowMin)}</p>
              </div>
            ) : next ? (
              <p className="mt-3 text-sm font-medium">Empieza en {fmtDur(next.startTime - nowMin)}</p>
            ) : null}
          </>
        ) : (
          <div className="mt-1">
            <p className="text-muted-foreground">
              {live.length === 0 ? "Todavía no hay clases en tu horario." : "Nada más por hoy."}
            </p>
            {live.length === 0 && (
              <button type="button" onClick={() => onNavigate("horario")} className="mt-3 inline-flex h-11 items-center gap-2 rounded-lg border border-input px-4 font-medium transition-colors hover:bg-muted">
                <Plus className="size-4" /> Agregar clases
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )

  const alertList = alerts.length > 0 && (
    <section aria-labelledby="h-atender">
      <div className="mb-2 flex min-h-11 items-center px-1"><h2 id="h-atender" className="text-lg font-semibold">Para atender</h2></div>
      <ul className={cn(card, "divide-y")}>
        {shownAlerts.map((a) => {
          const Icon = a.level === "bad" ? CircleAlert : AlertTriangle
          return (
            <li key={a.id}>
              <button type="button" onClick={() => onNavigate(a.tab, a.ver)} className={cn(row, "items-start")}>
                <Icon aria-hidden className={cn("mt-0.5 size-5 shrink-0", a.level === "bad" ? "text-destructive" : "text-warning")} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{a.title}</span>
                    <span className={cn("text-xs font-semibold", a.level === "bad" ? "text-destructive" : "text-warning")}>{a.tag}</span>
                  </span>
                  <span className="block text-sm">{a.text}</span>
                </span>
                <ChevronRight aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          )
        })}
        {alerts.length > 3 && (
          <li>
            <button type="button" onClick={() => setAllAlerts((v) => !v)} aria-expanded={allAlerts} className="h-12 w-full text-sm font-semibold text-brand hover:bg-muted">
              {allAlerts ? "Ver menos" : `Ver ${alerts.length - 3} más`}
            </button>
          </li>
        )}
      </ul>
    </section>
  )

  const agendaList = (
    <section aria-labelledby="h-agenda">
      <Heading title="Lo que viene" action="Ver agenda" onAction={() => onNavigate("examenes")} />
      {agenda.length === 0 ? (
        <div className={cn(card, "px-4 py-5 text-center")}>
          <p className="text-muted-foreground">Nada programado por ahora.</p>
          <button type="button" onClick={() => onNavigate("examenes")} className="mt-2 inline-flex h-11 items-center gap-1.5 font-semibold text-brand underline-offset-4 hover:underline">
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
                  <span className="w-11 shrink-0 text-center leading-none">
                    <span className="num block text-lg font-semibold">{d.getDate()}</span>
                    <span className="block text-xs text-muted-foreground">{d.toLocaleDateString("es-CO", { month: "short" }).replace(".", "")}</span>
                  </span>
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: s ? s.border : KIND_COLORS[k.color] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{e.title || s?.name || k.name}</span>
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

  // Resumen del semestre: filas con texto (no mosaicos), cada una lleva a su vista
  const summary = (where: string) => (
    <section aria-labelledby={`h-resumen-${where}`}>
      <div className="mb-2 flex min-h-11 items-center px-1"><h2 id={`h-resumen-${where}`} className="text-lg font-semibold">Tu semestre</h2></div>
      <ul className={cn(card, "divide-y")}>
        <li>
          <button type="button" onClick={() => onNavigate("notas")} className={row}>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">Notas</span>
              {notas.graded === null ? (
                <span className="block font-medium">Aún sin notas registradas</span>
              ) : (
                <>
                  <span className="block font-medium">Vas con <span className="text-lg font-semibold tabular-nums">{fmt(notas.graded)}</span> en lo calificado</span>
                  <span className="block text-xs text-muted-foreground">
                    Acumulado {fmt(notas.avg!)} de 5{gradeRisk ? ` · ${gradeRisk} ${gradeRisk === 1 ? "materia" : "materias"} en riesgo` : ""}
                  </span>
                </>
              )}
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
        <li>
          <button type="button" onClick={() => onNavigate("faltas")} className={row}>
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-muted-foreground">Faltas</span>
              <span className="block font-medium">
                {absLost || absRisk
                  ? [absLost ? `${absLost} perdida${absLost === 1 ? "" : "s"} por faltas` : "", absRisk ? `${absRisk} en riesgo` : ""].filter(Boolean).join(" · ")
                  : absences.length ? "Ninguna materia en riesgo" : "Sin faltas registradas"}
              </span>
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </li>
        <li className="flex items-center gap-3 px-4 py-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted-foreground">Estudio de hoy</span>
            <span className="block font-medium">
              {goalMet ? <><Check className="mr-1 inline size-4 text-success" />Meta cumplida: {fmtMin(studied)}</> : `${fmtMin(studied)} de ${fmtMin(studyGoal)}`}
            </span>
            {streak > 1 && <span className="block text-xs text-muted-foreground">Racha de {streak} días seguidos</span>}
          </span>
          <button type="button" onClick={onFocus} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg border border-input px-3.5 font-medium transition-colors hover:bg-muted">
            <Play className="size-4 fill-current" /> Estudiar
          </button>
        </li>
      </ul>
    </section>
  )

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          {hero}
          <div className="lg:hidden">{alertList}</div>

          {/* La línea del día: clases (con los huecos libres) y lo de la agenda de ese día */}
          <section aria-labelledby="h-dia">
            <Heading title={lineTitle} action="Ver horario" onAction={() => onNavigate("horario")} />
            {timeline.length === 0 ? (
              <p className={cn(card, "px-4 py-5 text-center text-muted-foreground")}>
                {showNext ? "Ese día solo tienes la clase de arriba." : todays.length ? "No te queda nada más por hoy." : "Hoy no tienes clases ni pendientes en la agenda."}
              </p>
            ) : (
              <ol className={cn(card, "px-4 py-2")}>
                {timeline.map((it, i) => {
                  const prev = i === 0 ? (heroCls ? { cls: heroCls } : undefined) : timeline[i - 1]
                  // "Libre" solo entre dos clases seguidas
                  const gap = it.cls && prev?.cls ? it.cls.startTime - prev.cls.endTime : 0
                  const first = i === 0 && gap < 30
                  const last = i === timeline.length - 1
                  const line = <span className={cn("absolute w-px bg-border", first ? "top-1/2" : "top-0", last ? "bottom-1/2" : "bottom-0")} />
                  if (it.ev) {
                    const e = it.ev
                    const es = getSubject(subjects, e.subjectId)
                    const k = findKind(kinds, e.kind)
                    return (
                      <li key={e.id}>
                        <button type="button" onClick={() => onNavigate("examenes", e.id)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                          <span className={cn("num w-12 shrink-0 text-sm font-semibold", (!e.time || e.done) && "font-medium text-muted-foreground")}>{e.time ? label(tmin(e.time)!) : "—"}</span>
                          <span aria-hidden className="relative flex w-3 shrink-0 items-center justify-center self-stretch">
                            {line}
                            <span className={cn("relative size-2.5 rotate-45 rounded-[3px] ring-4 ring-card", e.done && "opacity-40")} style={{ background: es ? es.border : KIND_COLORS[k.color] }} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={cn("block truncate font-medium", e.done && "text-muted-foreground line-through")}>{e.title || es?.name || k.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">{[k.name, e.title ? es?.name : "", e.weight > 0 ? `${e.weight} %` : "", e.done ? "Hecho" : ""].filter(Boolean).join(" · ")}</span>
                          </span>
                          {e.done ? <Check aria-hidden className="size-4 shrink-0 text-success" /> : <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />}
                        </button>
                      </li>
                    )
                  }
                  const c = it.cls!
                  const cs = getSubject(subjects, c.subjectId)!
                  const clash = clashes.get(c.id)
                  return (
                    <li key={c.id}>
                      {gap >= 30 && (
                        <div className="flex items-center gap-3">
                          <span className="w-12 shrink-0" />
                          <span aria-hidden className={cn("flex w-3 shrink-0 justify-center self-stretch", i === 0 && "pt-3")}><span className="border-l border-dashed border-foreground/25" /></span>
                          <span className="py-2 text-xs text-muted-foreground">Libre · {fmtDur(gap)}</span>
                        </div>
                      )}
                      <button type="button" onClick={() => onNavigate("horario", c.id)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                        <span className="num w-12 shrink-0 text-sm font-semibold">{label(c.startTime)}</span>
                        <span aria-hidden className="relative flex w-3 shrink-0 items-center justify-center self-stretch">
                          {line}
                          <span className="relative size-3 rounded-full ring-4 ring-card" style={{ background: cs.border }} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{cs.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[c.room, `hasta ${label(c.endTime)}`].filter(Boolean).join(" · ")}
                          </span>
                          {clash && (
                            <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-warning">
                              <AlertTriangle className="size-3.5" />Se cruza con {clash.map((o) => getSubject(subjects, o.subjectId)?.name).filter(Boolean).join(" y ")}
                            </span>
                          )}
                        </span>
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  )
                })}
              </ol>
            )}
          </section>
          <div className="max-lg:hidden">{summary("pc")}</div>
        </div>

        <div className="min-w-0 space-y-6">
          <div className="max-lg:hidden">{alertList}</div>
          {agendaList}
          <div className="lg:hidden">{summary("movil")}</div>
        </div>
      </div>
    </div>
  )
}
