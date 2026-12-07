"use client"

import { useEffect, useId, useRef, useState } from "react"
import { AlertTriangle, Ban, CalendarDays, Calculator, Check, CheckCircle2, ChevronDown, CircleAlert, CircleDashed, EyeOff, Hash, PenLine, Plus, SlidersHorizontal, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"
import { cn, fmtDate, revealFromUrl } from "@/lib/utils"
import { useSettings } from "@/lib/settings"
import { useToast } from "@/components/toast"
import { HiddenList } from "@/components/notas-tab"
import { Ring } from "@/components/ui/ring"
import {
  todayIndex,
  type Subject, type Absence, type ClassSession, type SubjectConfig, type AbsenceMode, type AbsenceUnit,
  GLOBAL_CONFIG_KEY, hasOwnRule, absenceStatus, calcAbsenceLimit, fmtHours as fh, getSubject, minutesToLabel, DEFAULT_PERCENT, DEFAULT_BLOCK_HOURS,
} from "@/lib/horario-data"

type Props = {
  subjects: Subject[]
  absences: Absence[]
  classes: ClassSession[]
  setAbsences: React.Dispatch<React.SetStateAction<Absence[]>>
  subjectConfigs: Record<string, SubjectConfig>
  setSubjectConfigs: React.Dispatch<React.SetStateAction<Record<string, SubjectConfig>>>
  hiddenSubjects: string[]
  onToggleHidden: (subjectId: string) => void
  onGoHorario: () => void
}

const MODES: { value: AbsenceMode; title: string; desc: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: "calc", title: "Calcular con las horas de clase", desc: "Puedes faltar a un porcentaje de las horas de clase del semestre", icon: Calculator },
  { value: "manual", title: "Máximo fijo", desc: "Tú escribes cuántas faltas puedes tener", icon: PenLine },
  { value: "none", title: "Solo contar", desc: "Sin máximo: solo llevas la cuenta", icon: Hash },
]

const num = (v: string) => (v.trim() === "" ? NaN : Number(v.replace(",", ".")))
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
const dateOf = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d) }
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

/** Texto corto de una regla (la general o la propia de una materia). */
function describeRule(rule: SubjectConfig | undefined) {
  const mode = rule?.mode ?? "calc"
  const hours = rule?.unit === "hours"
  if (mode === "none") return "solo contar, sin máximo"
  if (mode === "manual") return rule?.maxAbsences !== undefined ? `máximo ${fh(rule.maxAbsences)} ${hours ? "h" : plural(rule.maxAbsences, "falta", "faltas")}` : "máximo fijo"
  const pct = rule?.percent ?? DEFAULT_PERCENT
  return hours
    ? `el ${pct} % de las horas de clase, contado en horas`
    : `el ${pct} % de las horas de clase, en clases de ${fh(rule?.blockHours ?? rule?.weeklyHours ?? DEFAULT_BLOCK_HOURS)} h`
}

/** Campo numérico que se confirma al salir (evita problemas al escribir decimales). */
function NumField({ id, label, value, placeholder, onCommit }: {
  id: string
  label: string
  value: number | undefined
  placeholder?: string
  onCommit: (v: number | undefined) => void
}) {
  const show = (v: number | undefined) => (v === undefined ? "" : String(v).replace(".", ","))
  const [text, setText] = useState(show(value))
  useEffect(() => setText(show(value)), [value])
  const commit = () => {
    const n = num(text)
    onCommit(n > 0 ? n : undefined)
    if (!(n > 0)) setText("")
  }
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-sm font-normal text-muted-foreground">{label}</Label>
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur() }}
        className="num h-11 text-base"
      />
    </div>
  )
}

type Tone = "bad" | "warn" | "ok" | "none"
const RING: Record<Tone, string> = { bad: "text-destructive", warn: "text-warning", ok: "text-success", none: "" }
const TONE: Record<Tone, { icon: React.ComponentType<{ className?: string }>; text: string; iconClass?: string }> = {
  bad: { icon: CircleAlert, text: "font-medium text-destructive" },
  warn: { icon: AlertTriangle, text: "font-medium text-warning" },
  ok: { icon: CheckCircle2, text: "text-muted-foreground", iconClass: "text-success" },
  none: { icon: CircleDashed, text: "text-muted-foreground" },
}

export function FaltasTab({ subjects, absences, classes, setAbsences, subjectConfigs, setSubjectConfigs, hiddenSubjects, onToggleHidden, onGoHorario }: Props) {
  const toast = useToast()
  // fecha local (no UTC): de noche, toISOString ya daría el día siguiente
  const [draftDate, setDraftDate] = useState<string>(() => ymd(new Date()))
  const [draftAbsHours, setDraftAbsHours] = useState("") // horas que faltó (reglas en horas); vacío = un bloque
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const { settings } = useSettings()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  // Diálogo de regla: "global" (para todas) o el id de una materia (regla propia)
  const [dialog, setDialog] = useState<{ open: boolean; scope: string }>({ open: false, scope: "global" })
  const [draftMode, setDraftMode] = useState<AbsenceMode>("calc")
  const [draftUnit, setDraftUnit] = useState<AbsenceUnit>("classes")
  const [draftHours, setDraftHours] = useState("")
  const [draftBlock, setDraftBlock] = useState(String(DEFAULT_BLOCK_HOURS))
  const [draftPercent, setDraftPercent] = useState(String(DEFAULT_PERCENT))
  const [draftMax, setDraftMax] = useState("")

  const globalCfg = subjectConfigs[GLOBAL_CONFIG_KEY]
  const isGlobalScope = dialog.scope === "global"

  const toggleExpanded = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))

  // Al llegar desde Hoy (?ver=<materia>): abre esa materia y la resalta. Una sola vez (en desarrollo React repite los efectos).
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const id = new URL(window.location.href).searchParams.get("ver")
    if (!id || !subjects.some((s) => s.id === id)) return
    if (hiddenSubjects.includes(id)) onToggleHidden(id)
    setExpanded((prev) => ({ ...prev, [id]: true }))
    revealFromUrl()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // solo al abrir Faltas

  /** Guarda la falta y ofrece deshacerla. */
  function addAbsence(subject: Subject, a: Omit<Absence, "id">) {
    const saved: Absence = { id: crypto.randomUUID(), ...a }
    setAbsences((prev) => [...prev, saved])
    toast(`Falta anotada en ${subject.name} (${fmtDate(dateOf(a.date))}).`, () => setAbsences((prev) => prev.filter((x) => x.id !== saved.id)))
  }
  function handleAddAbsence(subject: Subject, unit: AbsenceUnit, block: number) {
    if (!draftDate) return
    const h = num(draftAbsHours)
    const hours = unit === "hours" ? (h > 0 ? h : block) : undefined
    addAbsence(subject, { subjectId: subject.id, date: draftDate, ...(hours ? { hours } : {}) })
  }
  function removeAbsence(a: Absence) {
    setAbsences((prev) => prev.filter((x) => x.id !== a.id))
    toast(`Falta del ${fmtDate(dateOf(a.date))} eliminada.`, () => setAbsences((prev) => [...prev, a]))
  }

  /* ── configuración ── */

  const patchConfig = (id: string, patch: Partial<SubjectConfig>) =>
    setSubjectConfigs((prev) => {
      const next = { ...prev[id], ...patch }
      for (const k of Object.keys(next) as (keyof SubjectConfig)[]) if (next[k] === undefined) delete next[k]
      return { ...prev, [id]: next }
    })

  function openRule(scope: string) {
    const own = scope === "global" ? globalCfg : subjectConfigs[scope]
    const rule = scope === "global" || hasOwnRule(own) ? own : globalCfg // una materia sin regla propia parte copiando la general
    setDialog({ open: true, scope })
    setDraftMode(rule?.mode ?? "calc")
    setDraftUnit(rule?.unit ?? "classes")
    setDraftPercent(String(rule?.percent ?? DEFAULT_PERCENT))
    setDraftMax(rule?.maxAbsences !== undefined ? String(rule.maxAbsences) : "")
    const subj = scope === "global" ? undefined : subjectConfigs[scope]
    setDraftBlock(String(subj?.blockHours ?? subj?.weeklyHours ?? rule?.blockHours ?? rule?.weeklyHours ?? DEFAULT_BLOCK_HOURS))
    setDraftHours(subj?.directHours ? String(subj.directHours) : "")
  }

  const hours = num(draftHours), block = num(draftBlock), percent = num(draftPercent), max = num(draftMax)
  const percentOk = percent > 0 && percent <= 100
  const calcOk = block > 0 && percentOk && (isGlobalScope || hours > 0)
  const maxOk = Number.isFinite(max) && max >= 0 && (draftUnit === "hours" || Number.isInteger(max))
  const canSave = draftMode === "none" || (draftMode === "calc" ? calcOk : maxOk)
  const inHours = draftUnit === "hours"

  function saveRule() {
    if (!canSave) return
    const rule: SubjectConfig =
      draftMode === "calc" ? { mode: "calc", unit: draftUnit, percent, blockHours: block }
      : draftMode === "manual" ? { mode: "manual", unit: draftUnit, maxAbsences: max, ...(block > 0 ? { blockHours: block } : {}) }
      : { mode: "none" }
    if (isGlobalScope) {
      setSubjectConfigs((prev) => ({ ...prev, [GLOBAL_CONFIG_KEY]: rule }))
    } else {
      patchConfig(dialog.scope, {
        custom: true, mode: rule.mode, unit: rule.unit, percent: rule.percent, maxAbsences: rule.maxAbsences,
        ...(draftMode === "calc" ? { directHours: hours } : {}),
        ...(draftMode !== "none" && block > 0 ? { blockHours: block, weeklyHours: undefined } : {}),
      })
    }
    setDialog((d) => ({ ...d, open: false }))
  }

  const useGlobalRule = (id: string) => patchConfig(id, { custom: undefined, mode: undefined, unit: undefined, percent: undefined, maxAbsences: undefined })

  if (subjects.length === 0) {
    return (
      <section className="rounded-xl border bg-card px-6 py-12 text-center">
        <h2 className="text-xl font-semibold">Aún no tienes materias</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Crea tus materias en Horario para llevar tus faltas y saber cuántas te quedan en cada una.
        </p>
        <Button onClick={onGoHorario} className="mt-6 h-12 px-5 text-base"><CalendarDays className="size-5" />Ir a Horario</Button>
      </section>
    )
  }

  const visible = subjects.filter((s) => !hiddenSubjects.includes(s.id))
  const hiddenList = subjects.filter((s) => hiddenSubjects.includes(s.id))
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const listOf = (id: string) => absences.filter((a) => a.subjectId === id)
  const statusOf = (s: Subject) => absenceStatus(subjectConfigs[s.id], globalCfg, listOf(s.id))

  // Resumen de todas las materias: es lo primero que se lee
  const sts = visible.map(statusOf)
  const lostN = sts.filter((st) => st.cancelled).length
  const riskN = sts.filter((st) => st.atRisk).length
  const unsetN = sts.filter((st) => st.needsHours).length
  const head =
    lostN || riskN
      ? { icon: lostN ? CircleAlert : AlertTriangle, iconClass: lostN ? "text-destructive" : "text-warning",
          title: [lostN ? `${lostN} ${plural(lostN, "materia perdida", "materias perdidas")} por faltas` : "", riskN ? `${riskN} en riesgo` : ""].filter(Boolean).join(" · ") }
      : sts.some((st) => st.limit !== null)
        ? { icon: CheckCircle2, iconClass: "text-success", title: "Ninguna materia en riesgo" }
        : unsetN
          ? { icon: CircleDashed, iconClass: "text-muted-foreground", title: "Falta saber cuántas faltas puedes tener" }
          : { icon: Hash, iconClass: "text-muted-foreground", title: `${absences.length} ${plural(absences.length, "falta anotada", "faltas anotadas")}` }
  const unsetText = unsetN === 0 ? "" : unsetN === visible.length
    ? "Abre cada materia y escribe sus horas de clase del semestre: con eso se calcula cuántas faltas puedes tener."
    : `A ${unsetN} ${plural(unsetN, "materia le falta", "materias les falta")} su límite: ábrela y escribe sus horas de clase.`

  // Hoy: tus clases, qué pasaría si faltaras a cada una y un botón para anotar la falta
  type Level = "free" | "last" | "block" | "unknown"
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : 0
  const todayStr = now ? ymd(now) : ""
  const todayIdx = now ? todayIndex(now) : -1 // 0 = lunes … 6 = domingo
  const todayAll = todayIdx >= 0
    ? classes.filter((c) => c.day === todayIdx && visible.some((s) => s.id === c.subjectId)).sort((x, y) => x.startTime - y.startTime)
    : []
  const seen: Record<string, number> = {}
  const items = todayAll.map((c) => {
    const subject = getSubject(subjects, c.subjectId)!
    const list = listOf(subject.id)
    // la k-ésima clase de esa materia hoy cuenta como anotada si ya hay k+1 faltas de hoy (dos bloques el mismo día = dos faltas)
    const k = (seen[subject.id] = (seen[subject.id] ?? -1) + 1)
    const marked = k < list.filter((a) => a.date === todayStr).length
    const st = absenceStatus(subjectConfigs[subject.id], globalCfg, list)
    const cost = st.unit === "hours" ? (c.endTime - c.startTime) / 60 : 1 // lo que costaría esta falta
    let level: Level = "unknown"
    if (!st.needsHours && st.remaining !== null) {
      const after = Math.round((st.remaining - cost) * 100) / 100
      level = after < 0 ? "block" : after === 0 ? "last" : "free"
    }
    return { cls: c, subject, level, marked, past: c.endTime <= nowMin, unit: st.unit }
  })
  const ahead = items.filter((i) => !i.past && !i.marked)
  const names = (xs: typeof items) => {
    const n = [...new Set(xs.map((x) => x.subject.name))]
    return n.length <= 2 ? n.join(" y ") : `${n[0]} y ${n.length - 1} más`
  }
  const blocks = ahead.filter((i) => i.level === "block")
  const lasts = ahead.filter((i) => i.level === "last")
  const todayText =
    blocks.length ? { tone: "bad" as Tone, text: `Hoy no puedes faltar a ${names(blocks)}: una falta más y la pierdes.` }
    : lasts.length ? { tone: "warn" as Tone, text: `Hoy cuida tu asistencia en ${names(lasts)}: si faltas, ya no te quedará margen.` }
    : ahead.length && ahead.every((i) => i.level === "free") ? { tone: "ok" as Tone, text: ahead.length === 1 ? "Tu próxima clase de hoy no está en riesgo." : `Tus ${ahead.length} clases que quedan hoy no están en riesgo.` }
    : ahead.length ? { tone: "none" as Tone, text: "Si faltas a alguna, anótala aquí." }
    : todayAll.length ? { tone: "none" as Tone, text: "Ya terminaron tus clases de hoy. Si faltaste a alguna, anótala aquí." }
    : { tone: "none" as Tone, text: "Hoy no tienes clases." }

  function markToday(i: (typeof items)[number]) {
    const hours = i.unit === "hours" ? Math.round(((i.cls.endTime - i.cls.startTime) / 60) * 100) / 100 : undefined
    addAbsence(i.subject, { subjectId: i.subject.id, date: todayStr, ...(hours ? { hours } : {}) })
  }

  const renderCard = (subject: Subject, where: "m" | "d") => {
    const config = subjectConfigs[subject.id]
    const list = listOf(subject.id).sort((a, b) => b.date.localeCompare(a.date)) // la más reciente primero
    const count = list.length
    const st = absenceStatus(config, globalCfg, list)
    const { limit, remaining, used, unit, block, cancelled, atRisk } = st
    const hoursUnit = unit === "hours"
    const u = (n: number) => (hoursUnit ? `${fh(n)} h` : fh(n))
    const isExpanded = expanded[subject.id] ?? false
    const rule = st.custom ? config : globalCfg
    const pct = rule?.percent || DEFAULT_PERCENT
    const hd = config?.directHours
    const bodyId = `faltas-${where}-${subject.id}`

    // estado en palabras y con ícono (el color solo acompaña)
    let tone: Tone, status: string
    if (st.needsHours) { tone = "none"; status = "Falta escribir sus horas de clase" }
    else if (limit === null || remaining === null) { tone = "none"; status = `${count} ${plural(count, "falta", "faltas")} · sin máximo` }
    else if (cancelled) { tone = "bad"; status = "Perdida por faltas" }
    else {
      // lo usado y el máximo ya están en el anillo («5/6»); aquí, lo que importa: cuánto queda
      tone = atRisk ? "warn" : "ok"
      status = remaining === 0 ? "Ya no te quedan faltas"
        : hoursUnit ? `Te ${remaining === 1 ? "queda" : "quedan"} ${fh(remaining)} h`
        : `Te ${remaining === 1 ? "queda 1 falta" : `quedan ${remaining} faltas`}`
    }
    const t = TONE[tone]

    // de dónde sale el máximo, en palabras
    const explain =
      st.mode === "calc" && limit !== null && hd
        ? hoursUnit
          ? `Máximo ${fh(limit)} h: el ${fh(pct)} % de ${fh(hd)} h de clase.`
          : `Máximo ${limit} ${plural(limit, "falta", "faltas")}: el ${fh(pct)} % de ${fh(hd)} h de clase son ${fh((hd * pct) / 100)} h, y cada clase dura ${fh(block)} h.`
        : st.mode === "manual" && limit !== null
          ? `Máximo ${u(limit)}${hoursUnit ? "" : ` ${plural(limit, "falta", "faltas")}`}, fijado en la regla.`
          : ""
    const marks = !hoursUnit && limit !== null && limit > 0 && Math.max(limit, count) <= 30 ? Math.max(limit, count) : 0

    return (
      <div key={subject.id} className="surface overflow-hidden rounded-xl border bg-card">
        <h3>
          <button
            type="button"
            onClick={() => toggleExpanded(subject.id)}
            aria-expanded={isExpanded}
            aria-controls={bodyId}
            data-ver={subject.id}
            className="lift flex min-h-[4.5rem] w-full items-center gap-3 px-4 py-3 text-left"
          >
            <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: subject.border }} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 font-semibold leading-snug">{subject.name}</span>
              <span className={cn("mt-0.5 flex items-center gap-1.5 text-sm", t.text)}>
                <t.icon aria-hidden className={cn("size-4 shrink-0", t.iconClass)} />
                <span className="min-w-0">{status}</span>
              </span>
            </span>
            {limit !== null && !st.needsHours && (
              // el anillo se llena a medida que gastas las faltas permitidas
              <Ring value={limit > 0 ? used / limit : used > 0 ? 1 : 0} size={46} stroke={4} className={RING[tone]}>
                <span className="num text-xs font-semibold">
                  <span className="sr-only">Usadas </span>{fh(used)}
                  {/* «2/9» si cabe; en horas o con números largos, solo lo usado (el texto de al lado dice el resto) */}
                  {!hoursUnit && `${used}/${limit}`.length <= 4 && <span className="text-muted-foreground">/{limit}</span>}
                </span>
              </Ring>
            )}
            <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-300", isExpanded && "rotate-180")} />
          </button>
        </h3>

        {/* Cuerpo plegable; cerrado no recibe foco (inert) */}
        <div id={bodyId} inert={!isExpanded} className={cn("grid transition-[grid-template-rows] duration-300 ease-in-out", isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="overflow-hidden">
            <div className="space-y-4 border-t p-4">
              {/* Una marca por cada falta permitida; las que pasan del máximo, aparte y en rojo */}
              {marks > 0 && (
                <div aria-hidden className="flex flex-wrap gap-1">
                  {Array.from({ length: marks }, (_, i) => (
                    <span key={i} style={{ animationDelay: `${i * 30}ms` }} className={cn(
                      "h-2.5 w-5 rounded-full animate-scale-in",
                      i === limit && "ml-2",
                      i >= limit! ? "bg-destructive" : i < count ? (cancelled ? "bg-destructive" : atRisk ? "bg-warning" : "bg-foreground/60") : "bg-foreground/10"
                    )} />
                  ))}
                </div>
              )}
              {explain && <p className="text-sm text-muted-foreground">{explain}</p>}

              {/* Datos de la materia para la regla de cálculo (si usa la general) */}
              {st.mode === "calc" && !st.custom && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 items-end gap-3">
                    <NumField id={`${bodyId}-hd`} label="Horas de clase del semestre" placeholder="Ej: 64" value={config?.directHours} onCommit={(v) => patchConfig(subject.id, { directHours: v })} />
                    <NumField id={`${bodyId}-blk`} label="Horas por clase" placeholder={fh(block)} value={config?.blockHours ?? config?.weeklyHours} onCommit={(v) => patchConfig(subject.id, { blockHours: v, weeklyHours: undefined })} />
                  </div>
                  {!hd && <p className="text-sm text-muted-foreground">Están en el programa de la materia, a veces como «horas de trabajo directo» (HD).</p>}
                </div>
              )}

              {/* Anotar una falta */}
              <div className="space-y-2 border-t pt-4">
                <h4 className="font-semibold">Anotar una falta</h4>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <Label htmlFor={`${bodyId}-date`} className="text-sm font-normal text-muted-foreground">Fecha</Label>
                    <Input id={`${bodyId}-date`} type="date" value={draftDate} onChange={(e) => setDraftDate(e.target.value)} className="h-11 px-3 text-base" />
                  </div>
                  {hoursUnit && (
                    <div className="w-20 shrink-0 space-y-1">
                      <Label htmlFor={`${bodyId}-h`} className="text-sm font-normal text-muted-foreground">Horas</Label>
                      <Input id={`${bodyId}-h`} inputMode="decimal" value={draftAbsHours} onChange={(e) => setDraftAbsHours(e.target.value)} placeholder={fh(block)} className="num h-11 px-2 text-center text-base" />
                    </div>
                  )}
                  <Button className="h-11 shrink-0 px-4" onClick={() => handleAddAbsence(subject, unit, block)}>
                    <Plus className="size-4" />Anotar
                  </Button>
                </div>
                {hoursUnit && <p className="text-sm text-muted-foreground">Si dejas las horas vacías, se anotan {fh(block)} h.</p>}
              </div>

              {/* Faltas anotadas, la más reciente primero */}
              {count > 0 ? (
                <div>
                  <h4 className="font-semibold">Faltas anotadas <span className="num font-normal text-muted-foreground">({count})</span></h4>
                  <ul className="mt-1 divide-y divide-border/60">
                    {list.map((a) => {
                      const day = fmtDate(dateOf(a.date))
                      return (
                        <li key={a.id} className="flex min-h-12 items-center justify-between gap-2">
                          <span className="flex items-center gap-3">
                            <span>{day}</span>
                            {hoursUnit && <span className="num text-sm text-muted-foreground">{fh(a.hours ?? block)} h</span>}
                          </span>
                          <button type="button" onClick={() => removeAbsence(a)} aria-label={`Eliminar la falta del ${day}`}
                            className="-mr-2 grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive">
                            <Trash2 className="size-4" />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Aún no tienes faltas en esta materia.</p>
              )}

              {/* Regla: la general, o una propia solo para esta materia */}
              <div className="flex flex-wrap items-center justify-between gap-x-3 border-t pt-3 text-sm">
                <span className="min-w-0 py-1 text-muted-foreground">
                  {st.custom ? <>Regla propia: {describeRule(config)}</> : "Usa la regla general"}
                </span>
                <span className="flex shrink-0 items-center gap-1 font-medium">
                  {st.custom ? (
                    <>
                      <button type="button" onClick={() => openRule(subject.id)} className="h-11 px-2 underline-offset-4 hover:underline">Editar</button>
                      <button type="button" onClick={() => useGlobalRule(subject.id)} className="h-11 px-2 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Usar la general</button>
                    </>
                  ) : (
                    <button type="button" onClick={() => openRule(subject.id)} className="-mr-2 inline-flex h-11 items-center gap-2 px-2 text-muted-foreground transition hover:text-foreground">
                      <SlidersHorizontal aria-hidden className="size-4" />Esta materia cuenta distinto
                    </button>
                  )}
                </span>
              </div>
              <button type="button" onClick={() => onToggleHidden(subject.id)} className="-ml-1 flex h-11 items-center gap-2 px-1 text-sm text-muted-foreground transition hover:text-foreground">
                <EyeOff aria-hidden className="size-4" />Ocultar de esta vista
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const scopeName = isGlobalScope ? "" : subjects.find((s) => s.id === dialog.scope)?.name
  const pctLabel = fh(percentOk ? percent : DEFAULT_PERCENT)
  const today = TONE[todayText.tone]

  return (
    <div className="space-y-6">
      {/* Primero cómo vas en todas; después lo de hoy, con un botón para anotar la falta */}
      <section className="surface rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="flex items-start gap-2 text-xl font-semibold tracking-tight text-balance">
          <head.icon aria-hidden className={cn("mt-1 size-5 shrink-0", head.iconClass)} />
          {head.title}
        </h2>
        {unsetText && <p className="mt-1 text-muted-foreground">{unsetText}</p>}
        <button type="button" onClick={() => openRule("global")}
          className="-ml-1 mt-1 inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg px-1 text-left text-sm text-muted-foreground transition hover:text-foreground">
          <SlidersHorizontal aria-hidden className="size-4 shrink-0" />
          <span>Regla: {describeRule(globalCfg)} · <span className="font-medium text-foreground underline underline-offset-4">Cambiar</span></span>
        </button>

        <div className="mt-4 border-t pt-4">
          <h3 className="font-semibold">Hoy</h3>
          {now ? (
            <p className={cn("mt-0.5 flex items-start gap-1.5", today.text)}>
              {todayText.tone !== "none" && <today.icon aria-hidden className={cn("mt-1 size-4 shrink-0", today.iconClass)} />}
              <span>{todayText.text}</span>
            </p>
          ) : <div className="skeleton mt-1.5 h-6 w-56 max-w-full rounded-lg" />}

          {now && items.length > 0 && (
            <ul className="mt-2 divide-y divide-border/60">
              {items.map((i) => (
                <li key={i.cls.id} className="flex min-h-14 items-center gap-3 py-1.5">
                  <span className="num w-14 shrink-0 text-sm text-muted-foreground">{label(i.cls.startTime)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 font-medium leading-snug">{i.subject.name}</span>
                    {!i.marked && !i.past && i.level === "block" && (
                      <span className="flex items-center gap-1.5 text-sm font-medium text-destructive"><Ban aria-hidden className="size-4 shrink-0" />Una falta más y la pierdes</span>
                    )}
                    {!i.marked && !i.past && i.level === "last" && (
                      <span className="flex items-center gap-1.5 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="size-4 shrink-0" />Sería tu última falta permitida</span>
                    )}
                  </span>
                  {i.marked ? (
                    <span className="flex shrink-0 animate-pop items-center gap-1.5 text-sm text-muted-foreground"><Check aria-hidden className="size-4 text-success" />Anotada</span>
                  ) : (
                    <Button variant="outline" onClick={() => markToday(i)} aria-label={`Falté hoy a ${i.subject.name}`} className="h-11 shrink-0 px-4">Falté</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Móvil: una lista. PC: dos columnas independientes (izquierda, derecha, izquierda…) */}
      <div className="stagger space-y-3 sm:hidden">{visible.map((s) => renderCard(s, "m"))}</div>
      <div className="hidden gap-4 sm:grid sm:grid-cols-2 sm:items-start">
        <div className="stagger space-y-4">{visible.filter((_, i) => i % 2 === 0).map((s) => renderCard(s, "d"))}</div>
        <div className="stagger space-y-4">{visible.filter((_, i) => i % 2 === 1).map((s) => renderCard(s, "d"))}</div>
      </div>

      {hiddenList.length > 0 && <HiddenList list={hiddenList} onShow={onToggleHidden} />}

      {/* Diálogo: regla de faltas (general o propia de una materia) */}
      <Dialog open={dialog.open} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>{isGlobalScope ? "Regla de faltas" : `Regla propia: ${scopeName}`}</DialogTitle>
            <DialogDescription>
              {isGlobalScope ? "Vale para todas las materias, menos las que tengan regla propia." : "Solo para esta materia; las demás siguen con la regla general."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div role="radiogroup" aria-label="Cómo se fija el máximo de faltas" className="grid gap-2">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={draftMode === m.value}
                  onClick={() => setDraftMode(m.value)}
                  className={cn(
                    "flex min-h-14 items-start gap-3 rounded-lg border p-3 text-left transition",
                    draftMode === m.value ? "border-brand bg-brand/[0.06]" : "hover:bg-foreground/[0.03]"
                  )}
                >
                  <m.icon className={cn("mt-0.5 size-5 shrink-0", draftMode === m.value ? "text-brand" : "text-muted-foreground")} />
                  <span className="min-w-0">
                    <span className="block font-medium">{m.title}</span>
                    <span className="block text-sm text-muted-foreground">{m.desc}</span>
                  </span>
                </button>
              ))}
            </div>

            {/* Contar en clases enteras o en horas */}
            {draftMode !== "none" && (
              <div className="space-y-1.5">
                <Label>Contar las faltas en</Label>
                <div role="radiogroup" aria-label="Contar las faltas en" className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/30 p-1">
                  {([["classes", "Clases completas"], ["hours", "Horas"]] as const).map(([v, text]) => (
                    <button key={v} type="button" role="radio" aria-checked={draftUnit === v} onClick={() => setDraftUnit(v)}
                      className={cn("h-11 rounded-md text-sm font-medium transition", draftUnit === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                      {text}
                    </button>
                  ))}
                </div>
                <p className="text-sm text-muted-foreground">
                  {inHours
                    ? "Cada falta guarda cuántas horas faltaste ese día, y el máximo se mide en horas."
                    : `Cada falta es una clase completa de ${block > 0 ? fh(block) : DEFAULT_BLOCK_HOURS} h.`}
                </p>
              </div>
            )}

            {draftMode === "calc" && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 items-end gap-3">
                  {!isGlobalScope && (
                    <div className="space-y-1.5">
                      <Label htmlFor="direct-hours">Horas de clase del semestre</Label>
                      <Input id="direct-hours" inputMode="decimal" placeholder="Ej: 64" value={draftHours} onChange={(e) => setDraftHours(e.target.value)} className="num h-11 text-base" />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="percent">Porcentaje que puedes faltar</Label>
                    <Input id="percent" inputMode="decimal" value={draftPercent} onChange={(e) => setDraftPercent(e.target.value)} className="num h-11 text-base" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="block-hours">{inHours ? "Horas por clase (si no dices otra cosa)" : "Horas por clase"}</Label>
                    <Input id="block-hours" inputMode="decimal" placeholder="Ej: 2" value={draftBlock} onChange={(e) => setDraftBlock(e.target.value)} className="num h-11 text-base" />
                  </div>
                </div>
                <div className="space-y-1 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
                  {calcOk ? (
                    isGlobalScope ? (
                      <p>Ejemplo: con 64 h de clase puedes faltar <strong>{fh(calcAbsenceLimit(64, block, percent, draftUnit))}{inHours ? " h" : ` ${plural(calcAbsenceLimit(64, block, percent), "vez", "veces")}`}</strong>. En cada materia solo escribes sus horas de clase.</p>
                    ) : inHours ? (
                      <p>El {pctLabel} % de {fh(hours)} h: puedes faltar <strong>{fh(calcAbsenceLimit(hours, block, percent, "hours"))} h</strong>.</p>
                    ) : (
                      <>
                        <p>El {pctLabel} % de {fh(hours)} h son {fh((hours * percent) / 100)} h; en clases de {fh(block)} h, puedes faltar <strong>{calcAbsenceLimit(hours, block, percent)} {plural(calcAbsenceLimit(hours, block, percent), "vez", "veces")}</strong>.</p>
                        <p className="text-muted-foreground">Se redondea hacia abajo. Con {calcAbsenceLimit(hours, block, percent) + 1} faltas pierdes la materia.</p>
                      </>
                    )
                  ) : (
                    <p className="text-muted-foreground">Completa {isGlobalScope ? "las horas por clase y un porcentaje entre 1 y 100." : "las horas de clase del semestre, las horas por clase y un porcentaje entre 1 y 100."}</p>
                  )}
                </div>
              </div>
            )}

            {draftMode === "manual" && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="max-absences">{inHours ? "Máximo de horas que puedes faltar" : isGlobalScope ? "Máximo de faltas por materia" : "Máximo de faltas"}</Label>
                  <Input id="max-absences" inputMode="decimal" placeholder={inHours ? "Ej: 9,6" : "Ej: 4"} value={draftMax} onChange={(e) => setDraftMax(e.target.value)} className="num h-11 text-base" />
                  <p className="text-sm text-muted-foreground">
                    {maxOk ? (inHours ? "Si pasas de ese tiempo, pierdes la materia." : `Con ${max + 1} faltas pierdes la materia.`) : inHours ? "Escribe un número de horas (0 o más)." : "Escribe un número entero (0 o más)."}
                  </p>
                </div>
                {inHours && (
                  <div className="space-y-1.5">
                    <Label htmlFor="block-hours-m">Horas por clase (si no dices otra cosa)</Label>
                    <Input id="block-hours-m" inputMode="decimal" placeholder="Ej: 2" value={draftBlock} onChange={(e) => setDraftBlock(e.target.value)} className="num h-11 text-base" />
                  </div>
                )}
              </div>
            )}

            {draftMode === "none" && (
              <p className="rounded-lg border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                Solo anotarás tus faltas, sin máximo ni avisos. Puedes cambiarlo cuando quieras.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={saveRule} className="h-11 w-full" disabled={!canSave}>Guardar regla</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
