"use client"

import { useCallback, useEffect, useMemo, useState, useRef } from "react"
import { Plus, Download, CalendarPlus, Ellipsis, Share, FileUp, CalendarCog, ArrowLeft, RotateCcw, Share2, Users, AlertTriangle, Ticket } from "lucide-react"
import { ArmarHorario, type PlanPick } from "./armar-horario"
import { pickDefaultColor } from "./materias-tab"
import { withPlan, titleCase, type ColorSwatch } from "@/lib/horario-data"
import type { SavedPlan } from "@/lib/schedule-planner"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useSheetBack } from "@/lib/use-sheet-back"
import { downloadIcs, nextWeekday } from "@/lib/ics"
import { Button } from "@/components/ui/button"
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
  onCompare: () => void
  /** Para la ficha de cada materia: dónde se ve y la ventana «Créditos y promedio» */
  hidden: HiddenMap
  onToggleHidden: (view: keyof HiddenMap, subjectId: string) => void
  onPromedio: () => void
}
type HorarioView = "semana" | "materias" | "profesores"

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()

/** Minutos desde medianoche "ahora", refrescado cada 30 s (null hasta montar, para no romper la hidratación). */
function useNowMinutes() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => { const d = new Date(); setNow(d.getHours() * 60 + d.getMinutes()) }
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

export function HorarioTab({ subjects, setSubjects, classes, setClasses, setGrades, setExams, setAbsences, setSubjectConfigs, semesters, teachers, setTeachers, plan, planning, setPlanning, view, onView: changeView, plans, onOpenPlan, onCode, onCompare, hidden, onToggleHidden, onPromedio }: Props) {
  const { settings } = useSettings()
  const toast = useToast()
  const PX_PER_HOUR = ROW_PX[settings.rowHeight]
  const timeLabel = (minutes: number) => minutesToLabel(minutes, settings.timeFormat)
  const nowMin = useNowMinutes()
  // la fecha solo se lee en el navegador (null/-1 hasta montar): así el servidor y el teléfono no discrepan por la zona horaria
  const mounted = nowMin !== null
  const todayIdx = mounted ? todayIndex() : -1
  const [dialog, setDialog] = useState<ClassDialogState | null>(null)
  const [request, setRequest] = useState<MateriasRequest | null>(null)
  const [teacherRequest, setTeacherRequest] = useState<ProfesoresRequest | null>(null)
  const clearRequest = useCallback(() => setRequest(null), [])
  const clearTeacherRequest = useCallback(() => setTeacherRequest(null), [])
  const [selectedMobileDay, setSelectedMobileDay] = useState(0)
  const touchStartX = useRef<number | null>(null)
  const touchStartY = useRef<number | null>(null)

  // La semana en curso; si hoy es fin de semana y no hay nada, la que viene
  const today = mounted ? ymd(new Date()) : null
  const week = useMemo(() => {
    if (!today) return null
    const t = weekdayOf(today)
    const monday = addDays(mondayOf(today), t < 5 || classes.some((c) => c.day === t) || occurrences(plans, today, today).length ? 0 : 7)
    return { monday, plans: occurrences(plans, monday, addDays(monday, 6)).map((o) => ({ ...o.plan, id: `p:${o.plan.id}`, plan: o.plan as PlanView, day: weekdayOf(o.date), startTime: o.plan.start, endTime: o.plan.end })) }
  }, [today, classes, plans])
  type PlanBlock = NonNullable<typeof week>["plans"][number]
  const plansOn = (d: number) => week?.plans.filter((p) => p.day === d) ?? []
  // Sábado y domingo aparecen solo si tienen clases o planes
  const days = useMemo(() => visibleDays([...classes, ...(week?.plans ?? [])].map((c) => c.day)), [classes, week])
  const day = days.includes(selectedMobileDay) ? selectedMobileDay : 0
  const clashes = useMemo(() => clashesOf(classes), [classes])
  const clashCount = [...clashes.values()].reduce((n, l) => n + l.length, 0) / 2

  // Al abrir: la vista y el día pedidos en la dirección (desde Hoy se llega a una clase concreta), o el día de hoy.
  // Una sola vez: revealFromUrl quita ?ver= y en desarrollo React repite los efectos al montar.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const params = new URL(window.location.href).searchParams
    const target = classes.find((c) => c.id === params.get("ver"))
    const t = todayIndex()
    const now = ymd(new Date())
    setSelectedMobileDay(target ? target.day : t < 5 || classes.some((c) => c.day === t) || occurrences(plans, now, now).length ? t : 0)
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
      setSelectedMobileDay(days[Math.max(0, Math.min(days.length - 1, i + (diffX > 0 ? 1 : -1)))])
    }
    touchStartX.current = null
    touchStartY.current = null
  }

  // Calcular rango horario dinámico
  const { gridStartMin, gridEndMin, hours } = useMemo(() => {
    const startH = DEFAULT_START_HOUR
    let endH = DEFAULT_END_HOUR

    if (classes.length > 0) {
      const maxEnd = Math.max(...[...classes, ...(week?.plans ?? [])].map((c) => c.endTime))
      const desiredEndH = Math.ceil(maxEnd / 60) + 1 // siempre 1 hora extra en blanco tras la última clase
      if (desiredEndH > endH) endH = desiredEndH
    }

    const hrs: number[] = []
    for (let h = startH; h <= endH; h++) hrs.push(h)
    return { gridStartMin: startH * 60, gridEndMin: endH * 60, hours: hrs }
  }, [classes, week])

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
    setDialog({ day: d, startMin: slotAt(e) })
  }

  function openEdit(c: ClassSession) {
    setDialog({ cls: c, day: c.day, startMin: c.startTime })
  }

  function classesForDay(d: number) {
    return classes.filter((c) => c.day === d).sort((a, b) => a.startTime - b.startTime)
  }

  // vista móvil: la lista de un día, o la semana entera en pequeño (como en PC)
  const [chosenView, setMobileView] = useState<"lista" | "semana" | null>(null) // null = la de Ajustes
  const mobileView = chosenView ?? (settings.scheduleView === "semana" ? "semana" : "lista")
  // fantasma "+" al pasar el cursor por un hueco de la semana (escritorio): clic = nueva clase ahí
  const [ghost, setGhost] = useState<{ day: number; min: number } | null>(null)

  const totalHours = classes.reduce((n, c) => n + (c.endTime - c.startTime), 0) / 60
  const durText = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`)
  const hoursText = (h: number) => (Number.isInteger(h) ? String(h) : fmt(h))
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  // número de cada día en la semana que se muestra
  const weekDates = week && DAYS.map((_, i) => dateOf(addDays(week.monday, i)).getDate())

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
  function block(c: ClassSession, mobile: boolean, pos = { col: 0, cols: 1 }, delay = 0, tight = false) {
    const subject = getSubject(subjects, c.subjectId)
    if (!subject) return null
    const st = stateOf(c)
    const h = Math.max(durationPx(c.startTime, c.endTime) - 3, tight ? 20 : 28)
    // estrecho: la semana del teléfono, o clases que se cruzan y van lado a lado. Ahí el nombre usa todo el alto
    // (la hora ya la dice la cuadrícula) en vez de cortarse en dos líneas
    const narrow = tight || pos.cols > 1
    const compact = narrow || h < 44
    const gap = tight ? 2 : 4 // margen a cada lado dentro de la columna del día
    const clash = clashes.has(c.id)
    const teacher = teacherOf(c)
    const time = `${timeLabel(c.startTime)}–${timeLabel(c.endTime)}`
    return (
      <button
        key={c.id}
        type="button"
        data-ver={mobile ? undefined : c.id}
        onClick={(e) => { e.stopPropagation(); openEdit(c) }}
        aria-label={[subject.name, `${DAYS[c.day]} de ${timeLabel(c.startTime)} a ${timeLabel(c.endTime)}`, c.room, st === "live" && "en curso", clash && `se cruza con ${clashNames(c)}`].filter(Boolean).join(", ")}
        title={[subject.name, time, c.room, c.group && `Grupo ${c.group}`, teacher, clash && `Se cruza con ${clashNames(c)}`].filter(Boolean).join(" · ")}
        className={cn(
          // Al pasar el cursor: se levanta un poco (2 px, 3 % más grande, sombra de elemento flotante); al tocar, se hunde apenas
          "subject-fill absolute animate-scale-in overflow-hidden rounded-md border text-left text-xs leading-tight transition-[filter,scale,translate,box-shadow] duration-200 ease-out",
          "hover:z-20 hover:-translate-y-0.5 hover:scale-[1.03] hover:shadow-[var(--float-shadow)] hover:brightness-[0.98] dark:hover:brightness-110 active:translate-y-0 active:scale-[0.985]",
          tight ? "hyphens-auto px-1 py-1 [overflow-wrap:anywhere]" : narrow ? "hyphens-auto px-1.5 py-1 [overflow-wrap:anywhere]" : "px-2 py-1.5",
          st === "done" && "opacity-70",
          st === "live" && "z-10 ring-2 ring-now ring-offset-1 ring-offset-card",
        )}
        style={{
          ...subjectVars(subject), top: minutesToPx(c.startTime) + 1, height: h, animationDelay: `${delay}ms`,
          left: `calc(${pos.col} * (100% - ${gap * 2}px) / ${pos.cols} + ${gap}px)`, width: `calc((100% - ${gap * 2}px) / ${pos.cols} - 2px)`,
        }}
      >
        <span className={cn("block font-semibold", !narrow && (compact ? "line-clamp-1" : "line-clamp-2"))}
          style={narrow ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((h - 8) / 16)), overflow: "hidden" } : undefined}>
          {subject.name}
        </span>
        {!compact && <span className="mt-0.5 block tabular-nums opacity-80">{time}</span>}
        {!compact && c.room && h >= 90 && <span className="block truncate opacity-80">{c.room}</span>}
        {!mobile && h >= 110 && teacher && <span className="block truncate opacity-80">{teacher}</span>}
      </button>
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

  /** Abre el diálogo de impresión con solo el horario (ahí eliges "Guardar como PDF"). */
  function exportPdf() {
    const title = document.title
    document.title = "Mi horario"
    window.print()
    document.title = title
  }

  /** Cada clase como evento semanal (16 semanas, lo típico de un semestre; se puede recortar en el calendario). */
  function exportIcs() {
    downloadIcs("horario.ics", classes.map((c) => {
      const subject = subjects.find((s) => s.id === c.subjectId)
      return {
        uid: c.id, title: subject?.name ?? "Clase", date: nextWeekday(c.day), startMin: c.startTime, endMin: c.endTime,
        location: c.room || undefined, description: c.group ? `Grupo ${c.group}` : undefined, weeklyCount: 16,
      }
    }))
  }

  // «menu»: en el celular, el botón ⋯ junta Armar horario y Exportar en una sola hoja
  const [exportOpen, setExportOpenState] = useState<false | "export" | "menu">(false)
  const setExportOpen = (o: boolean) => setExportOpenState(o ? "export" : false)
  useSheetBack(!!exportOpen, () => setExportOpen(false))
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
          <p className="hidden text-muted-foreground md:block">Desde la oferta de tu universidad, con la menor cantidad de huecos.</p>
        </div>
        {plan?.courses.length ? (
          <Button onClick={() => setPlanning(false)} variant="ghost" size="sm"><ArrowLeft className="mr-1 size-4" />{classes.length ? "Mi horario" : "Salir"}</Button>
        ) : null}
      </header>
      <ArmarHorario plan={plan} subjects={subjects} classes={classes} timeLabel={timeLabel}
        onChange={(next) => setSubjectConfigs((prev) => withPlan(prev, next))} onApply={applyPlan} onClose={() => setPlanning(false)} />
    </div>
  )

  const dayList = classesForDay(day)
  // Las clases del día que se cruzan van juntas (una sola fila avisa del cruce, no una por clase)
  const dayPlans = plansOn(day)
  const dayGroups: { list: ClassSession[]; start: number; end: number; plan?: PlanBlock }[] = []
  for (const c of dayList) {
    const g = dayGroups[dayGroups.length - 1]
    if (g && c.startTime < g.end) { g.list.push(c); g.end = Math.max(g.end, c.endTime) }
    else dayGroups.push({ list: [c], start: c.startTime, end: c.endTime })
  }
  // los planes van en su hora, cada uno en su fila
  for (const p of dayPlans) dayGroups.push({ list: [], start: p.startTime, end: p.endTime, plan: p })
  dayGroups.sort((a, b) => a.start - b.start)
  const dayHours = dayList.reduce((n, c) => n + (c.endTime - c.startTime), 0) / 60

  return (
    <div className="space-y-5 pb-16 animate-fade-in md:pb-0">
      {mounted && <HorarioPrint subjects={subjects} classes={classes} format={settings.timeFormat} />}
      <Dialog open={!!exportOpen} onOpenChange={setExportOpen}>
        <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{exportOpen === "menu" ? "Tu horario" : "Compartir horario"}</DialogTitle>
            <DialogDescription>{exportOpen === "menu" ? "Compáralo, compártelo o ármalo de nuevo." : "Pásaselo a un amigo, llévalo a tu calendario o guárdalo en PDF."}</DialogDescription>
          </DialogHeader>
          <div className="divide-y overflow-hidden rounded-lg border">
            {[
              ...(exportOpen === "menu" ? [{ Icon: Users, title: "Comparar con amigos", sub: "Clases en común y horas libres a la vez.", run: onCompare }] : []),
              { Icon: Share2, title: "Compartir con un código", sub: "Quien lo pegue copia tu horario completo.", run: () => onCode({ kind: "compartir" }) },
              ...(exportOpen === "menu" ? [{ Icon: CalendarCog, title: "Armar horario", sub: "Desde la oferta de tu universidad, sin cruces.", run: () => setPlanning(true) }] : []),
              { Icon: CalendarPlus, title: "Agregar a mi calendario", sub: "Google, Apple u Outlook. Se repite 16 semanas.", run: exportIcs },
              { Icon: Download, title: "Guardar como PDF", sub: "Para imprimir o enviar como archivo.", run: exportPdf },
            ].map(({ Icon, title, sub, run }) => (
              <button key={title} type="button" onClick={() => { setExportOpen(false); setTimeout(run, 250) }}
                className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand"><Icon className="size-5" /></span>
                <span className="min-w-0">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-muted-foreground">{sub}</span>
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {/* Cabecera */}
      <header className={cn("flex items-end justify-between gap-3 max-sm:gap-0", view !== "semana" && "max-md:sr-only")}>
        <div className="min-w-0">
          <h2 className={cn("text-xl font-semibold tracking-tight", "max-lg:sr-only")}>{view === "semana" ? "Mi horario" : view === "materias" ? "Mis materias" : "Mis profesores"}</h2>
          {/* en Materias la cuenta ya es el título de la lista */}
          <p className={cn("hidden tabular-nums text-muted-foreground", view !== "materias" && "md:block")}>
            {view === "profesores"
              ? plural(teachers.length, "profesor", "profesores")
              : classes.length === 0
              ? "Todavía no tienes clases."
              : <>
                  {plural(classes.length, "clase", "clases")} · {hoursText(totalHours)} h por semana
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
                  className={cn("h-9 rounded-md px-3.5 text-sm font-medium transition-colors", mobileView === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground")}>
                  {label}
                </button>
              ))}
            </div>
            <Button onClick={() => setExportOpenState("menu")} variant="outline" size="icon" aria-label="Más opciones: comparar, compartir o armar el horario" className="size-11">
              <Ellipsis className="size-5" />
            </Button>
          </div>
        )}
        {view === "semana" && classes.length > 0 && (
          <div className="flex items-center gap-2 max-sm:hidden">
            <Button onClick={() => setPlanning(true)} variant="outline" size="sm">
              <CalendarCog className="mr-1 size-4" />Armar horario
            </Button>
            {/* Un solo botón para sacar el horario de la app: un amigo, el calendario o PDF */}
            <Button onClick={() => setExportOpen(true)} variant="outline" size="sm" aria-label="Compartir horario" title="Compartir horario" className="max-sm:w-11 max-sm:px-0">
              <Share className="size-4 sm:mr-1" />
              <span className="hidden sm:inline">Compartir</span>
            </Button>
            <Button onClick={() => openNew()} size="sm" className="hidden md:inline-flex">
              <Plus className="mr-1 size-4" /> Clase
            </Button>
          </div>
        )}
      </header>
      {/* Móvil: agregar con el botón flotante, como en la agenda */}
      {view === "semana" && classes.length > 0 && <Fab label="Nueva clase" onClick={() => openNew()} />}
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
          todayIdx={todayIdx}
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
            <h3 className="text-lg font-semibold">{plan?.courses.length ? "Sigue armando tu horario" : "Ármalo con la oferta de tu universidad"}</h3>
            <p className="mt-1 max-w-md text-muted-foreground">
              {plan?.courses.length
                ? `Elegiste ${plural(plan.sel.length, "materia", "materias")} de la oferta${plan.file ? ` (${plan.file})` : ""}. Retoma donde ibas.`
                : "Sube el PDF o unas fotos de los horarios que publica tu universidad, marca tus materias y elige la combinación con menos huecos."}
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

      {classes.length > 0 && (
        <>
          {/* ───────── Móvil ───────── */}
          <div className="space-y-3 sm:hidden">
            {/* Días: fecha, cuántas clases hay y si alguna se cruza (en la vista Semana ya están en la cuadrícula) */}
            {mobileView === "lista" && <div role="group" aria-label="Día" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
              {days.map((d) => {
                const n = classesForDay(d).length, np = plansOn(d).length
                const clash = classes.some((c) => c.day === d && clashes.has(c.id))
                const on = d === day
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedMobileDay(d)}
                    aria-pressed={on}
                    aria-label={`${DAYS[d]}${d === todayIdx ? " (hoy)" : ""}: ${n === 0 ? "sin clases" : plural(n, "clase", "clases")}${np ? `, ${plural(np, "plan", "planes")}` : ""}${clash ? ", con un cruce" : ""}`}
                    className={cn("flex min-h-[4.25rem] select-none flex-col items-center justify-center gap-0.5 rounded-lg border py-1 transition-colors",
                      on ? "border-border bg-muted text-foreground" : "border-transparent text-muted-foreground hover:bg-muted/60")}
                  >
                    <span className="text-xs font-medium">{DAY_SHORT[d]}</span>
                    <span className={cn("num grid size-7 place-items-center rounded-full font-semibold tight:size-auto tight:min-w-7 tight:px-1", d === todayIdx && "bg-brand text-brand-foreground")}>
                      {weekDates?.[d] ?? ""}
                    </span>
                    <span aria-hidden className={cn("flex h-4 items-center gap-0.5 text-xs tabular-nums tight:h-auto", !on && "text-muted-foreground")}>
                      {n || ""}{np > 0 && <span className="ml-0.5 size-1.5 rounded-full bg-brand" />}{clash && <span className="ml-0.5 size-1.5 rounded-full bg-warning" />}
                    </span>
                  </button>
                )
              })}
            </div>}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="whitespace-nowrap tabular-nums text-muted-foreground tight:whitespace-normal" aria-live="polite">
                {mobileView === "semana" ? <>{plural(classes.length, "clase", "clases")} · {hoursText(totalHours)}{" "}h por semana</> : <>
                <b className="font-semibold text-foreground">{DAYS[day]}</b>
                {` · ${dayList.length === 0 ? "sin clases" : plural(dayList.length, "clase", "clases").replace(" ", "\u00a0")}${dayList.length ? ` · ${hoursText(dayHours)}\u00a0h` : ""}${dayPlans.length ? ` · ${plural(dayPlans.length, "plan", "planes").replace(" ", "\u00a0")}` : ""}`}
              </>}
              </p>
            </div>

            <div key={mobileView === "semana" ? "semana" : day} className="animate-fade-in touch-pan-y"
              onTouchStart={mobileView === "lista" ? handleTouchStart : undefined} onTouchEnd={mobileView === "lista" ? handleTouchEnd : undefined}>
              {mobileView === "lista" ? (
                dayGroups.length === 0 ? (
                  <div className="rounded-lg border border-dashed px-4 py-8 text-center text-muted-foreground">
                    Sin clases el {DAYS[day].toLowerCase()}.
                    <Button variant="outline" onClick={() => openNew()} className="mx-auto mt-3 flex"><Plus className="mr-1.5 size-4" />Agregar una clase</Button>
                  </div>
                ) : (
                  <ol className="stagger rows">
                    {dayGroups.map((g, gi) => {
                      const gap = gi ? g.start - Math.max(...dayGroups.slice(0, gi).map((x) => x.end)) : 0
                      const together = g.list.length > 1
                      const p = g.plan
                      const over = p && dayList.find((c) => c.startTime < p.endTime && p.startTime < c.endTime)
                      return (
                        <li key={p?.id ?? g.list[0].id}>
                          {gap >= 30 && (
                            <p className="border-b border-border/70 bg-muted/40 py-1.5 pl-24 h12:pl-30 text-sm tabular-nums text-muted-foreground">Libre · {durText(gap)}</p>
                          )}
                          {together && (
                            <p className="flex items-center gap-2 border-b border-border/70 bg-muted/40 py-1.5 pl-24 h12:pl-30 pr-3 text-sm text-muted-foreground">
                              <span aria-hidden className="-ml-4 size-2 shrink-0 rounded-full bg-warning" />
                              {g.list.length === 2 ? `Se cruzan durante ${durText(Math.min(g.list[0].endTime, g.list[1].endTime) - g.list[1].startTime)}` : `${g.list.length} clases se cruzan`}
                            </p>
                          )}
                          {p && (
                            <button type="button" onClick={() => onOpenPlan(p.plan)}
                              className={cn("lift relative flex w-full items-stretch gap-3 p-3 text-left tight:flex-wrap tight:gap-y-1", day === todayIdx && nowMin !== null && p.endTime <= nowMin && "opacity-70")}>
                              <span className="num flex w-14 shrink-0 flex-col whitespace-nowrap text-sm h12:w-20 tight:w-full tight:flex-row tight:gap-1.5">
                                <b className="font-semibold">{timeLabel(p.startTime)}</b>
                                <span aria-hidden className="hidden text-muted-foreground tight:inline">–</span>
                                <span className="text-muted-foreground">{timeLabel(p.endTime)}</span>
                              </span>
                              <span aria-hidden className="w-1 shrink-0 rounded-full bg-brand" />
                              <span className="min-w-0 flex-1">
                                <span className="line-clamp-2 font-semibold">{p.title}</span>
                                <span className="mt-0.5 block text-muted-foreground">{[`Con ${p.plan.who}`, p.place].filter(Boolean).join(" · ")}</span>
                                <PlanTag plan={p} className="mt-1 font-medium text-brand" />
                                {over && <span className="mt-1 flex items-center gap-1 font-medium text-warning"><AlertTriangle aria-hidden className="size-3.5 shrink-0" />Se cruza con {getSubject(subjects, over.subjectId)?.name ?? "una clase"}</span>}
                              </span>
                            </button>
                          )}
                          <div className={cn(together && "divide-y divide-border/70")}>
                          {g.list.map((c) => {
                            const subject = getSubject(subjects, c.subjectId)
                            if (!subject) return null
                            const st = stateOf(c)
                            const pct = st === "live" && nowMin !== null ? Math.round(((nowMin - c.startTime) / (c.endTime - c.startTime)) * 100) : 0
                            return (
                              <button
                                key={c.id}
                                type="button"
                                data-ver={c.id}
                                onClick={() => openEdit(c)}
                                className={cn(
                                  "lift relative flex w-full items-stretch gap-3 p-3 text-left tight:flex-wrap tight:gap-y-1",
                                  st === "done" && "opacity-70",
                                )}
                              >
                                {/* con letra muy grande, la hora va en su propia línea («10:00 – 12:00») y el nombre usa todo el ancho */}
                                <span className="num flex w-14 shrink-0 flex-col whitespace-nowrap text-sm h12:w-20 tight:w-full tight:flex-row tight:gap-1.5">
                                  <b className="font-semibold">{timeLabel(c.startTime)}</b>
                                  <span aria-hidden className="hidden text-muted-foreground tight:inline">–</span>
                                  <span className="text-muted-foreground">{timeLabel(c.endTime)}</span>
                                </span>
                                <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ background: subject.border }} />
                                <span className="min-w-0 flex-1">
                                  <span className="line-clamp-2 font-semibold">{subject.name}</span>
                                  <span className="mt-0.5 block text-muted-foreground">
                                    {[c.room, teacherOf(c), durText(c.endTime - c.startTime)].filter(Boolean).join(" · ")}
                                  </span>
                                  {st === "live" && (
                                    <span role="progressbar" aria-label="Avance de la clase" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
                                      <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: subject.border }} />
                                    </span>
                                  )}
                                </span>
                                {st === "live" && (
                                  <span className="flex shrink-0 items-center gap-1.5 self-start text-sm font-medium text-now">
                                    <span aria-hidden className="size-2 animate-glow rounded-full bg-now" />Ahora
                                  </span>
                                )}
                              </button>
                            )
                          })}
                          </div>
                        </li>
                      )
                    })}
                  </ol>
                )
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
                  <div className="flex" style={{ height: gridHeight }}>
                    <div className="relative w-8 shrink-0">
                      {hours.map((h) => (
                        <span key={h} className="num absolute right-1.5 text-xs text-muted-foreground" style={{ top: minutesToPx(h * 60) - 8 }}>
                          {settings.timeFormat === "12h" ? h % 12 || 12 : h}
                        </span>
                      ))}
                    </div>
                    {days.map((d) => {
                      const list = classesForDay(d), withFriends = plansOn(d)
                      const cols = clashColumns([...list, ...withFriends])
                      return (
                        <div key={d} className="relative min-w-0 flex-1 border-l border-border/70">
                          {d === todayIdx && <div aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/[0.04]" />}
                          {hours.map((h) => (
                            <div key={h} className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: minutesToPx(h * 60) }} />
                          ))}
                          {nowLine(d)}
                          {list.map((c, i) => block(c, true, cols.get(c.id), Math.min(d * 40 + i * 30, 320), true))}
                          {withFriends.map((p) => planBlock(p, cols.get(p.id), Math.min(d * 40 + 60, 320), true))}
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
                  const list = classesForDay(d), withFriends = plansOn(d)
                  const cols = clashColumns([...list, ...withFriends])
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
                      {list.map((c, i) => block(c, false, cols.get(c.id), Math.min(d * 45 + i * 30, 360)))}
                      {withFriends.map((p) => planBlock(p, cols.get(p.id), Math.min(d * 45 + 60, 360)))}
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
