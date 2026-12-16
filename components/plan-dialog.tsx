"use client"

import { useState } from "react"
import { AlertTriangle, CalendarDays, Check, CheckCircle2, Clock, Hourglass, MapPin, Repeat, Trash2, Type, Users, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, useDirty } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { FieldGroup, FieldRow, BARE } from "@/components/ui/field-group"
import { PlanTag, durText, firstName } from "@/components/amigos-parts"
import { answerPlan, deletePlan, savePlan, type Result } from "@/app/actions/social"
import { DAYS, minutesToLabel } from "@/lib/horario-data"
import { addDays, dateOf, planPeople, planWith, upcoming, weekdayOf, ymd, type Block, type Plan } from "@/lib/social"
import type { SocialApi } from "@/lib/use-social"
import { useSettings } from "@/lib/settings"
import { useSheetBack } from "@/lib/use-sheet-back"
import { cn, fmtDate } from "@/lib/utils"

/** Un plan nuevo (con quién y, si se tocó un espacio libre, cuándo) o uno que ya existe. */
export type PlanWindow = { plan: Plan } | { withId?: string; groupId?: string; date?: string; start?: number; end?: number }

const names = (list: string[]) => list.join(", ").replace(/, ([^,]*)$/, " y $1")
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function PlanDialog({ open, window: w, api, mine, onClose, onToast }: {
  open: boolean
  window: PlanWindow
  api: SocialApi
  /** Tus clases, para avisar si el plan se cruza */
  mine: Block[]
  onClose: () => void
  onToast: (text: string, undo?: () => void) => void
}) {
  useSheetBack(open, onClose)
  const s = api.social
  // el plan puede cambiar mientras la ventana está abierta (alguien respondió): se muestra el de ahora
  const plan = "plan" in w ? s?.plans.find((p) => p.id === w.plan.id) ?? w.plan : undefined
  const owner = !plan || plan.by === s?.me
  if (!s) return null
  const base: Plan = plan ?? { id: "", title: "", place: "", date: "", start: 0, end: 0, weekly: false, by: s.me, answers: {}, ...w }
  const who = planWith(base, s)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{!plan ? "Nuevo plan" : owner ? "Tu plan" : plan.title}</DialogTitle>
          <DialogDescription>{plan && !owner ? `Lo agendó ${firstName(s.people[plan.by]?.name ?? "un amigo")} para ${plan.groupId ? who : "los dos"}.` : base.groupId ? `Con el grupo ${who}. Les sale a todos en su calendario.` : `Con ${who}. Les sale a los dos en su calendario.`}</DialogDescription>
        </DialogHeader>
        {owner
          ? <PlanForm key={plan?.id ?? JSON.stringify(w)} base={base} api={api} mine={mine} onClose={onClose} onToast={onToast} />
          : <PlanView plan={plan} api={api} mine={mine} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  )
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
/**
 * El reloj del sistema. En táctil se ve la hora como en el resto de la app y tocar cualquier parte de la fila abre el
 * reloj del teléfono; en PC se escribe la hora directamente o se abre con su icono.
 */
function ClockField({ id, value, onChange, label, disabled }: { id: string; value: number; onChange: (min: number) => void; label: (m: number) => string; disabled?: boolean }) {
  return <>
    <span aria-hidden className="hidden text-right text-base font-semibold tabular-nums pointer-coarse:block">{label(value)}</span>
    <input id={id} type="time" required disabled={disabled} value={hhmm(value)} onChange={(e) => { const [h, m] = e.target.value.split(":").map(Number); if (e.target.value) onChange(h * 60 + m) }}
      className="ml-auto block h-12 cursor-pointer bg-transparent text-base font-semibold text-foreground tabular-nums outline-none disabled:cursor-default disabled:[&::-webkit-calendar-picker-indicator]:hidden focus-visible:shadow-none pointer-coarse:absolute pointer-coarse:inset-0 pointer-coarse:z-10 pointer-coarse:h-full pointer-coarse:w-full pointer-coarse:opacity-0" />
  </>
}

/** Quién tiene clase a la hora del plan. null si aún no se sabe (los horarios de los demás no han llegado). */
function clashesAt(p: { date: string; start: number; end: number }, people: string[], api: SocialApi, mine: Block[]): string[] | null {
  const s = api.social
  if (!s || !api.schedules) return null
  const day = weekdayOf(p.date)
  return people.flatMap((id) => {
    const hit = (id === s.me ? mine : api.schedules![id] ?? []).find((b) => b.day === day && b.start < p.end && p.start < b.end)
    return hit ? [`${id === s.me ? "Tú tienes" : `${firstName(s.people[id]?.name ?? "Alguien")} tiene`} ${hit.name ?? "clase"}`] : []
  })
}

/** Quién va y quién no. Solo lo que ya se sabe: quien no ha respondido se cuenta aparte. */
function Attendance({ plan, api }: { plan: Plan; api: SocialApi }) {
  const s = api.social!
  const people = planPeople(plan, s)
  const name = (id: string) => (id === s.me ? "tú" : firstName(s.people[id]?.name ?? ""))
  const yes = people.filter((id) => id === plan.by || plan.answers[id] === "si"), no = people.filter((id) => id !== plan.by && plan.answers[id] === "no")
  const wait = people.length - yes.length - no.length
  return (
    <div className="space-y-1 text-sm">
      <p className="flex gap-2"><Check aria-hidden className="mt-1 size-4 shrink-0 text-success" /><span><span className="font-medium">{yes.length === 1 ? "Va" : "Van"}:</span> {names(yes.map(name))}</span></p>
      {no.length > 0 && <p className="flex gap-2"><X aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" /><span><span className="font-medium">{no.length === 1 ? "No puede" : "No pueden"}:</span> {names(no.map(name))}</span></p>}
      {wait > 0 && <p className="pl-6 text-muted-foreground">{wait === 1 ? "Falta 1 por responder" : `Faltan ${wait} por responder`}</p>}
    </div>
  )
}

/** Plan que creó otra persona: los datos y tu respuesta. */
function PlanView({ plan, api, mine, onClose }: { plan: Plan; api: SocialApi; mine: Block[]; onClose: () => void }) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const s = api.social!
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const answer = plan.answers[s.me]
  const clash = mine.find((b) => b.day === weekdayOf(plan.date) && b.start < plan.end && plan.start < b.end)
  async function reply(a: "si" | "no") {
    setBusy(true)
    const e = await api.run(() => answerPlan(plan.id, a))
    setBusy(false)
    if (e) setError(e); else onClose()
  }
  return (
    <div className="space-y-5">
      <dl className="space-y-2 [&>div]:flex [&>div]:items-center [&>div]:gap-3 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
        <div><dt><CalendarDays aria-hidden /><span className="sr-only">Cuándo</span></dt><dd>{plan.weekly ? `Todos los ${DAYS[weekdayOf(plan.date)].toLowerCase().replace(/([^s])$/, "$1s")}` : capital(fmtDate(dateOf(plan.date)))}</dd></div>
        <div><dt><Clock aria-hidden /><span className="sr-only">Hora</span></dt><dd><span className="num">{label(plan.start)} – {label(plan.end)}</span></dd></div>
        {plan.place && <div><dt><MapPin aria-hidden /><span className="sr-only">Lugar</span></dt><dd className="min-w-0">{plan.place}</dd></div>}
      </dl>
      <PlanTag plan={plan} className="rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand" />
      <Attendance plan={plan} api={api} />
      {clash && <p className="flex gap-2 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="mt-1 size-4 shrink-0" />Se cruza con tu clase de {clash.name}.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="sheet-actions grid grid-cols-2 gap-2 pt-3" role="group" aria-label="Tu respuesta">
        <Button type="button" variant="outline" disabled={busy} aria-pressed={answer === "no"} onClick={() => reply("no")} className={cn("h-11", answer === "no" && "border-foreground font-semibold")}>{answer === "no" && <Check className="size-4" />}No puedo</Button>
        <Button type="button" disabled={busy} aria-pressed={answer === "si"} onClick={() => reply("si")} className="h-11">{answer === "si" && <Check className="size-4" />}Voy</Button>
      </div>
    </div>
  )
}

function PlanForm({ base, api, mine, onClose, onToast }: { base: Plan; api: SocialApi; mine: Block[]; onClose: () => void; onToast: (text: string, undo?: () => void) => void }) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const s = api.social!
  const editing = !!base.id
  const [title, setTitle] = useState(base.title)
  const [place, setPlace] = useState(base.place)
  // de un espacio libre largo se proponen dos horas, lo que dura una clase; nunca en el pasado
  const [when] = useState(() => {
    if (editing) return base
    const d = new Date(), today = ymd(d), min = d.getHours() * 60 + d.getMinutes()
    if (!base.date) return { date: min < 14 * 60 ? today : addDays(today, 1), start: 14 * 60, end: 16 * 60 }
    const u = upcoming(base.date, base.start, base.end, today, min)
    return { ...u, end: Math.min(u.end, u.start + 120) }
  })
  const [date, setDate] = useState(when.date)
  const [start, setStart] = useState(when.start)
  const [dur, setDur] = useState(when.end - when.start)
  const [other, setOther] = useState(dur !== 60 && dur !== 120) // ni 1 h ni 2 h: se elige a qué hora termina
  const end = Math.min(start + dur, 24 * 60 - 1)
  const [weekly, setWeekly] = useState(base.weekly)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const snap = JSON.stringify([title.trim(), place.trim(), date, start, end, weekly])
  const [first] = useState(snap)
  useDirty(snap !== first)

  const people = planPeople(base, s)
  const clashes = date && end > start ? clashesAt({ date, start, end }, people, api, mine) : null

  async function send(action: () => Promise<Result>, ok: () => void) {
    setBusy(true); setError("")
    const e = await api.run(action)
    setBusy(false)
    if (e) setError(e); else { ok(); onClose() }
  }
  function submit(ev: React.FormEvent) {
    ev.preventDefault()
    setTried(true)
    if (!title.trim() || !date || end <= start) return
    const { id, withId, groupId } = base
    void send(() => savePlan({ id: id || undefined, title, place, date, start, end, weekly, withId, groupId }),
      () => onToast(editing ? "Plan actualizado para todos." : `«${title.trim()}» quedó en el calendario de ${base.groupId ? "todo el grupo" : "los dos"}.`))
  }
  function remove() {
    const { withId, groupId, ...p } = base
    void send(() => deletePlan(base.id), () => onToast(`Plan «${base.title}» eliminado para todos.`,
      () => void api.run(() => savePlan({ ...p, id: undefined, withId, groupId }))))
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FieldGroup>
        <FieldRow icon={<Type />}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Nombre del plan" aria-invalid={tried && !title.trim()} aria-describedby={tried && !title.trim() ? "plan-error" : undefined} placeholder="Ej.: Estudiar para el parcial" maxLength={60} className={BARE} />
        </FieldRow>
        <FieldRow icon={<CalendarDays />} label={weekly ? "Desde" : "Fecha"} htmlFor="plan-date" className="cursor-pointer">
          <span className={cn("block truncate text-right font-medium", tried && !date && "text-destructive")}>{date ? `${DAYS[weekdayOf(date)]} · ${fmtDate(dateOf(date)).replace(/^\S+ /, "")}` : "Elige una fecha"}</span>
          <input id="plan-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* navegador sin showPicker: abre con el teclado */ } }}
            className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
        </FieldRow>
        <FieldRow icon={<Clock />} label="Empieza" htmlFor="plan-start"><ClockField id="plan-start" value={start} onChange={setStart} label={label} /></FieldRow>
        <FieldRow icon={<Hourglass />} label="Dura">
          <div role="group" aria-label="Duración" className="flex justify-end gap-1.5 py-1">
            {([[60, "1 h"], [120, "2 h"], [0, "Otra"]] as const).map(([m, text]) => {
              const on = m ? !other && dur === m : other
              return (
                <button key={text} type="button" aria-pressed={on} onClick={() => { setOther(!m); if (m) setDur(m) }}
                  className={cn("h-9 min-w-11 shrink-0 whitespace-nowrap rounded-full border px-2 text-sm min-[22.5rem]:min-w-13 min-[22.5rem]:px-3.5 font-medium tabular-nums transition-colors pointer-coarse:h-11", on ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>{text}</button>
              )
            })}
          </div>
        </FieldRow>
        {/* con 1 h o 2 h se calcula sola; con «Otra» se elige */}
        <FieldRow icon={<span />} label="Termina" htmlFor="plan-end">
          <div className="flex items-center justify-end gap-3">
            {other && end > start && <span className="text-sm text-muted-foreground">{durText(end - start)}</span>}
            <div><ClockField id="plan-end" value={end} onChange={(m) => setDur(m - start)} label={label} disabled={!other} /></div>
          </div>
        </FieldRow>
        <FieldRow icon={<MapPin />}>
          <Input value={place} onChange={(e) => setPlace(e.target.value)} aria-label="Lugar (opcional)" placeholder="Lugar (opcional)" maxLength={60} className={BARE} />
        </FieldRow>
      </FieldGroup>

      <div role="radiogroup" aria-label="Cuántas veces" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {([[false, "Solo ese día", CalendarDays], [true, "Cada semana", Repeat]] as const).map(([v, text, Icon]) => (
          <button key={text} type="button" role="radio" aria-checked={weekly === v} onClick={() => setWeekly(v)}
            className={cn("flex h-10 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors pointer-coarse:h-11", weekly === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
            <Icon aria-hidden className="size-4" />{text}
          </button>
        ))}
      </div>

      {!weekly && date && date < ymd(new Date()) ? <p role="status" className="flex gap-2 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="mt-1 size-4 shrink-0" />Esa fecha ya pasó.</p> : clashes && (clashes.length
        ? <p role="status" className="flex gap-2 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="mt-1 size-4 shrink-0" />A esa hora {names(clashes).replace(/^Tú/, "tú")}.</p>
        : <p role="status" className="flex gap-2 text-sm font-medium text-success"><CheckCircle2 aria-hidden className="mt-1 size-4 shrink-0" />{people.length === 2 ? "Los dos están libres" : "Todos están libres"} a esa hora.</p>)}
      {editing && <div className="rounded-xl bg-muted p-3"><Attendance plan={base} api={api} /></div>}
      {end <= start && <p role="alert" className="text-sm text-destructive">Debe terminar después de empezar, el mismo día.</p>}
      {(error || (tried && (!title.trim() || !date))) && <p id="plan-error" role="alert" className="text-sm text-destructive">{error || (!title.trim() ? "Ponle un nombre al plan." : "Elige una fecha.")}</p>}

      <div className="sheet-actions flex items-center gap-2 pt-1">
        {editing && <Button type="button" variant="ghost" disabled={busy} onClick={remove} className="text-destructive hover:bg-destructive/10 hover:text-destructive"><Trash2 className="size-4" />Eliminar</Button>}
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={busy}>{editing ? "Guardar" : <><Users className="size-4 max-sm:hidden" />Agendar</>}</Button>
        </div>
      </div>
    </form>
  )
}
