"use client"

import { useEffect, useId, useRef, useState } from "react"
import {
  Plus, Trash2, Users, User, FileText, Presentation, Handshake, Puzzle, ListChecks, PackageCheck, Tag, StickyNote, ChevronDown,
  ChevronLeft, ChevronRight, Pencil, Check, CircleAlert,
  ClipboardList, Shapes, SlidersHorizontal, X, CalendarPlus, CalendarDays, Clock, BookOpen, Type, Percent, Repeat,
  GraduationCap, Coffee, CalendarClock, PartyPopper, Plane, Cake, Briefcase, Dumbbell,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, useDirty,
} from "@/components/ui/dialog"
import { SubjectPicker } from "@/components/subject-picker"
import { MateriasVisibles } from "@/components/materias-opciones"
import { FieldGroup, FieldRow, BARE } from "@/components/ui/field-group"
import { ClockField } from "@/components/ui/clock-field"
import { useSheetBack } from "@/lib/use-sheet-back"
import { Fab } from "@/components/fab"
import { autoFocusText, cn, fmtDate, revealFromUrl } from "@/lib/utils"
import { useToast } from "@/components/toast"
import { getSubject, subjectVars, resolveDone, minutesToLabel, minutesToTime, timeToMinutes, allKinds, findKind, KIND_COLORS, type KindColor, PLAN_KIND, type EventKind, type Subject, type Exam as SavedExam } from "@/lib/horario-data"
import { useSettings } from "@/lib/settings"
import { trackDone } from "@/lib/actividad"
import { downloadIcs, googleCalendarUrl, type IcsEvent } from "@/lib/ics"
import { PlanTag } from "@/components/amigos-parts"
import { addDays, occurrences, type Plan } from "@/lib/social"
import type { PlanView } from "@/lib/use-social"

/** Un evento de la agenda. Con `plan`, es un plan con amigos: se ve igual pero no se guarda aquí (se abre su ventana). */
type Exam = SavedExam & { plan?: PlanView }

type Props = {
  subjects: Subject[]
  exams: SavedExam[]
  setExams: React.Dispatch<React.SetStateAction<SavedExam[]>>
  plans: PlanView[]
  onOpenPlan: (p: Plan) => void
  kinds: EventKind[]
  setKinds: (u: EventKind[] | ((prev: EventKind[]) => EventKind[])) => void
  hiddenSubjects: string[]
  onToggleHidden: (subjectId: string) => void
}

const MONTH_NAMES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]
const DAY_NAMES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]

const KIND_ICON: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  examen: FileText, presentacion: Presentation, tarea: ListChecks, entrega: PackageCheck, reunion: Handshake, actividad: Puzzle, [PLAN_KIND.id]: Users,
  personal: Coffee, cita: CalendarClock, salida: PartyPopper, viaje: Plane, cumple: Cake, trabajo: Briefcase, deporte: Dumbbell,
}
const tint = (c: KindColor, pct = 14) => `color-mix(in oklab, ${KIND_COLORS[c]} ${pct}%, transparent)`
const ink = (c: KindColor) => `color-mix(in oklab, ${KIND_COLORS[c]} 75%, var(--foreground))`

const NONE = "__none" // en los filtros: eventos sin materia
/** Ejemplo de título según el tipo elegido */
const TITLE_EXAMPLE: Record<string, string> = {
  examen: "Parcial 1", presentacion: "Exposición del tema 2", tarea: "Taller 3", entrega: "Proyecto final", reunion: "Reunión de grupo", actividad: "Salida de campo",
  personal: "Almuerzo en familia", cita: "Cita médica", salida: "Cine con amigos", viaje: "Viaje a la costa", cumple: "Cumpleaños de mamá", trabajo: "Turno", deporte: "Partido de fútbol",
}

/** Colores de un evento: los de su materia o, si no tiene, los de su categoría. */
/** Color de un evento: el de su materia; sin materia, un pastel del color del tipo (mismo estilo que las materias). */
function eventTone(subject: Subject | undefined, kind: EventKind) {
  return subject ?? { bg: `color-mix(in oklab, ${KIND_COLORS[kind.color]} 38%, white)`, border: KIND_COLORS[kind.color] }
}

type KindsApi = {
  kinds: EventKind[]
  create: (name: string, color: KindColor, personal: boolean) => string
  update: (id: string, name: string, color: KindColor) => void
  remove: (id: string) => void
  /** Cuántos eventos hay de cada tipo */
  uses: Record<string, number>
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const dateOf = (s: string) => new Date(s + "T00:00:00")
const startOfToday = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime() }
const daysUntil = (s: string) => Math.round((dateOf(s).getTime() - startOfToday()) / 86_400_000)
const byDateTime = (a: Exam, b: Exam) => (a.date + (a.time ?? "99:99")).localeCompare(b.date + (b.time ?? "99:99"))

/** Los planes con amigos entre dos fechas, como eventos. Los que ya pasaron cuentan como hechos. */
function planEvents(plans: PlanView[], from: string, to: string): Exam[] {
  const now = new Date(), today = ymd(now), min = now.getHours() * 60 + now.getMinutes()
  return occurrences(plans, from, to).map(({ plan, date }) => ({
    id: `${plan.id}:${date}`, subjectId: "", date, time: minutesToTime(plan.start), title: plan.title, kind: PLAN_KIND.id, group: "grupal", weight: 0,
    done: date < today || (date === today && plan.end <= min), plan: plan as PlanView,
  }))
}

const WD_LONG = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]
const MON_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

/** Encabezado de un día de la lista: «Hoy», «Mañana», «Jueves»… con la fecha como apoyo. */
function dayTitle(date: string) {
  const d = dateOf(date), n = daysUntil(date)
  const short = `${d.getDate()} ${MON_SHORT[d.getMonth()]}`
  if (n === 0) return { title: "Hoy", sub: `${WD_LONG[d.getDay()]} ${short}` }
  if (n === 1) return { title: "Mañana", sub: `${WD_LONG[d.getDay()]} ${short}` }
  return { title: WD_LONG[d.getDay()], sub: n < 7 ? short : `${short} · en ${n} días` }
}

function dueLabel(n: number) {
  if (n === 0) return "Hoy"
  if (n === 1) return "Mañana"
  if (n === -1) return "Ayer"
  return n > 0 ? `En ${n} días` : `Hace ${-n} días`
}

/* ───────────── Formulario (crear / editar) ───────────── */

function Seg<T extends string>({ value, onChange, options, label }: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; icon: React.ComponentType<{ className?: string }> }[]
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors pointer-coarse:h-10",
            value === o.value ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
          )}
        >
          <o.icon className="size-4" />{o.label}
        </button>
      ))}
    </div>
  )
}

const COLOR_NAMES: Record<KindColor, string> = {
  rose: "Rojo", orange: "Naranja", amber: "Ámbar", emerald: "Verde", sky: "Azul", indigo: "Índigo", violet: "Violeta", slate: "Gris",
}

/**
 * Tipo: una fila más del formulario. Al crear, los tipos salen abiertos en dos columnas, primero los que más usas; al elegir, se
 * recogen en la fila. Los propios se pueden renombrar, recolorear o borrar desde aquí mismo.
 */
function KindPicker({ value, onChange, api, startOpen, personal }: { value: string; onChange: (id: string) => void; api: KindsApi; startOpen: boolean; personal: boolean }) {
  // solo los tipos de lo que se está anotando: lo de la U o lo personal
  const list = allKinds(api.kinds).filter((k) => !!k.personal === personal).sort((a, b) => (api.uses[b.id] ?? 0) - (api.uses[a.id] ?? 0))
  const [unfolded, setUnfolded] = useState(startOpen)
  const head = useRef<HTMLButtonElement>(null)
  const uid = useId()
  const current = list.find((k) => k.id === value)
  const CurrentIcon = KIND_ICON[value] ?? Tag
  const [panel, setPanel] = useState<null | "new" | "edit">(null)
  const [name, setName] = useState("")
  const [color, setColor] = useState<KindColor>("indigo")
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState("")

  // al recoger, el foco pasa a la fila: el botón que se tocó ya no está
  const fold = () => { setPanel(null); setUnfolded(false); head.current?.focus({ preventScroll: true }) }
  const open = (mode: "new" | "edit") => {
    setPanel(mode); setConfirming(false); setError("")
    setName(mode === "edit" ? current?.name ?? "" : "")
    setColor(mode === "edit" ? current?.color ?? "indigo" : "indigo")
  }
  function apply() {
    const n = name.trim()
    if (!n) return setError("Ponle un nombre.")
    if (list.some((k) => k.id !== (panel === "edit" ? value : "") && k.name.toLowerCase() === n.toLowerCase())) return setError("Ya existe una con ese nombre.")
    if (panel === "edit") api.update(value, n, color)
    else onChange(api.create(n, color, personal))
    fold()
  }

  return (
    <div>
      <button ref={head} type="button" onClick={() => (unfolded ? fold() : setUnfolded(true))} aria-expanded={unfolded} aria-controls={`${uid}-kinds`}
        className="flex min-h-12 w-full items-center gap-3 px-3 text-left transition-colors hover:bg-muted/50 pointer-coarse:min-h-13">
        <span aria-hidden className="grid w-5 shrink-0 place-items-center text-muted-foreground"><Shapes className="size-4" /></span>
        <span className="w-16 shrink-0 text-muted-foreground">Tipo</span>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2 font-medium" style={{ color: ink(current?.color ?? "slate") }}>
          <CurrentIcon aria-hidden className="size-4 shrink-0" /><span className="truncate">{current?.name ?? "Evento"}</span>
        </span>
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", unfolded && "rotate-180")} />
      </button>

      {unfolded && !panel && (
        <div id={`${uid}-kinds`} className="animate-fade-in border-t p-2">
          <div role="radiogroup" aria-label="Tipo de evento" className="grid max-h-[16.5rem] grid-cols-2 gap-1 overflow-y-auto">
            {list.map((k) => {
              const on = value === k.id
              const Icon = KIND_ICON[k.id] ?? Tag
              return (
                <button key={k.id} type="button" role="radio" aria-checked={on} onClick={() => { onChange(k.id); fold() }}
                  className={cn("flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm leading-tight max-[22rem]:gap-1.5 max-[22rem]:px-1.5 max-[22rem]:text-[13px] transition-colors", on ? "font-semibold" : "hover:bg-muted")}
                  style={on ? { background: tint(k.color, 16), color: ink(k.color) } : undefined}>
                  <Icon aria-hidden className="size-4 shrink-0" style={on ? undefined : { color: KIND_COLORS[k.color] }} />
                  <span className="min-w-0 flex-1 hyphens-auto break-words">{k.name}</span>
                </button>
              )
            })}
          </div>
          <div className="mt-1 flex gap-1 border-t pt-1">
            <button type="button" onClick={() => open("new")} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium text-brand transition-colors hover:bg-muted">
              <Plus aria-hidden className="size-4 shrink-0" />Nuevo tipo
            </button>
            {current && !current.builtin && (
              <button type="button" onClick={() => open("edit")} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                <Pencil aria-hidden className="size-4 shrink-0" /><span className="truncate">Editar «{current.name}»</span>
              </button>
            )}
          </div>
        </div>
      )}

      {panel && (
        <div className="space-y-3 border-t bg-muted/40 p-3">
          <p className="text-sm font-medium">{panel === "new" ? "Nuevo tipo de evento" : "Editar tipo"}</p>
          <Input value={name} onChange={(e) => { setName(e.target.value); setError("") }} maxLength={20} autoFocus={autoFocusText()} placeholder={personal ? "Familia, Médico, Concierto…" : "Laboratorio, Asesoría, Quiz…"} aria-label="Nombre del tipo" aria-invalid={Boolean(error)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); apply() } }} />
          {error && <p className="-mt-1.5 text-sm text-destructive">{error}</p>}
          <div role="radiogroup" aria-label="Color" className="flex flex-wrap gap-2">
            {(Object.keys(KIND_COLORS) as KindColor[]).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]} onClick={() => setColor(c)}
                className={cn("grid size-9 place-items-center rounded-full pointer-coarse:size-11", color === c && "ring-2 ring-foreground ring-offset-2 ring-offset-background")}
                style={{ background: KIND_COLORS[c] }}>
                {color === c && <Check className="size-4 text-background" strokeWidth={3} />}
              </button>
            ))}
          </div>
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm text-muted-foreground">Sus eventos pasan a «{personal ? "Personal" : "Actividad"}».</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancelar</Button>
              <Button type="button" size="sm" variant="destructive" onClick={() => { api.remove(value); onChange(personal ? "personal" : "actividad"); fold() }}>Eliminar tipo</Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {panel === "edit" && (
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => setConfirming(true)} aria-label="Eliminar tipo" className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                  <Trash2 className="size-4" />
                </Button>
              )}
              <div className="ml-auto flex gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setPanel(null)}>Cancelar</Button>
                <Button type="button" size="sm" onClick={apply}>{panel === "new" ? "Crear" : "Guardar"}</Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function ExamForm({ subjects, kindsApi, initial, defaultDate, defaultKind,  onSave, onCancel, onDelete, calendarUrl }: {
  subjects: Subject[]
  kindsApi: KindsApi
  initial?: Exam
  defaultDate?: string; defaultKind?: string
  onSave: (e: Omit<Exam, "id" | "done"> & { id?: string }) => void
  onCancel: () => void
  onDelete?: () => void
  /** Enlace para añadir el evento (ya guardado) a Google Calendar; solo al editar */
  calendarUrl?: string
}) {
  // sin materia elegida de entrada: así no queda en la materia equivocada por descuido
  const [subjectId, setSubjectId] = useState(initial?.subjectId ?? "")
  const [title, setTitle] = useState(initial?.title ?? "")
  const [date, setDate] = useState(initial?.date ?? defaultDate ?? ymd(new Date()))
  const [time, setTime] = useState(initial?.time ?? "")
  const [end, setEnd] = useState(initial?.end ?? "")
  const [endOpen, setEndOpen] = useState(!!initial?.end) // la hora de fin es opcional: se despliega si la quieres
  const [kind, setKind] = useState<string>(initial?.kind ?? defaultKind ?? "examen")
  // De la U o personal: lo personal no lleva materia, ni nota, ni «solo / en grupo»
  const [personal, setPersonal] = useState(!!findKind(kindsApi.kinds, initial?.kind ?? defaultKind ?? "examen").personal)
  const changeArea = (p: boolean) => { if (p === personal) return; setPersonal(p); setKind(p ? "personal" : "examen") }
  const [group, setGroup] = useState<Exam["group"]>(initial?.group ?? "individual")
  const [weight, setWeight] = useState(initial?.weight ? String(initial.weight) : "")
  const [notes, setNotes] = useState(initial?.notes ?? "")
  const [tried, setTried] = useState(false)
  const { settings } = useSettings()

  const snap = JSON.stringify([subjectId, title.trim(), date, time, end, kind, group, weight.trim(), notes.trim()])
  const [initialSnap] = useState(snap)
  useDirty(snap !== initialSnap)

  const w = weight.trim() === "" ? 0 : Number(weight.replace(",", "."))
  const weightBad = Number.isNaN(w) || w < 0 || w > 100
  const dateBad = !date
  const subjectBad = !personal && subjectId !== "" && !getSubject(subjects, subjectId)
  const endBad = !!time && !!end && end <= time
  const noGrade = personal || kind === "reunion" // ni lo personal ni una reunión valen nota

  function submit(ev: React.FormEvent) {
    ev.preventDefault()
    setTried(true)
    if (weightBad && !noGrade) return
    if (dateBad || subjectBad || endBad) return
    onSave({
      id: initial?.id,
      subjectId: personal ? "" : subjectId, date, kind,
      group: personal ? "individual" : group,
      weight: noGrade ? 0 : w,
      title: title.trim() || undefined,
      time: time || undefined,
      end: time && end ? end : undefined,
      notes: notes.trim() || undefined,
    })
  }

  const when = date ? dayTitle(date) : null
  const sub = getSubject(subjects, subjectId)
  return (
    <form onSubmit={submit} className="space-y-4">
      {/* Primero, de qué es: cambia lo que se pregunta abajo */}
      <Seg label="Es algo" value={personal ? "personal" : "u"} onChange={(v) => changeArea(v === "personal")} options={[
        { value: "u", label: "De la U", icon: GraduationCap },
        { value: "personal", label: "Personal", icon: Coffee },
      ]} />
      {/* Lo esencial, en una sola tarjeta: qué es, de qué materia y cuándo */}
      <FieldGroup>
        <KindPicker key={personal ? "p" : "u"} value={kind} onChange={setKind} api={kindsApi} personal={personal} startOpen={!initial && !defaultKind} />
        <FieldRow icon={<Type />}>
          <Input id="exam-title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Título" placeholder={`Título, p. ej. «${TITLE_EXAMPLE[kind] ?? findKind(kindsApi.kinds, kind).name}»`} maxLength={60} className={BARE} />
        </FieldRow>
        {!personal && (
          <FieldRow icon={sub ? <span className="size-3.5 rounded-full" style={{ backgroundColor: sub.bg, boxShadow: `0 0 0 1.5px ${sub.border}` }} /> : <BookOpen />}>
            <SubjectPicker bare id="exam-subject" subjects={subjects} value={subjectId} onChange={setSubjectId} invalid={tried && subjectBad} noneLabel="Sin materia" />
          </FieldRow>
        )}
        {/* La fecha se ve en palabras («Viernes · 11 dic»); tocar la fila abre el calendario del sistema */}
        <FieldRow icon={<CalendarDays />} label="Fecha" htmlFor="exam-date" className="cursor-pointer">
          <span className={cn("block truncate text-right font-medium", tried && dateBad && "text-destructive")}>{when ? `${when.title} · ${when.sub}` : "Elige una fecha"}</span>
          <input id="exam-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={tried && dateBad}
            onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* navegador sin showPicker: abre con el teclado */ } }}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
        </FieldRow>
        <FieldRow icon={<Clock />} label="Hora" htmlFor="exam-time">
          <ClockField id="exam-time" value={time ? timeToMinutes(time) : null} onChange={(m) => setTime(minutesToTime(m))}
            label={(m) => minutesToLabel(m, settings.timeFormat)} empty={{ text: "Sin hora", onClear: () => { setTime(""); setEnd(""); setEndOpen(false) } }} />
        </FieldRow>
        {time && (endOpen ? (
          <FieldRow icon={<span aria-hidden />} label="Termina" htmlFor="exam-end">
            <ClockField id="exam-end" value={end ? timeToMinutes(end) : null} onChange={(m) => setEnd(minutesToTime(m))}
              label={(m) => minutesToLabel(m, settings.timeFormat)} empty={{ text: "Sin hora de fin", onClear: () => { setEnd(""); setEndOpen(false) } }} />
          </FieldRow>
        ) : (
          <button type="button" onClick={() => { setEndOpen(true); setEnd(minutesToTime(Math.min(timeToMinutes(time) + 60, 23 * 60 + 59))) }}
            className="flex min-h-11 w-full items-center gap-3 px-3 text-left text-sm font-medium text-brand transition-colors hover:bg-muted/50">
            <span aria-hidden className="grid w-5 shrink-0 place-items-center"><Plus className="size-4" /></span>Hora de fin
          </button>
        ))}
      </FieldGroup>
      {tried && endBad && <p role="alert" className="-mt-2 px-1 text-sm text-destructive">La hora de fin va después de la de inicio.</p>}

      {/* Cómo se hace, cuánto vale y notas: a la vista, sin pasos extra */}
      <FieldGroup>
          {!personal && (
          <FieldRow icon={group === "grupal" ? <Users /> : <User />} label="Se hace">
            <Seg label="Se hace" value={group} onChange={setGroup} options={[
              { value: "individual", label: "Solo", icon: User },
              { value: "grupal", label: "En grupo", icon: Users },
            ]} />
          </FieldRow>
          )}
          {!noGrade && (
            <FieldRow icon={<Percent />} label="Vale" htmlFor="exam-weight">
              <span className="flex items-center gap-1.5">
                <Input id="exam-weight" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="0" inputMode="decimal" aria-invalid={tried && weightBad} aria-describedby="exam-weight-hint"
                  className={cn(BARE, "w-12 text-right font-medium tabular-nums")} />
                <span className="font-medium">%</span>
                <span id="exam-weight-hint" className={cn("ml-auto truncate text-sm", tried && weightBad ? "text-destructive" : "text-muted-foreground")}>
                  {tried && weightBad ? "De 0 a 100" : "de la nota final"}
                </span>
              </span>
            </FieldRow>
          )}
          <FieldRow icon={<StickyNote />} className="items-start [&>span:first-child]:mt-4">
            <textarea id="exam-note" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} aria-label="Notas o temas"
              placeholder={personal ? "Notas: lugar, con quién, qué llevar…" : "Notas: temas, materiales, salón, enlace…"} className="w-full resize-none bg-transparent py-3 text-base outline-none placeholder:text-muted-foreground focus-visible:shadow-none" />
          </FieldRow>
        </FieldGroup>

      {calendarUrl && (
        <a href={calendarUrl} target="_blank" rel="noopener noreferrer"
          className="flex min-h-11 items-center justify-center gap-2 rounded-lg border border-input bg-card font-medium transition-colors hover:bg-muted">
          <CalendarPlus className="size-4" />Añadir a Google Calendar
        </a>
      )}

      <div className="sheet-actions flex items-center gap-2 pt-1">
        {onDelete && (
          <Button type="button" variant="ghost" onClick={onDelete} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
            <Trash2 className="size-4" />Eliminar
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
          <Button type="submit">{initial ? "Guardar" : "Agregar evento"}</Button>
        </div>
      </div>
    </form>
  )
}

/* ───────────── Tarjeta de evento ───────────── */

function ExamCard({ exam, subject, kind, showDate, overdue, onToggleDone, onEdit }: {
  exam: Exam
  subject?: Subject
  kind: EventKind
  /** Muestra la fecha en la fila (atrasados y pasados; en la lista por días no hace falta) */
  showDate?: boolean
  overdue?: boolean
  onToggleDone: () => void
  onEdit: () => void
}) {
  const { settings } = useSettings()
  const Icon = KIND_ICON[kind.id] ?? Tag
  const title = exam.title || subject?.name || kind.name
  const time = exam.time ? minutesToLabel(timeToMinutes(exam.time), settings.timeFormat) : ""
  const end = exam.time && exam.end ? minutesToLabel(timeToMinutes(exam.end), settings.timeFormat) : ""
  const what = exam.plan ? exam.plan.who : [kind.name, exam.title && subject ? subject.name : ""].filter(Boolean).join(" · ")
  // en el celular la tarjeta es corta: el grupo y el valor se ven al abrir el evento
  const extras = exam.plan ? [] : [exam.group === "grupal" ? "En grupo" : "", exam.weight > 0 ? `vale ${exam.weight} %` : ""].filter(Boolean)

  return (
    // content-visibility: las que están fuera de la pantalla no se calculan ni se pintan hasta acercarse (abrir la agenda con
    // muchos eventos cuesta menos de la mitad en un celular sencillo). El alto estimado evita saltos al desplazar.
    <div className={cn("flex [contain-intrinsic-block-size:auto_4.65rem] [content-visibility:auto] bg-card transition-opacity sm:overflow-hidden sm:rounded-xl sm:border sm:shadow-[var(--card-shadow)]", exam.done && "opacity-75")}>
      <button type="button" onClick={onEdit} data-ver={exam.id} aria-label={`${exam.plan ? "Ver plan" : "Editar"}: ${title}${overdue ? " (atrasado)" : ""}`}
        className="lift relative flex min-w-0 flex-1 items-stretch gap-3 py-3 pl-3 pr-1 text-left lg:gap-4 lg:pl-4">
        <span className="flex w-12 shrink-0 flex-col items-center pt-0.5 whitespace-nowrap max-sm:hidden lg:w-14 h12:w-20">
          {time
            ? <><span className="num text-sm font-semibold">{time}</span>{end && <span className="num text-xs text-muted-foreground">{end}</span>}</>
            : <span aria-hidden className="grid size-8 place-items-center rounded-md" style={{ background: tint(kind.color, 18), color: KIND_COLORS[kind.color] }}><Icon className="size-4" /></span>}
        </span>
        <span aria-hidden className="w-1 shrink-0 rounded-full" style={{ background: subject?.border ?? KIND_COLORS[kind.color] }} />
        <span className="min-w-0 flex-1">
          <span className={cn("line-clamp-2 font-medium", exam.done && "text-muted-foreground line-through")}>{title}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {overdue && <span className="text-destructive">venció el {fmtDate(dateOf(exam.date))} · </span>}
            {showDate && !overdue && <span className="text-foreground/80">{fmtDate(dateOf(exam.date))} · </span>}
            {time && !overdue && <span className="num text-foreground/80 sm:hidden">{end ? `${time}–${end}` : time} · </span>}
            {what}
            {extras.length > 0 && <span className="max-sm:hidden"> · {extras.join(" · ")}</span>}
            {exam.notes?.trim() && <StickyNote className="ml-1.5 inline size-3.5 -translate-y-px" aria-label="Tiene notas" />}
          </span>
          {exam.plan && <PlanTag plan={exam.plan} className="mt-0.5 text-sm font-medium text-brand" />}
        </span>
      </button>
      {exam.plan ? <span aria-hidden className="grid w-14 shrink-0 place-items-center text-muted-foreground lg:w-16"><ChevronRight className="size-4" /></span> : (
      <button type="button" onClick={onToggleDone} aria-pressed={Boolean(exam.done)} aria-label={exam.done ? `Marcar «${title}» como pendiente` : `Marcar «${title}» como hecho`}
        className="grid w-14 shrink-0 place-items-center transition-colors hover:bg-muted/60 lg:w-16">
        <span className={cn("grid size-7 place-items-center rounded-full border-2 transition-colors", exam.done ? "border-success bg-success text-background" : "border-input")}>
          {exam.done && <Check className="size-4 animate-pop" strokeWidth={3} />}
        </span>
      </button>
      )}
    </div>
  )
}

/** Los próximos 7 días de un vistazo: cuántos eventos hay cada día. Tocar un día salta a él en la lista. */
type StripDay = { date: string; label: string; num: number; today: boolean; count: number; /** un punto por evento, del color de su materia (o de su tipo) */ dots: string[] }
function WeekStrip({ days, active, onPick }: { days: StripDay[]; active: string | null; onPick: (date: string) => void }) {
  return (
    <nav aria-label="Próximos 7 días"
      className="tight:hidden sticky top-[var(--appbar-h)] z-20 -mx-4 border-b bg-background px-3 py-2 sm:-mx-6 sm:px-5 lg:static lg:mx-0 lg:flex-1 lg:rounded-xl lg:border lg:bg-card lg:p-3">
      <p className="mb-2 hidden font-semibold lg:block">Próximos 7 días</p>
      <div className="grid grid-cols-7 gap-1 lg:gap-0 lg:divide-x">
        {days.map((d) => (
          <button key={d.date} type="button" disabled={d.count === 0} onClick={() => onPick(d.date)} aria-current={d.today ? "date" : undefined}
            aria-label={`${d.today ? "Hoy, " : ""}${d.label} ${d.num}: ${d.count === 0 ? "sin eventos" : d.count === 1 ? "1 evento" : `${d.count} eventos`}`}
            className={cn("flex flex-col items-center gap-1 rounded-lg py-1 transition-colors enabled:hover:bg-muted disabled:cursor-default lg:rounded-none", d.count === 0 && "text-muted-foreground")}>
            <span className="text-xs font-medium">{d.label}</span>
            <span className={cn("num grid size-9 place-items-center rounded-full font-semibold transition-colors duration-200", d.date === active || (d.today && !active) ? "bg-brand text-brand-foreground" : d.today && "bg-brand/12 text-brand")}>{d.num}</span>
            <span aria-hidden className="flex h-2 items-center gap-0.5">{d.dots.slice(0, 4).map((c, i) => <span key={i} className="size-1.5 rounded-full" style={{ background: c }} />)}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

/* ───────────── Calendario ───────────── */

function CalendarView({ exams: listed, plans, subjects, kinds, renderExam, onAdd }: {
  exams: Exam[]
  /** Aparte, porque un plan semanal se repite en el mes que se esté mirando */
  plans: PlanView[]
  subjects: Subject[]
  kinds: EventKind[]
  renderExam: (e: Exam) => React.ReactNode
  onAdd: (date: string) => void
}) {
  const today = new Date()
  const todayStr = ymd(today)
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [selected, setSelected] = useState<string>(todayStr)
  const { settings } = useSettings()

  function prev() {
    if (month === 0) { setMonth(11); setYear((y) => y - 1) } else setMonth((m) => m - 1)
  }
  function next() {
    if (month === 11) { setMonth(0); setYear((y) => y + 1) } else setMonth((m) => m + 1)
  }
  const goToday = () => { setYear(today.getFullYear()); setMonth(today.getMonth()); setSelected(todayStr) }

  const mondayFirst = settings.weekStart === "mon"
  const dayNames = mondayFirst ? [...DAY_NAMES.slice(1), DAY_NAMES[0]] : DAY_NAMES
  const firstDay = (new Date(year, month, 1).getDay() + (mondayFirst ? 6 : 0)) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)

  const monthStart = ymd(new Date(year, month, 1)), monthEnd = ymd(new Date(year, month, daysInMonth))
  const exams = [...listed, ...planEvents(plans, selected < monthStart ? selected : monthStart, selected > monthEnd ? selected : monthEnd)]
  const byDate: Record<string, Exam[]> = {}
  for (const e of exams) (byDate[e.date] ??= []).push(e)
  const dayList = (byDate[selected] ?? []).slice().sort(byDateTime)
  const selRaw = dateOf(selected).toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" })
  const selLabel = selRaw.charAt(0).toUpperCase() + selRaw.slice(1)
  const monthCount = exams.filter((e) => e.date.startsWith(`${year}-${String(month + 1).padStart(2, "0")}`)).length

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-2 border-b px-2 py-2">
          <Button variant="ghost" size="icon" onClick={prev} aria-label="Mes anterior"><ChevronLeft className="size-5" /></Button>
          <div className="text-center" aria-live="polite">
            <p className="font-semibold">{MONTH_NAMES[month]} {year}</p>
            <p className="text-xs text-muted-foreground">{monthCount === 0 ? "Sin eventos" : `${monthCount} ${monthCount === 1 ? "evento" : "eventos"}`}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={goToday}>Hoy</Button>
            <Button variant="ghost" size="icon" onClick={next} aria-label="Mes siguiente"><ChevronRight className="size-5" /></Button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b text-center">
          {dayNames.map((d) => <div key={d} className="py-2 text-xs font-semibold text-muted-foreground">{d}</div>)}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y">
          {cells.map((day, idx) => {
            if (day === null) return <div key={`e-${idx}`} className="h-14 bg-muted/10 sm:h-20 lg:h-28" />
            const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
            const list = byDate[dateStr] ?? []
            const isToday = dateStr === todayStr
            const isPast = dateStr < todayStr
            const isSel = dateStr === selected
            const late = list.filter((e) => isPast && !e.done).length
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelected(dateStr)}
                aria-pressed={isSel}
                aria-label={`${day} de ${MONTH_NAMES[month]}${isToday ? " (hoy)" : ""}${list.length ? `, ${list.length} ${list.length === 1 ? "evento" : "eventos"}` : ""}${late ? `, ${late} ${late === 1 ? "atrasado" : "atrasados"}` : ""}`}
                className={cn(
                  "flex h-14 flex-col gap-0.5 overflow-hidden p-1 text-left transition-colors sm:h-20 lg:h-28 lg:p-1.5 hover:bg-muted/60",
                  isSel && "bg-brand/10 ring-2 ring-inset ring-brand"
                )}
              >
                <span className="flex items-center justify-between gap-0.5">
                  {late > 0 ? <CircleAlert aria-hidden className="size-3.5 shrink-0 text-destructive" /> : <span />}
                  <span className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                    isToday ? "bg-brand text-brand-foreground" : isPast ? "text-muted-foreground" : "text-foreground"
                  )}>{day}</span>
                </span>

                {/* móvil: puntos · escritorio: etiquetas */}
                <span aria-hidden className="flex flex-wrap gap-0.5 sm:hidden">
                  {list.slice(0, 4).map((e) => (
                    <span key={e.id} className={cn("size-2 rounded-full", e.done && "opacity-40")} style={{ background: eventTone(getSubject(subjects, e.subjectId), findKind(kinds, e.kind)).border }} />
                  ))}
                </span>
                <span className="hidden min-h-0 flex-1 flex-col gap-0.5 overflow-hidden sm:flex">
                  {list.slice(0, 3).map((e, i) => {
                    const s = getSubject(subjects, e.subjectId)
                    const k = findKind(kinds, e.kind)
                    const label = e.title && s ? `${s.name}: ${e.title}` : e.title || s?.name || k.name
                    return (
                      <span key={e.id} title={label} className={cn("subject-fill truncate rounded-sm border px-1 py-px text-xs font-semibold leading-tight lg:line-clamp-2 lg:whitespace-normal", i === 2 && "hidden lg:block", e.done && "line-through opacity-60")}
                        style={subjectVars(eventTone(s, k))}>
                        {e.plan?.weekly && <Repeat aria-hidden className="mr-0.5 inline size-3 -translate-y-px" />}{label}
                      </span>
                    )
                  })}
                  {list.length > 2 && <span className="pl-1 text-xs text-muted-foreground lg:hidden">+{list.length - 2} más</span>}
                  {list.length > 3 && <span className="hidden pl-1 text-xs text-muted-foreground lg:block">+{list.length - 3} más</span>}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Panel del día elegido */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-semibold">{selLabel}</h3>
          <Button size="sm" variant="outline" onClick={() => onAdd(selected)}><Plus className="size-4" />Agregar este día</Button>
        </div>
        {dayList.length ? (
          <div className="max-sm:rows sm:space-y-2">{dayList.map(renderExam)}</div>
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">Nada programado este día.</p>
        )}
      </div>
    </div>
  )
}

/* ───────────── Filtros ───────────── */

const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

function FilterSheet({ open, onClose, subjects, kinds, hasNone, subjectCount, kindCount, selSubjects, selKinds, setSelSubjects, setSelKinds, resultCount }: {
  open: boolean
  onClose: () => void
  subjects: Subject[]
  kinds: EventKind[]
  hasNone: boolean
  subjectCount: Record<string, number>
  kindCount: Record<string, number>
  selSubjects: string[]
  selKinds: string[]
  setSelSubjects: (v: string[]) => void
  setSelKinds: (v: string[]) => void
  resultCount: number
}) {
  const none = selSubjects.length + selKinds.length === 0
  const chip = "inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors pointer-coarse:h-11"
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Filtrar agenda</DialogTitle>
          <DialogDescription>Elige uno o varios. Si no eliges nada, se ve todo.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {kinds.length > 1 && (
            <section className="space-y-2">
              <h3 className="font-semibold">Tipo</h3>
              <div className="flex flex-wrap gap-1.5">
                {kinds.map((k) => {
                  const on = selKinds.includes(k.id)
                  const Icon = KIND_ICON[k.id] ?? Tag
                  return (
                    <button key={k.id} type="button" aria-pressed={on} onClick={() => setSelKinds(toggleIn(selKinds, k.id))}
                      className={cn(chip, on ? "font-semibold" : "border-input bg-card text-muted-foreground hover:text-foreground")}
                      style={on ? { background: tint(k.color, 14), color: ink(k.color), borderColor: tint(k.color, 70) } : undefined}>
                      {on ? <Check className="size-4" /> : <Icon className="size-4" style={{ color: KIND_COLORS[k.color] }} />}{k.name}
                      <span className="tabular-nums opacity-75">{kindCount[k.id]}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {subjects.length + (hasNone ? 1 : 0) > 1 && (
            <section className="space-y-2">
              <h3 className="font-semibold">Materia</h3>
              <div className="flex flex-wrap gap-1.5">
                {subjects.map((sub) => {
                  const on = selSubjects.includes(sub.id)
                  return (
                    <button key={sub.id} type="button" aria-pressed={on} onClick={() => setSelSubjects(toggleIn(selSubjects, sub.id))}
                      className={cn(chip, "max-w-full", on ? "subject-fill font-semibold" : "border-input bg-card text-muted-foreground hover:text-foreground")}
                      style={on ? subjectVars(sub) : undefined}>
                      {on ? <Check className="size-4 shrink-0" /> : <span className="size-2.5 shrink-0 rounded-full" style={{ background: sub.border }} />}
                      <span className="truncate">{sub.name}</span>
                      <span className="shrink-0 tabular-nums opacity-75">{subjectCount[sub.id]}</span>
                    </button>
                  )
                })}
                {hasNone && (
                  <button type="button" aria-pressed={selSubjects.includes(NONE)} onClick={() => setSelSubjects(toggleIn(selSubjects, NONE))}
                    className={cn(chip, selSubjects.includes(NONE) ? "border-foreground bg-foreground/10 font-semibold text-foreground" : "border-dashed border-input text-muted-foreground hover:text-foreground")}>
                    {selSubjects.includes(NONE) && <Check className="size-4" />}Sin materia<span className="tabular-nums opacity-75">{subjectCount[NONE]}</span>
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        <div className="sheet-actions flex items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={() => { setSelSubjects([]); setSelKinds([]) }} disabled={none}>Limpiar</Button>
          <Button type="button" onClick={onClose}>{resultCount === 0 ? "Sin resultados" : `Ver ${resultCount} ${resultCount === 1 ? "evento" : "eventos"}`}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ───────────── Pestaña ───────────── */

export function ExamenesTab({ subjects, exams: savedExams, setExams, plans, onOpenPlan, kinds, setKinds, hiddenSubjects, onToggleHidden }: Props) {
  // con el modo automático, lo que ya pasó cuenta como hecho (sin cambiar lo guardado)
  const { settings } = useSettings()
  const toast = useToast()
  const exams: Exam[] = resolveDone(savedExams, settings.eventDone, new Date())
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list")
  const [selSubjects, setSelSubjects] = useState<string[]>([])
  const [selKinds, setSelKinds] = useState<string[]>([])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [showPast, setShowPast] = useState(false)
  const [showLater, setShowLater] = useState(false)
  const [allOverdue, setAllOverdue] = useState(false)
  // «Atrasados» se puede plegar; se recuerda en este dispositivo
  const [overdueFolded, setOverdueFolded] = useState(false)
  useEffect(() => { try { setOverdueFolded(localStorage.getItem("planner.agenda.atrasados") === "plegado") } catch {} }, [])
  const toggleOverdue = () => { const next = !overdueFolded; setOverdueFolded(next); try { localStorage.setItem("planner.agenda.atrasados", next ? "plegado" : "") } catch {} }
  const [activeDay, setActiveDay] = useState<string | null>(null)
  const [dialog, setDialog] = useState<{ open: boolean; editing?: Exam; date?: string; kind?: string }>({ open: false })

  const closeDialog = () => setDialog((d) => ({ ...d, open: false }))
  useSheetBack(dialog.open, closeDialog)
  useSheetBack(filtersOpen, () => setFiltersOpen(false))

  function save(data: Omit<Exam, "id" | "done"> & { id?: string }) {
    if (data.id) {
      setExams((prev) => prev.map((e) => (e.id === data.id ? { ...e, ...data, id: e.id } : e)))
    } else {
      setExams((prev) => [...prev, { ...data, id: crypto.randomUUID() }])
    }
    closeDialog()
  }
  const kindsApi: KindsApi = {
    kinds,
    uses: savedExams.reduce<Record<string, number>>((n, e) => ({ ...n, [e.kind]: (n[e.kind] ?? 0) + 1 }), {}),
    create: (name, color, personal) => { const id = `k_${crypto.randomUUID().slice(0, 8)}`; setKinds((p) => [...p, { id, name, color, ...(personal && { personal }) }]); return id },
    update: (id, name, color) => setKinds((p) => p.map((k) => (k.id === id ? { ...k, name, color } : k))),
    remove: (id) => {
      const to = findKind(kinds, id).personal ? "personal" : "actividad"
      setKinds((p) => p.filter((k) => k.id !== id)); setExams((p) => p.map((e) => (e.kind === id ? { ...e, kind: to } : e)))
    },
  }
  /** Borra un evento y deja deshacerlo unos segundos. */
  function remove(exam: Exam) {
    const saved = savedExams.find((e) => e.id === exam.id) ?? exam
    setExams((prev) => prev.filter((e) => e.id !== exam.id))
    closeDialog()
    toast(`Evento «${exam.title || getSubject(subjects, exam.subjectId)?.name || findKind(kinds, exam.kind).name}» eliminado.`, () => setExams((prev) => [...prev, saved]))
  }
  const toggleDone = (id: string) => {
    const ev = exams.find((e) => e.id === id), done = !ev?.done
    if (ev && done) trackDone(id, ev.kind)
    setExams((prev) => prev.map((e) => (e.id === id ? { ...e, done } : e)))
  }

  // Solo eventos de materias existentes y no ocultas en esta vista (los sin materia siempre se ven)
  // y los planes con amigos: los de un día, todos; los que se repiten, solo las próximas dos semanas (el calendario los muestra siempre)
  const now0 = ymd(new Date())
  const planList = [...planEvents(plans.filter((p) => !p.weekly), now0, "9999"), ...planEvents(plans.filter((p) => p.weekly), now0, addDays(now0, 13))]
  const visible = [...exams, ...planList].filter((e) => (e.subjectId === "" || getSubject(subjects, e.subjectId)) && !hiddenSubjects.includes(e.subjectId)).sort(byDateTime)
  // filtros: opciones con eventos y su cantidad; lo seleccionado que ya no existe (materia oculta, tipo borrado) se ignora
  const subjectCount: Record<string, number> = {}
  const kindCount: Record<string, number> = {}
  for (const e of visible) { const sk = e.subjectId || NONE; subjectCount[sk] = (subjectCount[sk] ?? 0) + 1; kindCount[e.kind] = (kindCount[e.kind] ?? 0) + 1 }
  const filterSubjects = subjects.filter((x) => subjectCount[x.id])
  const filterKinds = [...allKinds(kinds), PLAN_KIND].filter((k) => kindCount[k.id])
  const activeSubjects = selSubjects.filter((id) => subjectCount[id])
  const activeKinds = selKinds.filter((id) => kindCount[id])
  const filterCount = activeSubjects.length + activeKinds.length
  const shown = visible.filter((e) => (!activeSubjects.length || activeSubjects.includes(e.subjectId || NONE)) && (!activeKinds.length || activeKinds.includes(e.kind)))

  const todayStr = ymd(new Date())
  const overdue = shown.filter((e) => e.date < todayStr && !e.done)
  const past = shown.filter((e) => e.date < todayStr && e.done).reverse()
  const upcoming = shown.filter((e) => e.date >= todayStr)
  // próximos, agrupados por día (ya vienen ordenados por fecha y hora)
  const dayGroups: { date: string; list: Exam[] }[] = []
  for (const e of upcoming) {
    const last = dayGroups[dayGroups.length - 1]
    if (last && last.date === e.date) last.list.push(e)
    else dayGroups.push({ date: e.date, list: [e] })
  }
  const daysKey = dayGroups.map((g) => g.date).join(",")
  // y por tramos: lo de esta semana primero; lo lejano queda plegado para que no compita
  const periods = [
    { key: "semana", title: "Próximos 7 días", groups: dayGroups.filter((g) => daysUntil(g.date) < 7) },
    { key: "siguiente", title: "La semana siguiente", groups: dayGroups.filter((g) => daysUntil(g.date) >= 7 && daysUntil(g.date) < 14) },
    { key: "despues", title: "Más adelante", groups: dayGroups.filter((g) => daysUntil(g.date) >= 14) },
  ]
  const laterOpen = showLater || periods[0].groups.length + periods[1].groups.length === 0

  const coming = visible.filter((e) => e.date >= todayStr && !e.done)
  const pending = coming.filter((e) => !e.plan) // un plan no es algo por entregar

  // franja de la semana: hoy + 6 días
  const stripDays: StripDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i)
    const date = ymd(d)
    const list = shown.filter((e) => e.date === date)
    return { date, label: DAY_NAMES[d.getDay()], num: d.getDate(), today: i === 0, count: list.length, dots: list.map((e) => e.plan ? "var(--brand)" : getSubject(subjects, e.subjectId)?.border ?? KIND_COLORS[findKind(kinds, e.kind).color]) }
  })

  // Al abrir desde Hoy (?ver=<evento>): despliega donde esté y lo resalta. Una sola vez (en desarrollo React repite los efectos).
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const id = new URL(window.location.href).searchParams.get("ver")
    // ?ver=nuevo:AAAA-MM-DD (desde Horario en vacaciones): abre «Nuevo evento» en ese día
    if (id?.startsWith("nuevo:")) { setDialog({ open: true, date: id.slice(6), kind: "personal" }); revealFromUrl(); return }
    const target = id ? exams.find((e) => e.id === id) : undefined
    if (!target) return
    if (target.date < todayStr && target.done) setShowPast(true)
    if (daysUntil(target.date) >= 14) setShowLater(true)
    if (target.date < todayStr && !target.done) setAllOverdue(true)
    revealFromUrl()
  }, []) // solo al abrir Agenda

  // qué día se está viendo al desplazar la lista
  useEffect(() => {
    if (viewMode !== "list") return
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-day]"))
    if (els.length === 0) { setActiveDay(null); return }
    const seen = new Set<string>()
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const d = (en.target as HTMLElement).dataset.day!
        if (en.isIntersecting) seen.add(d); else seen.delete(d)
      }
      setActiveDay([...seen].sort()[0] ?? null)
    }, { rootMargin: "-130px 0px -55% 0px" })
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [viewMode, daysKey, laterOpen])

  const jumpTo = (date: string) => {
    document.querySelector(`[data-day="${date}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" })
    setActiveDay(date)
  }

  const openNew = (date?: string) => setDialog({ open: true, date })

  /** Los pendientes (con los filtros actuales) como archivo de calendario: Google Calendar, Apple, Outlook… */
  function toEvent(e: Exam): IcsEvent {
    const subject = getSubject(subjects, e.subjectId)
    const kind = findKind(kinds, e.kind)
    return {
      uid: e.id, date: e.date, startMin: e.time ? timeToMinutes(e.time) : undefined, endMin: e.time && e.end ? timeToMinutes(e.end) : undefined, alarm: true,
      title: e.title ? (subject ? `${e.title} (${subject.name})` : e.title) : `${kind.name}${subject ? ` · ${subject.name}` : ""}`,
      description: [e.weight > 0 ? `Vale ${e.weight}%` : "", e.group === "grupal" ? "Trabajo en grupo" : "", e.notes?.trim() ?? ""].filter(Boolean).join("\n") || undefined,
    }
  }
  const toExport = pending.filter((e) => shown.includes(e))
  function exportCalendar() {
    if (!toExport.length) return
    downloadIcs("agenda.ics", toExport.map(toEvent))
    toast(`Se descargó «agenda.ics» con ${toExport.length} ${toExport.length === 1 ? "evento" : "eventos"}. Ábrelo para agregarlos a tu calendario.`)
  }
  const card = (e: Exam, opts?: { showDate?: boolean; overdue?: boolean }) => (
    <ExamCard key={e.id} exam={e} subject={getSubject(subjects, e.subjectId)} kind={findKind(kinds, e.kind)} showDate={opts?.showDate} overdue={opts?.overdue}
      onToggleDone={() => toggleDone(e.id)} onEdit={() => (e.plan ? onOpenPlan(e.plan) : setDialog({ open: true, editing: e }))} />
  )
  const plural = (n: number) => `${n} ${n === 1 ? "evento" : "eventos"}`

  const subtitle = pending.length === 0
    ? `Nada pendiente${upcoming.some((e) => e.plan) ? ", solo planes con amigos" : " en tu agenda"}.`
    : `${pending.length} ${pending.length === 1 ? "pendiente" : "pendientes"} · el próximo, ${dueLabel(daysUntil(pending[0].date)).toLowerCase()}`

  const daySection = (g: { date: string; list: Exam[] }) => {
    const t = dayTitle(g.date)
    return (
      <section key={g.date} data-day={g.date} className="scroll-mt-[calc(var(--appbar-h)+5.75rem)] tight:scroll-mt-[var(--appbar-h)] lg:scroll-mt-6">
        <h4 className="flex items-baseline gap-2 px-1 pb-2 max-lg:sticky max-lg:top-[calc(var(--appbar-h)+5.5rem+1px)] tight:top-[var(--appbar-h)] max-lg:z-10 max-lg:-mx-4 max-lg:-mt-2 max-lg:bg-background max-lg:px-5 max-lg:pt-2 sm:max-lg:-mx-6 sm:max-lg:px-7">
          <span className={cn("font-semibold", t.title === "Hoy" && "text-brand")}>{t.title}</span>
          <span className="text-sm text-muted-foreground">{t.sub}</span>
        </h4>
        <div className="stagger max-sm:rows sm:space-y-2">{g.list.map((e) => card(e))}</div>
      </section>
    )
  }

  const canFilter = (filterSubjects.length + (subjectCount[NONE] ? 1 : 0) > 1 || filterKinds.length > 1)

  return (
    <>
    {/* en PC, una sola columna centrada: con pocos eventos, la columna lateral quedaba vacía y todo se veía a la izquierda */}
    <div className="flex w-full flex-col gap-4 pb-20 animate-fade-in md:pb-0 lg:mx-auto lg:max-w-4xl lg:gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold tracking-tight max-lg:sr-only lg:text-2xl">Agenda</h2>
          <p className="text-sm text-muted-foreground lg:text-base">Lo de la universidad y lo de tu día a día, también en vacaciones.</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 max-sm:w-full tight:shrink tight:flex-wrap">
          <div className="flex items-center gap-1 rounded-lg bg-muted p-1 max-sm:mr-auto" role="group" aria-label="Cómo ver la agenda">
            {([["list", "Lista"], ["calendar", "Calendario"]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setViewMode(v)} aria-pressed={viewMode === v}
                className={cn("flex h-10 items-center rounded-md px-3 text-sm font-medium transition-colors", viewMode === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>
          {canFilter && (
            <Button size="sm" variant="outline" onClick={() => setFiltersOpen(true)} aria-haspopup="dialog" aria-label={filterCount ? `Filtrar (${filterCount} activos)` : "Filtrar"} className="relative max-sm:w-11 max-sm:px-0">
              <SlidersHorizontal className="size-4" /><span className="max-sm:hidden">Filtrar</span>
              {filterCount > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-xs font-semibold tabular-nums text-primary-foreground max-sm:absolute max-sm:-right-1 max-sm:-top-1">{filterCount}</span>}
            </Button>
          )}
          {toExport.length > 0 && (
            <Button variant="outline" size="sm" onClick={exportCalendar} title="Agrega los pendientes a Google Calendar, Apple u Outlook" className="hidden sm:inline-flex">
              <CalendarPlus className="size-4" />Exportar
            </Button>
          )}
          <Button size="sm" onClick={() => openNew()} className="hidden md:inline-flex"><Plus className="size-4" />Nuevo evento</Button>
        </div>
        <p className="w-full text-muted-foreground max-lg:sr-only">{subtitle}</p>
      </div>

      {/* Los próximos 7 días; en móvil y tablet la franja queda fija arriba */}
      <div className="contents lg:flex lg:gap-4 lg:empty:hidden">
        {viewMode === "list" && visible.length > 0 && <WeekStrip days={stripDays} active={activeDay} onPick={jumpTo} />}
      </div>

      {/* Filtros: un solo botón; lo activo se ve como chips que se pueden quitar */}
      {canFilter && filterCount > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeKinds.map((id) => {
            const k = findKind(kinds, id)
            return (
              <button key={id} type="button" onClick={() => setSelKinds(selKinds.filter((x) => x !== id))} aria-label={`Quitar filtro ${k.name}`}
                className="inline-flex h-9 items-center gap-1 rounded-full border pl-3 pr-2 text-sm font-medium transition-colors pointer-coarse:h-11" style={{ background: tint(k.color, 14), color: ink(k.color), borderColor: tint(k.color, 70) }}>
                {k.name}<X aria-hidden className="size-4" />
              </button>
            )
          })}
          {activeSubjects.map((id) => {
            const sub = id === NONE ? undefined : getSubject(subjects, id)
            const label = sub?.name ?? "Sin materia"
            return (
              <button key={id} type="button" onClick={() => setSelSubjects(selSubjects.filter((x) => x !== id))} aria-label={`Quitar filtro ${label}`}
                className={cn("inline-flex h-9 max-w-[13rem] items-center gap-1.5 rounded-full border pl-3 pr-2 text-sm font-medium pointer-coarse:h-11", sub ? "subject-fill" : "bg-muted text-foreground")}
                style={sub ? subjectVars(sub) : undefined}>
                <span className="truncate">{label}</span><X aria-hidden className="size-4 shrink-0" />
              </button>
            )
          })}
          {filterCount > 1 && (
            <Button variant="ghost" size="sm" onClick={() => { setSelSubjects([]); setSelKinds([]) }}>Quitar filtros</Button>
          )}
        </div>
      )}

      <div className="min-w-0">
        {viewMode === "calendar" ? (
          <CalendarView exams={shown.filter((e) => !e.plan)} plans={(activeKinds.length && !activeKinds.includes(PLAN_KIND.id)) || (activeSubjects.length && !activeSubjects.includes(NONE)) ? [] : plans} subjects={subjects} kinds={kinds} renderExam={(e) => card(e, { overdue: e.date < todayStr && !e.done })} onAdd={openNew} />
        ) : visible.length === 0 ? (
          <div className="rounded-xl border border-dashed p-8 text-center">
            <ClipboardList aria-hidden className="mx-auto size-8 text-muted-foreground" />
            <p className="mt-3 font-semibold">{exams.length > 0 ? "Todas las materias están ocultas" : "Tu agenda está vacía"}</p>
            <p className="mx-auto mt-1 max-w-sm text-muted-foreground">{exams.length > 0 ? "Muéstralas de nuevo abajo." : "Anota parciales y entregas, y también citas, salidas, viajes o cumpleaños. Sirve igual en vacaciones."}</p>
            {exams.length === 0 && <Button className="mt-4" onClick={() => openNew()}><Plus className="size-4" />Agregar el primer evento</Button>}
          </div>
        ) : (
          <div className="space-y-6 lg:space-y-8">
            {overdue.length > 0 && (
              <section aria-labelledby="ag-atrasados">
                <h3 id="ag-atrasados">
                  <button type="button" onClick={toggleOverdue} aria-expanded={!overdueFolded}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-destructive transition-colors hover:text-foreground">
                    <CircleAlert aria-hidden className="size-4" /><span className="font-semibold">Atrasados</span><span className="tabular-nums">{overdue.length}</span>
                    <ChevronDown aria-hidden className={cn("ml-auto size-4 text-muted-foreground transition-transform duration-200", !overdueFolded && "rotate-180")} />
                  </button>
                </h3>
                {!overdueFolded && <div className="mt-1 animate-fade-in max-sm:rows sm:space-y-2">{(allOverdue ? overdue : overdue.slice(0, 3)).map((e) => card(e, { showDate: true, overdue: true }))}</div>}
                {!overdueFolded && overdue.length > 3 && (
                  <button type="button" onClick={() => setAllOverdue((o) => !o)} aria-expanded={allOverdue}
                    className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-dashed text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                    {allOverdue ? "Ver menos" : `Ver ${overdue.length - 3} más`}
                  </button>
                )}
              </section>
            )}

            {dayGroups.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">No hay eventos próximos{filterCount > 0 ? " con estos filtros" : ""}.</p>}
            {periods.map((p) => {
              if (!p.groups.length) return null
              const n = p.groups.reduce((k, g) => k + g.list.length, 0)
              const folded = p.key === "despues" && !laterOpen
              return (
                <section key={p.key} aria-labelledby={`ag-${p.key}`} className="space-y-4">
                  {p.key === "despues" ? (
                    <h3 id={`ag-${p.key}`}>
                      <button type="button" onClick={() => setShowLater((o) => !o)} aria-expanded={laterOpen}
                        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-muted-foreground transition-colors hover:text-foreground">
                        <span className="font-semibold">{p.title}</span><span className="tabular-nums">{plural(n)}</span>
                        <ChevronDown aria-hidden className={cn("ml-auto size-4 transition-transform duration-200", laterOpen && "rotate-180")} />
                      </button>
                    </h3>
                  ) : (
                    // la franja de arriba ya dice que son los próximos 7 días
                    <h3 id={`ag-${p.key}`} className={p.key === "semana" ? "sr-only" : "px-1 font-semibold text-muted-foreground"}>{p.title}</h3>
                  )}
                  {!folded && p.groups.map(daySection)}
                </section>
              )
            })}

            {past.length > 0 && (
              <section>
                <button type="button" onClick={() => setShowPast((o) => !o)} aria-expanded={showPast}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-muted-foreground transition-colors hover:text-foreground">
                  <span className="font-semibold">Ya hechos</span><span className="tabular-nums">{plural(past.length)}</span>
                  <ChevronDown aria-hidden className={cn("ml-auto size-4 transition-transform duration-200", showPast && "rotate-180")} />
                </button>
                {showPast && <div className="mt-2 max-sm:rows sm:space-y-2">{past.map((e) => card(e, { showDate: true }))}</div>}
              </section>
            )}

            {/* En el teléfono no cabe en la cabecera: va al final de la lista */}
            {toExport.length > 0 && (
              <Button variant="outline" onClick={exportCalendar} className="w-full sm:hidden">
                <CalendarPlus className="size-4" />Agregar pendientes a mi calendario
              </Button>
            )}
          </div>
        )}
      </div>

      <div>
        <MateriasVisibles where="Agenda" subjects={subjects} hidden={hiddenSubjects} onToggle={onToggleHidden} note="Apaga las que no quieras ver aquí. Sus eventos siguen guardados." />
      </div>

      <FilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} subjects={filterSubjects} kinds={filterKinds}
        subjectCount={subjectCount} kindCount={kindCount} hasNone={Boolean(subjectCount[NONE])} selSubjects={activeSubjects} selKinds={activeKinds}
        setSelSubjects={setSelSubjects} setSelKinds={setSelKinds} resultCount={shown.length} />

      <Dialog open={dialog.open} onOpenChange={(o) => !o && closeDialog()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{dialog.editing ? "Editar evento" : "Nuevo evento"}</DialogTitle>
            <DialogDescription>{dialog.editing ? "Cambia lo que necesites y guarda." : "Lo único obligatorio es la fecha."}</DialogDescription>
          </DialogHeader>
          <ExamForm key={dialog.editing?.id ?? `new-${dialog.date ?? ""}-${dialog.kind ?? ""}`} subjects={subjects} kindsApi={kindsApi} initial={dialog.editing} defaultDate={dialog.date} defaultKind={dialog.kind} onSave={save} onCancel={closeDialog}
            calendarUrl={dialog.editing && !dialog.editing.done ? googleCalendarUrl(toEvent(dialog.editing)) : undefined}
            onDelete={dialog.editing ? () => remove(dialog.editing!) : undefined} />
        </DialogContent>
      </Dialog>
    </div>
      <Fab label="Nuevo evento" onClick={(nuevo) => setDialog({ open: true, kind: nuevo === "tarea" ? nuevo : undefined })} />
    </>
  )
}
