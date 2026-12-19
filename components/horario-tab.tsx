"use client"

import { clockParts, useClock } from "@/lib/use-clock"
import { useCallback, useEffect, useMemo, useState, useRef } from "react"
import { Plus, CalendarPlus, FileText, Share, FileUp, CalendarCog, ArrowLeft, RotateCcw, Share2, AlertTriangle, Ticket, ChevronRight, ClipboardList } from "lucide-react"
import { ArmarHorario, type PlanPick } from "./armar-horario"
import { pickDefaultColor } from "./materias-tab"
import { activeSemester, enVacaciones, nextSemesterName, shortName, withPlan, titleCase, type ColorSwatch } from "@/lib/horario-data"
import { textoFechas } from "@/components/fechas-semestre"
import type { SavedPlan } from "@/lib/schedule-planner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSheetBack } from "@/lib/use-sheet-back"
import { downloadIcs, weeklyIn } from "@/lib/ics"
import { Button } from "@/components/ui/button"
import { IconTile } from "@/components/ui/icon-tile"
import { CalendarioDialog, type Rango } from "@/components/calendario-dialog"
import {
  DAYS,
  DAY_SHORT,
  visibleDays,
  todayIndex,
  clashesOf,
  clashColumns,
  subjectVars,
  DEFAULT_START_HOUR,
  DEFAULT_END_HOUR,
  getSubject,
  findKind,
  KIND_COLORS,
  resolveDone,
  type EventKind,
  teachersOf,
  hourLabel,
  minutesToLabel,
  type Absence,
  type ClassSession,
  type Exam,
  type Grade,
  type HiddenMap,
  type SemestersMeta,
  type Subject,
  type SubjectConfig,
  type Teacher,
} from "@/lib/horario-data"
import { ClaseDialog, type ClassDialogState } from "./clase-dialog"
import { MateriasTab, type MateriasRequest } from "./materias-tab"
import { ProfesoresTab, type ProfesoresRequest } from "./profesores-tab"
import { ROW_PX, useSettings } from "@/lib/settings"
import { Fab } from "@/components/fab"
import { cn, fmt, revealFromUrl } from "@/lib/utils"
import { useToast } from "@/components/toast"
import { HorarioDia } from "./horario-dia"
import { claseDe, finDe } from "@/lib/linea-dia"
import { HorarioPrint } from "./horario-print"
import { PlanTag, planTagText } from "@/components/amigos-parts"
import type { CodeWindow } from "@/components/codigos"
import { addDays, dateOf, mondayOf, occurrences, weekdayOf, ymd, type Plan } from "@/lib/social"
import type { PlanView } from "@/lib/use-social"

// Espacio reservado arriba/abajo del grid para que las etiquetas de hora
// nunca se encimen con el encabezado de días ni se corten al final
const GRID_PAD_TOP = 14
const GRID_PAD_BOTTOM = 6

type Props = {
  subjects: Subject[]
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>
  classes: ClassSession[]
  setClasses: React.Dispatch<React.SetStateAction<ClassSession[]>>
  setGrades: React.Dispatch<React.SetStateAction<Record<string, Grade[]>>>
  exams: Exam[]
  kinds: EventKind[]
  onNavigate: (tab: string, ver?: string) => void
  setExams: React.Dispatch<React.SetStateAction<Exam[]>>
  setAbsences: React.Dispatch<React.SetStateAction<Absence[]>>
  setSubjectConfigs: React.Dispatch<React.SetStateAction<Record<string, SubjectConfig>>>
  semesters: SemestersMeta
  teachers: Teacher[]
  setTeachers: (u: Teacher[] | ((prev: Teacher[]) => Teacher[])) => void
  /** Horario armado desde la oferta de la universidad (si se usó en este semestre) */
  plan: SavedPlan | undefined
  planning: boolean
  setPlanning: (v: boolean) => void
  /** Qué se ve: el horario, la lista de materias o los profesores (cada una con su dirección: ?tab=horario|materias|profesores) */
  view: HorarioView
  onView: (v: HorarioView) => void
  /** Planes con amigos: salen en la semana que se muestra, sin contarse como clases */
  plans: PlanView[]
  onOpenPlan: (p: Plan) => void
  onCode: (w: CodeWindow) => void
  /** Para la ficha de cada materia: dónde se ve y la ventana «Créditos y promedio» */
  hidden: HiddenMap
  onToggleHidden: (view: keyof HiddenMap, subjectId: string) => void
  onPromedio: () => void
  /** Abre «¿Cuándo tienes clases?» (fechas del semestre) */
  onFechas: () => void
  /** Empieza el semestre siguiente (en vacaciones, cuando el actual ya terminó) */
  onNuevoSemestre: () => void
}
type HorarioView = "semana" | "materias" | "profesores"

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()

/** Minutos desde medianoche "ahora", refrescado cada 30 s (null hasta montar, para no romper la hidratación). */
function useNowMinutes() {
  const d = useClock() // el mismo reloj de toda la app: al volver a la pestaña, Horario y la cabecera cambian de día juntos
  return d ? clockParts(d).min : null
}

export function HorarioTab({ subjects, setSubjects, classes, setClasses, setGrades, exams, kinds, onNavigate, setExams, setAbsences, setSubjectConfigs, semesters, teachers, setTeachers, plan, planning, setPlanning, view, onView: changeView, plans, onOpenPlan, onCode, hidden, onToggleHidden, onPromedio, onFechas, onNuevoSemestre }: Props) {
  const { settings } = useSettings()
  const toast = useToast()
  const PX_PER_HOUR = ROW_PX[settings.rowHeight]
  const timeLabel = (minutes: number) => minutesToLabel(minutes, settings.timeFormat)
  const nowMin = useNowMinutes()
  // la fecha solo se lee en el navegador (null/-1 hasta montar): así el servidor y el teléfono no discrepan por la zona horaria
  const mounted = nowMin !== null
  const realTodayIdx = mounted ? todayIndex() : -1
  const [dialog, setDialog] = useState<ClassDialogState | null>(null)
  const [request, setRequest] = useState<MateriasRequest | null>(null)
  const [teacherRequest, setTeacherRequest] = useState<ProfesoresRequest | null>(null)
  const clearRequest = useCallback(() => setRequest(null), [])
  const clearTeacherRequest = useCallback(() => setTeacherRequest(null), [])
  const [selectedMobileDay, setSelectedMobileDay] = useState(0)
  const [slide, setSlide] = useState(0) // hacia dónde entra el día nuevo: 1 desde la derecha, -1 desde la izquierda
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  // La semana en curso; si hoy es fin de semana y no queda nada en ella (clases, planes o, si la agenda va en la semana o se
  // está de vacaciones, algo de la agenda), la que viene
  const today = mounted ? ymd(new Date()) : null
  const sigue = (hoy: string) => {
    const t = weekdayOf(hoy), sunday = addDays(mondayOf(hoy), 6)
    const agenda = settings.agendaSemana === "si" || enVacaciones(activeSemester(semesters), hoy)
    return t < 5 || settings.semana === "7" || classes.some((c) => c.day >= t) || occurrences(plans, hoy, sunday).length > 0
      || (agenda && exams.some((e) => e.date >= hoy && e.date <= sunday && !hidden.examenes.includes(e.subjectId)))
  }
  const week = useMemo(() => {
    if (!today) return null
    const monday = addDays(mondayOf(today), sigue(today) ? 0 : 7)
    return { monday, plans: occurrences(plans, monday, addDays(monday, 6)).map((o) => ({ ...o.plan, id: `p:${o.plan.id}`, plan: o.plan as PlanView, day: weekdayOf(o.date), startTime: o.plan.start, endTime: o.plan.end })) }
  }, [today, classes, plans, exams, hidden.examenes, semesters, settings.semana, settings.agendaSemana]) // eslint-disable-line react-hooks/exhaustive-deps
  type PlanBlock = NonNullable<typeof week>["plans"][number]
  /** Algo de la agenda que va en una clase: de su materia, o de otra cosa que choca con ella (`cruce`) */
  type Pegado = { e: Exam; cruce: boolean }

  // Vacaciones: fuera de las fechas del semestre las clases no salen y la semana muestra solo la agenda y los planes.
  // En Ajustes se puede pedir el horario igual; aquí, un botón cambia entre los dos (Hoy llega con ?ver=semestre).
  const sem = activeSemester(semesters)
  const vac = !!today && enVacaciones(sem, today)
  const [modo, setModo] = useState<"agenda" | "horario" | null>(null)
  const conHorario = (modo ?? settings.vacaciones) === "horario"
  const clasesEl = (d: number) => conHorario || !week || !enVacaciones(sem, addDays(week.monday, d))
  const plano = vac && conHorario // el horario del semestre a secas, sin lo de esta semana
  // a secas no hay «hoy»: no son clases de esta semana; tampoco si el fin de semana ya se muestra la que viene
  const todayIdx = plano || (today && week && week.monday !== mondayOf(today)) ? -1 : realTodayIdx
  const conAgenda = vac && !plano // la semana de vacaciones: en la cuadrícula va lo de la agenda
  // en semestre, lo de la agenda sale entre las clases si así se eligió en Ajustes; en vacaciones, siempre
  const agendaEnGrid = !plano && (vac || settings.agendaSemana === "si")
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  const eventEnd = agendaEnGrid && week
    ? Math.max(0, ...exams.filter((e) => e.time && e.date >= week.monday && e.date <= addDays(week.monday, 6)).map(finDe))
    : 0
  const shown = useMemo(() => classes.filter((c) => clasesEl(c.day)), [classes, week, conHorario, sem]) // eslint-disable-line react-hooks/exhaustive-deps
  const plansOn = (d: number) => (plano ? [] : week?.plans.filter((p) => p.day === d) ?? [])
  // Sábado y domingo aparecen solo si tienen clases o planes
  // Lo de la agenda de esa semana sale en su día (sin las materias ocultas en Agenda)
  const eventsOn = (d: number) => {
    if (!week || plano) return []
    const date = addDays(week.monday, d)
    return resolveDone(exams.filter((e) => e.date === date && !hidden.examenes.includes(e.subjectId)), settings.eventDone, new Date())
  }
  // sábado y domingo salen si ese día hay clases, planes o, cuando la agenda va en la semana (o en vacaciones), algo en la agenda
  const days = visibleDays([...[...shown, ...(week?.plans ?? [])].map((c) => c.day), ...[5, 6].filter((d) => agendaEnGrid && eventsOn(d).length)], settings.semana === "7")
  const day = days.includes(selectedMobileDay) ? selectedMobileDay : 0
  const pickDay = (d: number) => { setSlide(Math.sign(d - day)); setSelectedMobileDay(d) }
  const clashes = useMemo(() => clashesOf(classes), [classes])
  const clashCount = [...clashes.values()].reduce((n, l) => n + l.length, 0) / 2

  // Al abrir: la vista y el día pedidos en la dirección (desde Hoy se llega a una clase concreta), o el día de hoy.
  // Una sola vez: revealFromUrl quita ?ver= y en desarrollo React repite los efectos al montar.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const params = new URL(window.location.href).searchParams
    if (params.get("ver") === "semestre") { setModo("horario"); revealFromUrl() }
    const target = classes.find((c) => c.id === params.get("ver"))
    const t = todayIndex()
    setSelectedMobileDay(target ? target.day : sigue(ymd(new Date())) ? t : 0)
    if (target) revealFromUrl()
  }, []) // solo al abrir Horario

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX
    touchStartY.current = e.touches[0].clientY
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || touchStartY.current === null) return
    const diffX = touchStartX.current - e.changedTouches[0].clientX
    const diffY = touchStartY.current - e.changedTouches[0].clientY
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > 40) {
      const i = days.indexOf(day)
      pickDay(days[Math.max(0, Math.min(days.length - 1, i + (diffX > 0 ? 1 : -1)))])
    }
    touchStartX.current = null
    touchStartY.current = null
  }

  // Calcular rango horario dinámico
  const { gridStartMin, gridEndMin, hours } = useMemo(() => {
    const startH = DEFAULT_START_HOUR
    let endH = DEFAULT_END_HOUR

    if (shown.length + (week?.plans.length ?? 0) > 0 || eventEnd) {
      const maxEnd = Math.max(eventEnd, ...[...shown, ...(week?.plans ?? [])].map((c) => c.endTime))
      const desiredEndH = Math.ceil(maxEnd / 60) + 1 // siempre 1 hora extra en blanco tras la última clase
      if (desiredEndH > endH) endH = desiredEndH
    }

    const hrs: number[] = []
    for (let h = startH; h <= endH; h++) hrs.push(h)
    return { gridStartMin: startH * 60, gridEndMin: endH * 60, hours: hrs }
  }, [shown, week, eventEnd])

  const totalMinutes = gridEndMin - gridStartMin
  const gridHeight = (totalMinutes / 60) * PX_PER_HOUR + GRID_PAD_TOP + GRID_PAD_BOTTOM

  function minutesToPx(minutes: number) {
    return ((minutes - gridStartMin) / 60) * PX_PER_HOUR + GRID_PAD_TOP
  }

  function durationPx(startTime: number, endTime: number) {
    return ((endTime - startTime) / 60) * PX_PER_HOUR
  }

  const nowVisible = nowMin !== null && days.includes(todayIdx) && nowMin >= gridStartMin && nowMin <= gridEndMin

  /** Línea de "ahora" solo en la columna del día de hoy. */
  function nowLine(dayIndex: number) {
    if (!nowVisible || dayIndex !== todayIdx) return null
    return (
      <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: minutesToPx(nowMin!) }}>
        <span className="size-2 shrink-0 -translate-x-1 animate-glow rounded-full bg-now" />
        <span className="h-0.5 flex-1 bg-now" />
      </div>
    )
  }

  function openNew(subjectId?: string) {
    setDialog({ day, startMin: 6 * 60, subjectId })
  }

  /** Hora (redondeada hacia abajo) bajo el cursor dentro de una columna de día. */
  function slotAt(e: React.MouseEvent<HTMLDivElement>) {
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top - GRID_PAD_TOP
    const hour = Math.floor(gridStartMin / 60 + y / PX_PER_HOUR)
    return Math.max(gridStartMin / 60, Math.min(hour, gridEndMin / 60 - 1)) * 60
  }
  function hoverSlot(e: React.MouseEvent<HTMLDivElement>, d: number) {
    if ((e.target as HTMLElement).closest("button")) return setGhost(null)
    const min = slotAt(e)
    setGhost((g) => (g && g.day === d && g.min === min ? g : { day: d, min }))
  }
  function clickSlot(e: React.MouseEvent<HTMLDivElement>, d: number) {
    if (conAgenda && week) return onNavigate("examenes", `nuevo:${addDays(week.monday, d)}`) // en vacaciones se anota en la agenda
    setDialog({ day: d, startMin: slotAt(e) })
  }

  function openEdit(c: ClassSession) {
    setDialog({ cls: c, day: c.day, startMin: c.startTime })
  }

  function classesForDay(d: number) {
    return shown.filter((c) => c.day === d).sort((a, b) => a.startTime - b.startTime)
  }

  // vista móvil: la lista de un día, o la semana entera en pequeño (como en PC)
  const [chosenView, setMobileView] = useState<"lista" | "semana" | null>(null) // null = la de Ajustes
  const mobileView = chosenView ?? (conAgenda || settings.scheduleView !== "semana" ? "lista" : "semana")
  // fantasma "+" al pasar el cursor por un hueco de la semana (escritorio): clic = nueva clase ahí
  const [ghost, setGhost] = useState<{ day: number; min: number } | null>(null)

  const totalHours = classes.reduce((n, c) => n + (c.endTime - c.startTime), 0) / 60
  const durText = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`)
  const hoursText = (h: number) => (Number.isInteger(h) ? String(h) : fmt(h))
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const vacResumen = (n: number) => `Vacaciones · ${n ? plural(n, "cosa anotada", "cosas anotadas") : "nada anotado"}`

  // número de cada día en la semana que se muestra
  // con el horario del semestre en vacaciones no van fechas: no son clases de esta semana
  const weekDates = week && !(vac && conHorario) ? DAYS.map((_, i) => dateOf(addDays(week.monday, i)).getDate()) : null

  /** Las fechas de clases del semestre, tocables para cambiarlas (o ponerlas, si faltan) */
  const fechasLink = (
    <button type="button" onClick={onFechas} className="font-medium text-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground">
      {textoFechas(sem) ?? "Poner fechas de clases"}
    </button>
  )

  /** Nombre del profesor que da esta clase (si se asignó). */
  function teacherOf(c: ClassSession) {
    const sub = getSubject(subjects, c.subjectId)
    return sub ? teachersOf(sub, teachers).find((t) => t.id === c.teacherId)?.name : undefined
  }

  const clashNames = (c: ClassSession) => (clashes.get(c.id) ?? []).map((o) => getSubject(subjects, o.subjectId)?.name ?? "otra clase").join(" y ")

  function stateOf(c: ClassSession): "live" | "done" | "next" {
    if (nowMin === null || c.day !== todayIdx) return "next"
    return c.endTime <= nowMin ? "done" : c.startTime <= nowMin ? "live" : "next"
  }

  /** Bloque de clase en la cuadrícula: color de la materia con borde completo; las que se cruzan van lado a lado. */
  function block(c: ClassSession, mobile: boolean, pos = { col: 0, cols: 1 }, delay = 0, tight = false, pegados: Pegado[] = []) {
    const subject = getSubject(subjects, c.subjectId)
    if (!subject) return null
    const st = stateOf(c)
    const h = Math.max(durationPx(c.startTime, c.endTime) - 3, tight ? 20 : 28)
    // lo de la agenda que va en esta clase: con sitio, una etiqueta abajo que lo abre; si no, un punto (el detalle está en Día)
    const tag = pegados.length > 0 && !tight && h >= 52
    const aviso = pegados.some((p) => p.cruce && !p.e.done) // algo de otra cosa a la hora de esta clase
    const hc = tag ? h - 24 : h // alto que le queda al nombre, la hora y el salón
    // estrecho: la semana del teléfono, o clases que se cruzan y van lado a lado. Ahí el nombre usa todo el alto
    // (la hora ya la dice la cuadrícula) en vez de cortarse en dos líneas
    const narrow = tight || pos.cols > 1
    const compact = narrow || hc < (tag ? 72 : 44) // con etiqueta, la hora solo si cabe entera
    const gap = tight ? 2 : 4 // margen a cada lado dentro de la columna del día
    const clash = clashes.has(c.id)
    const teacher = teacherOf(c)
    const time = `${timeLabel(c.startTime)}–${timeLabel(c.endTime)}`
    // en la etiqueta va primero lo que choca y no ha pasado: el aviso es de eso
    const first = pegados.find((p) => p.cruce && !p.e.done) ?? pegados[0]
    return (
      <div
        key={c.id}
        className={cn(
          // Al pasar el cursor: se levanta un poco (2 px, 3 % más grande, sombra de elemento flotante); al tocar, se hunde apenas
          "absolute animate-scale-in rounded-md transition-[scale,translate,box-shadow] duration-200 ease-out",
          "hover:z-20 hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-[var(--float-shadow)] active:translate-y-0 active:scale-[0.985]",
          st === "done" && "opacity-70",
          st === "live" && "z-10",
        )}
        style={{
          ...subjectVars(subject), top: minutesToPx(c.startTime) + 1, height: h, animationDelay: `${delay}ms`,
          left: `calc(${pos.col} * (100% - ${gap * 2}px) / ${pos.cols} + ${gap}px)`, width: `calc((100% - ${gap * 2}px) / ${pos.cols} - 2px)`,
        }}
      >
        <button
          type="button"
          data-ver={mobile ? undefined : c.id}
          onClick={(e) => { e.stopPropagation(); openEdit(c) }}
          aria-label={[subject.name, `${DAYS[c.day]} de ${timeLabel(c.startTime)} a ${timeLabel(c.endTime)}`, c.room, st === "live" && "en curso", clash && `se cruza con ${clashNames(c)}`, ...pegados.map(pegadoText)].filter(Boolean).join(", ")}
          title={[subject.name, time, c.room, c.group && `Grupo ${c.group}`, teacher, clash && `Se cruza con ${clashNames(c)}`, ...pegados.map(pegadoText)].filter(Boolean).join(" · ")}
          className={cn(
            "subject-fill relative block size-full overflow-hidden rounded-md border text-left align-top text-xs leading-tight transition-[filter] duration-200 hover:brightness-[0.98] dark:hover:brightness-110",
            tight ? "hyphens-none px-1 py-1 [overflow-wrap:anywhere]" : narrow ? "hyphens-auto px-1.5 py-1 [overflow-wrap:anywhere]" : "px-2 py-1.5",
            st === "live" && "ring-2 ring-now ring-offset-1 ring-offset-card",
          )}
        >
          <span className={cn("block font-semibold", !narrow && (compact ? "line-clamp-1" : "line-clamp-2"))}
            style={narrow ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((hc - 8) / 16)), overflow: "hidden" } : undefined}>
            {/* semana del celular: nombre abreviado por palabras («Arq. Comp.») en vez de partirlo por sílabas; tocarla abre la ficha */}
            {tight ? shortName(subject.name, 6) : subject.name}
          </span>
          {!compact && <span className="mt-0.5 block tabular-nums opacity-80">{time}</span>}
          {!compact && c.room && hc >= 90 && <span className="block truncate opacity-80">{c.room}</span>}
          {!mobile && hc >= 110 && teacher && <span className="block truncate opacity-80">{teacher}</span>}
          {pegados.length > 0 && !tag && (
            <span aria-hidden className={cn("absolute right-0.5 top-0.5 size-2 rounded-full ring-2 ring-card", aviso ? "bg-warning" : "bg-foreground")} />
          )}
        </button>
        {tag && (
          <button type="button" onClick={(ev) => { ev.stopPropagation(); onNavigate("examenes", first.e.id) }}
            aria-label={`Abrir ${evName(first.e)} en Agenda`} title={pegados.map(pegadoText).join(" · ")}
            className="absolute inset-x-1 bottom-1 flex h-5 items-center gap-1 rounded bg-card/90 px-1.5 text-left text-[11px] leading-none font-semibold text-foreground transition-colors hover:bg-card">
            {aviso ? <AlertTriangle aria-hidden className="size-3 shrink-0 text-warning" /> : <ClipboardList aria-hidden className="size-3 shrink-0 opacity-70" />}
            {/* el tipo, que cabe («Examen», «Tarea»); el título va en la vista Día y al pasar el cursor */}
            <span className={cn("min-w-0 flex-1 truncate", first.e.done && "font-medium text-muted-foreground")}>{findKind(kinds, first.e.kind).name}</span>
            {pegados.length > 1 && <span className="shrink-0 tabular-nums text-muted-foreground">+{pegados.length - 1}</span>}
          </button>
        )}
      </div>
    )
  }

  /** Plan con amigos en la cuadrícula: índigo lleno, para que no se confunda con una clase; dice si se repite. */
  function planBlock(p: PlanBlock, pos = { col: 0, cols: 1 }, delay = 0, tight = false) {
    const h = Math.max(durationPx(p.startTime, p.endTime) - 3, tight ? 20 : 28), gap = tight ? 2 : 4
    const narrow = tight || pos.cols > 1
    return (
      <button key={p.id} type="button" onClick={(e) => { e.stopPropagation(); onOpenPlan(p.plan) }}
        aria-label={`Plan: ${p.title}, ${DAYS[p.day]} de ${timeLabel(p.startTime)} a ${timeLabel(p.endTime)}, con ${p.plan.who}, ${planTagText(p)}`}
        title={[p.title, `${timeLabel(p.startTime)}–${timeLabel(p.endTime)}`, p.plan.who, planTagText(p)].join(" · ")}
        className={cn("absolute z-[6] animate-scale-in overflow-hidden rounded-md bg-brand text-left text-xs leading-tight text-brand-foreground transition-[filter,scale] duration-200 hover:z-20 hover:brightness-110", narrow ? "hyphens-auto px-1 py-1 [overflow-wrap:anywhere]" : "px-2 py-1.5")}
        style={{ top: minutesToPx(p.startTime) + 1, height: h, animationDelay: `${delay}ms`, left: `calc(${pos.col} * (100% - ${gap * 2}px) / ${pos.cols} + ${gap}px)`, width: `calc((100% - ${gap * 2}px) / ${pos.cols} - 2px)` }}>
        <span className={cn("font-semibold", narrow ? "block" : "line-clamp-2")} style={narrow ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((h - 8) / 16)), overflow: "hidden" } : undefined}>{p.title}</span>
        {!narrow && h >= 44 && <PlanTag plan={p} short className="mt-0.5 [&_svg]:size-3" />}
        {!narrow && h >= 84 && <span className="mt-0.5 block truncate opacity-90">{p.plan.who}</span>}
      </button>
    )
  }

  /** Lo de la agenda de un día en la cuadrícula, con las mismas reglas que la vista Día (lib/linea-dia.ts):
   *  pegado a una clase (el de su materia, o lo que choca con ella, con aviso), como bloque en su hora
   *  con el color de su materia o de su tipo, o arriba en «Todo el día» si no tiene hora (no en la fila de las 6). */
  function agendaOf(d: number) {
    const on = new Map<string, Pegado[]>(), timed: { id: string; startTime: number; endTime: number; e: Exam }[] = [], untimed: Exam[] = []
    if (!agendaEnGrid) return { on, timed, untimed }
    const cls = classesForDay(d)
    for (const e of eventsOn(d)) {
      const { home, cruce } = claseDe(e, cls), c = home ?? cruce
      if (c) on.set(c.id, [...(on.get(c.id) ?? []), { e, cruce: !home }])
      else if (e.time) timed.push({ id: `e:${e.id}`, startTime: toMin(e.time), endTime: finDe(e), e })
      else untimed.push(e)
    }
    return { on, timed, untimed }
  }
  const allDay = agendaEnGrid && days.some((d) => agendaOf(d).untimed.length > 0)
  const evName = (e: Exam) => e.title || getSubject(subjects, e.subjectId)?.name || findKind(kinds, e.kind).name
  const pegadoText = (p: Pegado) => (p.cruce ? `a esa hora tienes ${evName(p.e)}` : `${findKind(kinds, p.e.kind).name}: ${evName(p.e)}`)
  function eventLook(e: Exam) {
    const sub = getSubject(subjects, e.subjectId), k = findKind(kinds, e.kind)
    return {
      k, name: e.title || sub?.name || k.name,
      cls: sub ? "subject-fill" : "text-foreground",
      style: sub ? subjectVars(sub) : { background: `color-mix(in oklab, ${KIND_COLORS[k.color]} 20%, var(--card))`, borderColor: KIND_COLORS[k.color] },
    }
  }
  function eventBlock(t: ReturnType<typeof agendaOf>["timed"][number], pos = { col: 0, cols: 1 }, delay = 0, tight = false) {
    const { e } = t, { k, name, cls, style } = eventLook(e)
    const h = Math.max(durationPx(t.startTime, t.endTime) - 3, tight ? 20 : 28), gap = tight ? 2 : 4
    const narrow = tight || pos.cols > 1
    const time = `${timeLabel(t.startTime)}–${timeLabel(t.endTime)}`
    return (
      <button key={t.id} type="button" onClick={(ev) => { ev.stopPropagation(); onNavigate("examenes", e.id) }}
        aria-label={`${k.name}: ${name}, de ${timeLabel(t.startTime)} a ${timeLabel(t.endTime)}${e.done ? ", hecho" : ""}`} title={`${name} · ${k.name} · ${time}`}
        className={cn("absolute z-[6] animate-scale-in overflow-hidden rounded-md border text-left text-xs leading-tight transition-[filter,scale] duration-200 hover:z-20 hover:brightness-110",
          tight ? "hyphens-none px-1 py-1 [overflow-wrap:anywhere]" : narrow ? "hyphens-auto px-1.5 py-1 [overflow-wrap:anywhere]" : "px-2 py-1.5", cls, e.done && "opacity-60")}
        style={{ ...style, top: minutesToPx(t.startTime) + 1, height: h, animationDelay: `${delay}ms`, left: `calc(${pos.col} * (100% - ${gap * 2}px) / ${pos.cols} + ${gap}px)`, width: `calc((100% - ${gap * 2}px) / ${pos.cols} - 2px)` }}>
        <span className="block font-semibold" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((h - 8) / 16) - (!narrow && h >= 44 ? 1 : 0)), overflow: "hidden" }}>{tight ? shortName(name, 6) : name}</span>
        {!narrow && h >= 44 && <span className="mt-0.5 block truncate tabular-nums opacity-80">{time}</span>}
        {!narrow && h >= 64 && <span className="block truncate opacity-80">{k.name}</span>}
      </button>
    )
  }
  /** Fila «Todo el día»: lo que no tiene hora, como chips del mismo color, bajo los días. */
  function allDayRow(tight: boolean) {
    if (!allDay) return null
    return (
      <div className="flex border-t">
        <div className={cn("flex shrink-0 items-start justify-end pt-1.5 text-muted-foreground", tight ? "w-8 pr-1 text-[10px] leading-tight" : "w-[4.5rem] pr-3 text-xs")}>{tight ? "" : "Todo el día"}</div>
        {days.map((d) => (
          <div key={d} className={cn("min-w-0 flex-1 space-y-1 border-l border-border/70 py-1", tight ? "px-0.5" : "px-1")}>
            {agendaOf(d).untimed.map((e) => {
              const { k, name, cls, style } = eventLook(e)
              return (
                <button key={e.id} type="button" onClick={() => onNavigate("examenes", e.id)} aria-label={`${k.name}: ${name}, todo el día${e.done ? ", hecho" : ""}`} title={`${name} · ${k.name}`}
                  className={cn("block w-full truncate rounded-md border text-left text-xs font-semibold transition-[filter] hover:brightness-110", tight ? "px-1 py-0.5" : "px-2 py-1", cls, e.done && "line-through opacity-60")} style={style}>
                  {name}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    )
  }

  /** Abre el diálogo de impresión con solo el horario (ahí eliges "Guardar como PDF"). */
  function exportPdf() {
    const title = document.title
    document.title = "Mi horario"
    window.print()
    document.title = title
  }

  /** Cada clase como evento semanal entre las fechas elegidas, en un archivo que abre cualquier calendario. */
  function exportIcs({ desde, hasta }: Rango) {
    downloadIcs("horario.ics", classes.flatMap((c) => {
      const subject = subjects.find((s) => s.id === c.subjectId), when = weeklyIn(c.day, desde, hasta)
      return when ? [{
        uid: c.id, title: subject?.name ?? "Clase", ...when, startMin: c.startTime, endMin: c.endTime,
        location: c.room || undefined, description: c.group ? `Grupo ${c.group}` : undefined,
      }] : []
    }))
    toast("Abre el archivo para agregarlo a tu calendario.")
  }
  const [calOpen, setCalOpen] = useState(false)

  const [exportOpen, setExportOpen] = useState(false)
  useSheetBack(!!exportOpen, () => setExportOpen(false))
  const pick = (run: () => void) => { setExportOpen(false); setTimeout(run, 250) } // la hoja se cierra antes de abrir lo siguiente
  const [resetAsk, setResetAsk] = useState(false) // confirmación de «Empezar de cero» en la tarjeta de armar horario

  /** Pasa la propuesta elegida a Mi semestre: reutiliza las materias que ya existen (mismo vínculo o nombre), crea las que faltan
   *  y reemplaza solo las clases de las materias que vienen del plan. Notas, faltas y agenda no se tocan.
   *  Si una clase sigue en el mismo día y hora, conserva su salón y su profesor; si cambia, la materia conserva su profesor. */
  function applyPlan(p: SavedPlan, picks: PlanPick[], colors: Record<string, ColorSwatch>) {
    const before = { subjects, classes, plan }
    const links = { ...p.links }
    let subs = subjects
    for (const { course } of picks) {
      const found = subs.find((s) => s.id === links[course.code]) ?? subs.find((s) => norm(s.name) === norm(course.name))
      if (found) { links[course.code] = found.id; continue }
      const id = crypto.randomUUID(), col = colors[course.code] ?? pickDefaultColor(subs)
      subs = [...subs, { id, name: titleCase(course.name), bg: col.bg, border: col.border }]
      links[course.code] = id
    }
    const fromPlan = new Set(Object.values(links))
    const old = classes.filter((c) => fromPlan.has(c.subjectId))
    const added: ClassSession[] = picks.flatMap(({ course, opt }) => opt.ses.map((s) => {
      const subjectId = links[course.code]
      const same = old.find((c) => c.subjectId === subjectId && c.day === s.d && c.startTime === s.s && c.endTime === s.e)
      const teacherId = same?.teacherId ?? old.find((c) => c.subjectId === subjectId && c.teacherId)?.teacherId
      return { id: crypto.randomUUID(), subjectId, day: s.d, startTime: s.s, endTime: s.e, group: opt.groups[0], room: same?.room || s.room || "", teacherId }
    }))
    setSubjects(subs)
    setClasses([...classes.filter((c) => !fromPlan.has(c.subjectId)), ...added])
    setSubjectConfigs((prev) => withPlan(prev, { ...p, links }))
    setPlanning(false)
    changeView("semana")
    toast(
      `Horario listo: ${plural(added.length, "clase", "clases")} de ${plural(picks.length, "materia", "materias")}${old.length ? `. Reemplaza ${plural(old.length, "clase que tenías", "clases que tenías")}` : ""}.`,
      () => {
        setSubjects(before.subjects)
        setClasses(before.classes)
        setSubjectConfigs((prev) => withPlan(prev, before.plan))
      },
    )
  }

  if (planning && view === "semana") return (
    <div className="space-y-5 animate-fade-in">
      <header className="flex items-end justify-between gap-3 max-sm:gap-0">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight">Armar horario</h2>
          <p className="hidden text-muted-foreground md:block">Desde tu horario inscrito, o desde la oferta de tu universidad sin cruces.</p>
        </div>
        {plan?.courses.length ? (
          <Button onClick={() => setPlanning(false)} variant="ghost" size="sm"><ArrowLeft className="mr-1 size-4" />{classes.length ? "Mi horario" : "Salir"}</Button>
        ) : null}
      </header>
      <ArmarHorario plan={plan} subjects={subjects} classes={classes} timeLabel={timeLabel}
        onChange={(next) => setSubjectConfigs((prev) => withPlan(prev, next))} onApply={applyPlan} onClose={() => setPlanning(false)} />
    </div>
  )

  return (
    <div className="space-y-5 pb-16 animate-fade-in md:pb-0">
      {mounted && <HorarioPrint subjects={subjects} classes={classes} format={settings.timeFormat} siete={settings.semana === "7"} />}
      <Dialog open={!!exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Compartir horario</DialogTitle>
            <DialogDescription>Pásaselo a un amigo o llévalo contigo.</DialogDescription>
          </DialogHeader>
          {/* Como la hoja de compartir del celular: a dónde va, en una sola fila */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { Icon: Share2, title: "Código", sub: "para un amigo", run: () => onCode({ kind: "compartir" }) },
              { Icon: CalendarPlus, title: "Calendario", sub: "el que ya usas", run: () => setCalOpen(true) },
              { Icon: FileText, title: "PDF", sub: "para imprimir", run: exportPdf },
            ].map(({ Icon, title, sub, run }) => (
              <button key={title} type="button" onClick={() => pick(run)}
                className="lift flex min-w-0 flex-col items-center gap-2 rounded-xl border bg-card px-1 py-4 text-center">
                <IconTile Icon={Icon} />
                <span className="min-w-0 max-w-full">
                  <span className="block font-semibold max-[22rem]:text-[13px]">{title}</span>
                  <span className="block text-xs text-muted-foreground">{sub}</span>
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {calOpen && <CalendarioDialog semester={semesters.activeId} fechas={sem?.desde && sem.hasta ? { desde: sem.desde, hasta: sem.hasta } : undefined} onClose={() => setCalOpen(false)} onFile={exportIcs} />}
      {/* Cabecera */}
      <header className={cn("flex items-end justify-between gap-3 max-sm:gap-0", view !== "semana" && "max-md:sr-only")}>
        <div className="min-w-0">
          <h2 className={cn("text-xl font-semibold tracking-tight", "max-lg:sr-only")}>{view === "semana" ? (conAgenda ? "Tu agenda" : "Mi horario") : view === "materias" ? "Mis materias" : "Mis profesores"}</h2>
          {/* en Materias la cuenta ya es el título de la lista */}
          <p className={cn("hidden tabular-nums text-muted-foreground", view !== "materias" && "md:block")}>
            {view === "profesores"
              ? plural(teachers.length, "profesor", "profesores")
              : classes.length === 0
              ? "Todavía no tienes clases."
              : conAgenda ? <>Vacaciones · clases del {fechasLink}</>
              : <>
                  {plural(classes.length, "clase", "clases")} · {hoursText(totalHours)} h por semana · {fechasLink}
                  {clashCount > 0 && <> · <span aria-hidden className="inline-block size-2 -translate-y-px rounded-full bg-warning" /> {plural(clashCount, "cruce", "cruces")}</>}
                </>}
          </p>
        </div>
        {view === "materias" && subjects.length > 0 && (
          <Button onClick={() => setRequest({ kind: "new" })} size="sm" className="hidden shrink-0 md:inline-flex"><Plus className="mr-1 size-4" /> Materia o actividad</Button>
        )}
        {view === "profesores" && teachers.length > 0 && (
          <Button onClick={() => setTeacherRequest({ kind: "new" })} size="sm" className="hidden shrink-0 md:inline-flex"><Plus className="mr-1 size-4" /> Profesor</Button>
        )}
        {view === "semana" && classes.length > 0 && (
          <div className="flex flex-1 items-center justify-between gap-2 sm:hidden">
            <div className="flex gap-0.5 rounded-lg bg-muted p-1" role="group" aria-label="Cómo ver el horario">
              {([["lista", "Día"], ["semana", "Semana"]] as const).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={mobileView === v} onClick={() => setMobileView(v)}
                  className={cn("h-10 rounded-md px-3.5 text-sm font-medium transition-colors max-[359px]:px-2.5", mobileView === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground")}>
                  {label}
                </button>
              ))}
            </div>
            {/* armar el horario es lo principal de la app: con su nombre a la vista, no detrás de «⋯» */}
            <div className="flex gap-2">
              <Button onClick={() => setPlanning(true)} variant="outline" className={cn("h-11 px-3", conAgenda && "hidden")}>
                <CalendarCog className="mr-1 size-4" />Armar<span className="max-[399px]:hidden">&nbsp;horario</span>
              </Button>
              <Button onClick={() => setExportOpen(true)} variant="outline" size="icon" aria-label="Compartir horario" className="size-11">
                <Share className="size-5" />
              </Button>
            </div>
          </div>
        )}
        {view === "semana" && classes.length > 0 && (
          <div className="flex items-center gap-2 max-sm:hidden">
            <Button onClick={() => setPlanning(true)} variant="outline" size="sm" className={cn(conAgenda && "hidden")}>
              <CalendarCog className="mr-1 size-4" />Armar horario
            </Button>
            {/* Un solo botón para sacar el horario de la app: un amigo, el calendario o PDF */}
            <Button onClick={() => setExportOpen(true)} variant="outline" size="sm" aria-label="Compartir horario" title="Compartir horario" className="max-sm:w-11 max-sm:px-0">
              <Share className="size-4 sm:mr-1" />
              <span className="hidden sm:inline">Compartir</span>
            </Button>
            <Button onClick={() => openNew()} size="sm" className={cn("hidden", !conAgenda && "md:inline-flex")}>
              <Plus className="mr-1 size-4" /> Clase
            </Button>
          </div>
        )}
      </header>
      {/* Móvil: agregar con el botón flotante, como en la agenda */}
      {view === "semana" && classes.length > 0 && (vac && !plano
        ? <Fab label="Anotar en la agenda" onClick={() => onNavigate("examenes", `nuevo:${week ? addDays(week.monday, day) : today}`)} />
        : <Fab label="Nueva clase" onClick={() => openNew()} />)}
      {view === "materias" && subjects.length > 0 && <Fab label="Nueva materia o actividad" onClick={() => setRequest({ kind: "new" })} />}
      {view === "profesores" && teachers.length > 0 && <Fab label="Nuevo profesor" onClick={() => setTeacherRequest({ kind: "new" })} />}

      {view === "profesores" ? (
        <ProfesoresTab
          semesters={semesters}
          teachers={teachers}
          setTeachers={setTeachers}
          subjects={subjects}
          setSubjects={setSubjects}
          classes={classes}
          setClasses={setClasses}
          timeLabel={timeLabel}
          nowMin={nowMin}
          todayIdx={realTodayIdx}
          request={teacherRequest}
          onRequestHandled={clearTeacherRequest}
          onOpenSubject={(subjectId) => { setRequest({ kind: "open", subjectId }); changeView("materias") }}
        />
      ) : view === "materias" ? (
        <MateriasTab
          subjects={subjects}
          setSubjects={setSubjects}
          classes={classes}
          setClasses={setClasses}
          setGrades={setGrades}
          setExams={setExams}
          setAbsences={setAbsences}
          setSubjectConfigs={setSubjectConfigs}
          teachers={teachers}
          setTeachers={setTeachers}
          hidden={hidden}
          onToggleHidden={onToggleHidden}
          onPromedio={onPromedio}
          timeLabel={timeLabel}
          onAddClass={(subjectId) => openNew(subjectId)}
          onEditClass={openEdit}
          onOpenTeacher={(teacherId) => { setTeacherRequest({ kind: "open", teacherId }); changeView("profesores") }}
          request={request}
          onRequestHandled={clearRequest}
        />
      ) : (
        <>
      {/* Horario vacío: armarlo desde la oferta de la universidad (PDF o fotos) o, si prefieres, a mano */}
      {classes.length === 0 && (
        <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr]">
          <section className="rounded-xl border bg-card p-5 sm:p-6">
            <h3 className="text-lg font-semibold">{plan?.courses.length ? "Sigue armando tu horario" : "Pásalo desde tu universidad"}</h3>
            <p className="mt-1 max-w-md text-muted-foreground">
              {plan?.courses.length
                ? `Elegiste ${plural(plan.sel.length, "materia", "materias")} de la oferta${plan.file ? ` (${plan.file})` : ""}. Retoma donde ibas.`
                : "Sube el PDF o un pantallazo de tu horario inscrito y lo pasamos tal cual. Si aún no inscribes, sube la oferta de grupos y te proponemos semanas sin cruces."}
            </p>
            {resetAsk ? (
              <div role="alert" className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-muted p-3">
                <span className="min-w-0 flex-1">Se borran la oferta y las materias que elegiste. Tu horario no cambia.</span>
                <span className="flex gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setResetAsk(false)}>Cancelar</Button>
                  <Button size="sm" onClick={() => { setSubjectConfigs((prev) => withPlan(prev, undefined)); setResetAsk(false); setPlanning(true) }}>Empezar de cero</Button>
                </span>
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap items-center gap-2">
                <Button onClick={() => setPlanning(true)} className="max-sm:w-full">
                  {plan?.courses.length ? "Continuar" : <><FileUp className="mr-1.5 size-4" />Subir PDF o fotos</>}
                </Button>
                {!!plan?.courses.length && (
                  <Button variant="ghost" onClick={() => setResetAsk(true)} className="text-muted-foreground max-sm:w-full">
                    <RotateCcw className="mr-1.5 size-4" />Empezar de cero
                  </Button>
                )}
              </div>
            )}
          </section>
          <section className="flex flex-col justify-center rounded-xl border border-dashed p-5 sm:p-6">
            <h3 className="font-semibold">O agrégalo a mano</h3>
            <p className="mt-1 mb-4 text-muted-foreground">Una clase a la vez: materia, días y hora. La materia la creas ahí mismo.</p>
            <Button variant="outline" className="w-fit max-sm:w-full" onClick={() => openNew()}><Plus className="mr-1.5 size-4" />Agregar una clase</Button>
          </section>
          <button type="button" onClick={() => onCode({ kind: "codigo" })} className="flex min-h-14 items-center gap-3 rounded-xl border bg-card px-5 py-3 text-left transition-colors hover:bg-muted/60 sm:col-span-2 sm:px-6">
            <Ticket aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1"><span className="font-medium">¿Un amigo ya lo tiene?</span> <span className="text-muted-foreground">Pega su código y copia su horario.</span></span>
          </button>
        </div>
      )}

      {/* Vacaciones: qué se está viendo y un enlace a lo otro. Un enlace y no otra fila de botones: junto a «Día / Semana» se confundían */}
      {classes.length > 0 && vac && sem && (
        <section aria-label="Vacaciones" className="mb-3 rounded-xl border bg-card px-4 pt-3 sm:px-5">
          {/* las fechas son tocables (en el computador ya están bajo el título) */}
          <p className="min-w-0 text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{plano ? "Tu horario de clases." : "Estás de vacaciones."}</span> <span className="md:hidden">Clases: {fechasLink}</span>
          </p>
          <button type="button" onClick={() => setModo(plano ? "agenda" : "horario")} className="flex min-h-11 w-full items-center gap-2 text-start text-sm font-medium text-brand">
            <span className="min-w-0 flex-1">{plano ? "Volver a tu agenda" : "Ver tu horario de clases"}</span>
            <ChevronRight aria-hidden className="size-4 shrink-0" />
          </button>
          {sem.hasta && today! > sem.hasta && (
            <button type="button" onClick={onNuevoSemestre} className="flex min-h-11 w-full items-center gap-2 border-t py-2 text-start text-sm">
              <span className="min-w-0 flex-1"><span className="font-medium">¿Ya viene el próximo semestre?</span> <span className="text-muted-foreground">Empieza {nextSemesterName(sem.name)}; tus planes personales pasan contigo.</span></span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}
        </section>
      )}

      {classes.length > 0 && (
        <>
          {/* ───────── Móvil ───────── */}
          <div className="space-y-3 overflow-x-clip sm:hidden">
            {/* Días: la fecha y un punto por clase, del color de su materia (en la vista Semana ya están en la cuadrícula) */}
            {mobileView === "lista" ? <div role="group" aria-label="Día" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
              {days.map((d) => {
                const list = classesForDay(d), np = plansOn(d).length, ne = eventsOn(d).filter((e) => !e.done).length
                const clash = list.some((c) => clashes.has(c.id))
                const on = d === day
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => pickDay(d)}
                    aria-pressed={on}
                    aria-label={`${DAYS[d]}${d === todayIdx ? " (hoy)" : ""}: ${list.length === 0 ? "sin clases" : plural(list.length, "clase", "clases")}${np ? `, ${plural(np, "plan", "planes")}` : ""}${ne ? `, ${ne} en la agenda` : ""}${clash ? ", con un cruce" : ""}`}
                    className={cn("flex min-h-18 select-none flex-col items-center justify-center gap-1 rounded-lg py-1", !weekDates && on && "bg-muted")}
                  >
                    <span className={cn("text-xs font-medium", on ? "text-foreground" : "text-muted-foreground")}>{DAY_SHORT[d]}</span>
                    <span className={cn("num grid size-9 place-items-center rounded-full font-semibold transition-colors duration-200 tight:size-auto tight:min-w-7 tight:px-1", !weekDates && "hidden",
                      on ? "bg-brand text-brand-foreground" : d === todayIdx ? "bg-brand/12 text-brand" : "")}>
                      {weekDates?.[d] ?? ""}
                    </span>
                    <span aria-hidden className="flex h-2 items-center gap-0.5">
                      {list.slice(0, 4).map((c) => <span key={c.id} className="size-1.5 rounded-full" style={{ background: getSubject(subjects, c.subjectId)?.border }} />)}
                      {np > 0 && <span className="size-1.5 rounded-full bg-brand" />}
                      {conAgenda && ne > 0 && <span className="size-1.5 rounded-full bg-muted-foreground" />}
                      {clash && <AlertTriangle className="ml-0.5 size-3 text-warning" />}
                    </span>
                  </button>
                )
              })}
            </div> : !vac && (
              <p className="tabular-nums text-muted-foreground" aria-live="polite">{conAgenda ? <>Vacaciones · clases del {fechasLink}</> : <>{plural(classes.length, "clase", "clases")} · {hoursText(totalHours)}{" "}h por semana · {fechasLink}</>}</p>
            )}

            <div key={mobileView === "semana" ? "semana" : day} className={cn("touch-pan-y", mobileView === "semana" ? "animate-fade-in" : "animate-push pt-2")} style={{ "--push": `${slide * 24}px` } as React.CSSProperties}
              onTouchStart={mobileView === "lista" ? handleTouchStart : undefined} onTouchEnd={mobileView === "lista" ? handleTouchEnd : undefined}>
              {mobileView === "lista" ? (
                <HorarioDia day={day} date={weekDates?.[day]} now={day === todayIdx ? nowMin : null} classes={classesForDay(day)} plans={plansOn(day)} events={eventsOn(day)}
                  subjects={subjects} kindName={(id) => findKind(kinds, id).name} kindColor={(id) => KIND_COLORS[findKind(kinds, id).color]} clashes={clashes} teacherOf={teacherOf} timeLabel={timeLabel} durText={durText}
                  next={[1, 2, 3, 4, 5, 6].flatMap((n) => classesForDay((day + n) % 7))[0]}
                  onClass={openEdit} onPlan={onOpenPlan} onEvent={(e) => onNavigate("examenes", e.id)} onDay={pickDay}
                  {...(conAgenda ? { onNew: () => {}, newLabel: "", resumen: vacResumen(eventsOn(day).length) } : { onNew: () => openNew() })} />
              ) : (
                // La semana entera en pequeño: mismos bloques y la misma línea de «ahora» que en PC
                <div className="overflow-hidden rounded-xl border bg-card">
                  <div className="flex border-b">
                    <div className="w-8 shrink-0" />
                    {days.map((d) => (
                      <button key={d} type="button" onClick={() => { setSelectedMobileDay(d); setMobileView("lista") }}
                        aria-label={`Ver la lista del ${DAYS[d].toLowerCase()}${d === todayIdx ? " (hoy)" : ""}`}
                        className="flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 border-l border-border/70 py-1 text-xs transition-colors hover:bg-muted/60">
                        <span className={cn("font-medium", d === todayIdx ? "text-foreground" : "text-muted-foreground")}>{DAY_SHORT[d]}</span>
                        <span className={cn("num grid size-6 place-items-center rounded-full font-semibold", d === todayIdx && "bg-brand text-brand-foreground")}>{weekDates?.[d] ?? ""}</span>
                      </button>
                    ))}
                  </div>
                  {allDayRow(true)}
                  <div className={cn("flex", allDay && "border-t")} style={{ height: gridHeight }}>
                    <div className="relative w-8 shrink-0">
                      {hours.map((h) => (
                        <span key={h} className="num absolute right-1.5 text-xs text-muted-foreground" style={{ top: minutesToPx(h * 60) - 8 }}>
                          {settings.timeFormat === "12h" ? h % 12 || 12 : h}
                        </span>
                      ))}
                    </div>
                    {days.map((d) => {
                      const list = classesForDay(d), withFriends = plansOn(d), { on, timed } = agendaOf(d)
                      const cols = clashColumns([...list, ...withFriends, ...timed])
                      return (
                        <div key={d} className="relative min-w-0 flex-1 border-l border-border/70">
                          {d === todayIdx && <div aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/[0.04]" />}
                          {hours.map((h) => (
                            <div key={h} className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: minutesToPx(h * 60) }} />
                          ))}
                          {nowLine(d)}
                          {list.map((c, i) => block(c, true, cols.get(c.id), Math.min(d * 40 + i * 30, 320), true, on.get(c.id)))}
                          {withFriends.map((p) => planBlock(p, cols.get(p.id), Math.min(d * 40 + 60, 320), true))}
                          {timed.map((t, i) => eventBlock(t, cols.get(t.id), Math.min(d * 40 + i * 30, 320), true))}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ───────── Tablet / escritorio: semana completa ───────── */}
          <div className="relative hidden overflow-x-auto rounded-xl border bg-card sm:block">
            <div className="relative min-w-[600px]">
              {/* Días */}
              <div className="flex px-1 py-2">
                <div className="w-[4.5rem] shrink-0" />
                {days.map((d) => (
                  <div key={d} className="mx-0.5 flex flex-1 items-center justify-center gap-2">
                    <span className={cn("font-semibold", d === todayIdx ? "text-foreground" : "text-muted-foreground")}>
                      {DAY_SHORT[d]}{d === todayIdx && <span className="sr-only"> (hoy)</span>}
                    </span>
                    <span className={cn("num grid size-7 place-items-center rounded-full font-semibold", d === todayIdx && "bg-brand text-brand-foreground")}>
                      {weekDates?.[d] ?? ""}
                    </span>
                  </div>
                ))}
              </div>

              {allDayRow(false)}
              {/* Cuadrícula */}
              <div className="flex overflow-hidden border-t" style={{ height: gridHeight }}>
                <div className="relative w-[4.5rem] shrink-0">
                  {hours.map((h) => (
                    <div
                      key={h}
                      className="num absolute right-0 left-0 flex items-start justify-end pr-3 text-xs text-muted-foreground"
                      style={{ top: minutesToPx(h * 60) - 8 }}
                    >
                      {hourLabel(h, settings.timeFormat)}
                    </div>
                  ))}
                  {nowVisible && (
                    <span className="num absolute right-1.5 z-10 -translate-y-1/2 rounded-md bg-now px-1.5 py-0.5 text-xs font-semibold text-background" style={{ top: minutesToPx(nowMin!) }}>
                      {timeLabel(nowMin!)}
                    </span>
                  )}
                </div>

                {days.map((d) => {
                  const list = classesForDay(d), withFriends = plansOn(d), { on, timed } = agendaOf(d)
                  const cols = clashColumns([...list, ...withFriends, ...timed])
                  return (
                    <div
                      key={d}
                      className="relative flex-1 cursor-cell border-l border-border/70"
                      onMouseMove={(e) => hoverSlot(e, d)}
                      onMouseLeave={() => setGhost(null)}
                      onClick={(e) => clickSlot(e, d)}
                    >
                      {d === todayIdx && (
                        <div aria-hidden className="pointer-events-none absolute inset-x-1 inset-y-0 rounded-lg bg-foreground/[0.04]" />
                      )}
                      {hours.map((h) => (
                        <div key={h} className="absolute left-0 right-0 border-t border-dashed border-border/60" style={{ top: minutesToPx(h * 60) }} />
                      ))}
                      {nowLine(d)}
                      {ghost?.day === d && (
                        <div
                          aria-hidden
                          className="pointer-events-none absolute right-1 left-1 z-[5] grid place-items-center rounded-md border border-dashed border-foreground/30 bg-foreground/[0.04] text-sm text-muted-foreground"
                          style={{ top: minutesToPx(ghost.min) + 1, height: PX_PER_HOUR * 2 - 3 }}
                        >
                          <span className="num flex items-center gap-1"><Plus className="size-3.5" />{timeLabel(ghost.min)}</span>
                        </div>
                      )}
                      {list.map((c, i) => block(c, false, cols.get(c.id), Math.min(d * 45 + i * 30, 360), false, on.get(c.id)))}
                      {withFriends.map((p) => planBlock(p, cols.get(p.id), Math.min(d * 45 + 60, 360)))}
                      {timed.map((t, i) => eventBlock(t, cols.get(t.id), Math.min(d * 45 + i * 30, 360)))}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </>
      )}
        </>
      )}

      <ClaseDialog
        state={dialog}
        onClose={() => setDialog(null)}
        teachers={teachers}
        subjects={subjects}
        setSubjects={setSubjects}
        classes={classes}
        setClasses={setClasses}
        timeLabel={timeLabel}
        onOpenSubject={(subjectId) => { setRequest({ kind: "open", subjectId }); changeView("materias") }}
      />
    </div>
  )
}
