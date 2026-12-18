"use client"

import { useEffect, useId, useRef, useState } from "react"
import { AlertTriangle, BookOpen, CalendarDays, Calculator, Check, ChevronDown, CircleAlert, CircleDashed, Clock, EyeOff, Hash, Pencil, PenLine, Plus, SlidersHorizontal, Trash2 } from "lucide-react"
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
import { cn, fmtDate, reveal, revealFromUrl } from "@/lib/utils"
import { useSettings } from "@/lib/settings"
import { useSheetBack } from "@/lib/use-sheet-back"
import { useToast } from "@/components/toast"
import { Fab } from "@/components/fab"
import { SubjectPicker } from "@/components/subject-picker"
import { FieldGroup, FieldRow, BARE } from "@/components/ui/field-group"
import { ColorDot, MateriasVisibles, QUIET } from "@/components/materias-opciones"
import { useWide } from "@/lib/use-wide"
import {
  todayIndex,
  type Subject, type Absence, type ClassSession, type SubjectConfig, type AbsenceMode, type AbsenceUnit,
  GLOBAL_CONFIG_KEY, generalRule, hasOwnRule, absenceStatus, calcAbsenceLimit, fmtHours as fh, getSubject, minutesToLabel, DEFAULT_PERCENT, DEFAULT_BLOCK_HOURS,
  activeSemester, enVacaciones, semestersFromConfigs,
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
  /** Abre Mis materias; con una materia, su ficha */
  onGoMaterias: (subjectId?: string) => void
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
  if (mode === "manual") return rule?.maxAbsences !== undefined ? `máximo ${fh(rule.maxAbsences)} ${hours ? "h" : plural(rule.maxAbsences, "falta", "faltas")}` : "máximo fijo, sin escribir todavía"
  const pct = rule?.percent ?? DEFAULT_PERCENT
  return hours
    ? `el ${pct} % de las horas de clase, contado en horas`
    : `el ${pct} % de las horas de clase, en clases de ${fh(rule?.blockHours ?? rule?.weeklyHours ?? DEFAULT_BLOCK_HOURS)} h`
}

type Tone = "bad" | "warn" | "ok" | "none"
const TONE: Record<Tone, { icon?: React.ComponentType<{ className?: string }>; text: string }> = {
  bad: { icon: CircleAlert, text: "font-medium text-destructive" },
  warn: { icon: AlertTriangle, text: "font-medium text-warning" },
  ok: { text: "text-muted-foreground" },
  none: { text: "text-muted-foreground" },
}

export function FaltasTab({ subjects, absences, classes, setAbsences, subjectConfigs, setSubjectConfigs, hiddenSubjects, onToggleHidden, onGoMaterias }: Props) {
  const wide = useWide()
  const cols = useWide(1280) ? 3 : 2 // PC grande: tres columnas de tarjetas
  const toast = useToast()
  // «Anotar falta»: desde el botón flotante (eliges la materia) o desde una materia
  const [sheet, setSheet] = useState({ open: false, subjectId: "", fixed: false })
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const { settings } = useSettings()
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => {
    setNow(new Date())
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  // Diálogo de límite: "global" (la regla de todas) o el id de una materia (sus horas y, si quiere, una regla propia)
  const [dialog, setDialog] = useState<{ open: boolean; scope: string }>({ open: false, scope: "global" })
  const [draftCustom, setDraftCustom] = useState(false)
  const [draftMode, setDraftMode] = useState<AbsenceMode>("calc")
  const [draftUnit, setDraftUnit] = useState<AbsenceUnit>("classes")
  const [draftHours, setDraftHours] = useState("")
  const [draftBlock, setDraftBlock] = useState(String(DEFAULT_BLOCK_HOURS))
  const [draftPercent, setDraftPercent] = useState(String(DEFAULT_PERCENT))
  const [draftMax, setDraftMax] = useState("")
  const [justMax, setJustMax] = useState(false) // el diálogo de una materia solo pide su máximo
  // Diálogo para escribir de una vez el máximo (u horas de clase) de todas las materias que no lo tienen
  const [bulk, setBulk] = useState<Record<string, { h: string; b: string; m: string }> | null>(null)
  const [ruleInit, setRuleInit] = useState("")
  // «Atrás» en el celular cierra estas ventanas (si tienen cambios, primero pregunta)
  useSheetBack(dialog.open, () => setDialog((d) => ({ ...d, open: false })))
  useSheetBack(bulk !== null, () => setBulk(null))

  const globalCfg = subjectConfigs[GLOBAL_CONFIG_KEY]
  const globalBlock = globalCfg?.blockHours ?? globalCfg?.weeklyHours ?? DEFAULT_BLOCK_HOURS
  const isGlobalScope = dialog.scope === "global"
  // la regla de la que parte cada materia cuando no tiene una propia
  const baseOf = (id: string) => generalRule(subjects.find((s) => s.id === id), subjectConfigs)
  const scopeBase = baseOf(dialog.scope)
  // máximo a mano y sin uno general: cada materia escribe el suyo (así empieza quien no ha configurado nada)
  const startRule = generalRule(undefined, subjectConfigs)
  const byMax = startRule?.mode === "manual" && startRule.maxAbsences === undefined
  const uid = useId()

  const toggleExpanded = (id: string) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))

  // El orden se fija al abrir Faltas: así una materia no salta de lugar mientras le anotas faltas
  const [rank] = useState(() => Object.fromEntries(subjects.map((s) => {
    const st = absenceStatus(subjectConfigs[s.id], generalRule(s, subjectConfigs), absences.filter((a) => a.subjectId === s.id))
    return [s.id, st.cancelled ? 0 : st.atRisk ? 1 : st.limit !== null ? 2 : 3]
  })))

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
  function saveSheet(a: Omit<Absence, "id">) {
    const subject = subjects.find((s) => s.id === a.subjectId)
    if (!subject) return
    addAbsence(subject, a)
    setSheet((x) => ({ ...x, open: false }))
    if (hiddenSubjects.includes(subject.id)) onToggleHidden(subject.id)
    if (!expanded[subject.id]) { setExpanded((prev) => ({ ...prev, [subject.id]: true })); reveal(subject.id) }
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
      // sin regla general guardada se deja escrita la que se estaba usando: si no, configurar una materia cambiaría las demás
      return { ...(startRule && !globalCfg ? { [GLOBAL_CONFIG_KEY]: startRule } : {}), ...prev, [id]: next }
    })

  function openRule(scope: string) {
    const own = scope === "global" ? startRule : subjectConfigs[scope]
    const ask = scope !== "global" && !hasOwnRule(own) && byMax && !subjects.find((s) => s.id === scope)?.extra
    const custom = ask || (scope !== "global" && hasOwnRule(own))
    const rule = scope === "global" || (custom && !ask) ? own : baseOf(scope) // sin regla propia, se parte de la general
    setDialog({ open: true, scope })
    setJustMax(ask)
    setDraftCustom(custom)
    setDraftMode(rule?.mode ?? "calc")
    setDraftUnit(rule?.unit ?? "classes")
    setDraftPercent(String(rule?.percent ?? DEFAULT_PERCENT))
    setDraftMax(rule?.maxAbsences !== undefined ? String(rule.maxAbsences) : "")
    const subj = scope === "global" ? undefined : subjectConfigs[scope]
    const b = String(subj?.blockHours ?? subj?.weeklyHours ?? rule?.blockHours ?? rule?.weeklyHours ?? DEFAULT_BLOCK_HOURS)
    const h = subj?.directHours ? String(subj.directHours) : ""
    setDraftBlock(b)
    setDraftHours(h)
    setRuleInit(JSON.stringify([custom, rule?.mode ?? "calc", rule?.unit ?? "classes", h, b, String(rule?.percent ?? DEFAULT_PERCENT), rule?.maxAbsences !== undefined ? String(rule.maxAbsences) : ""]))
  }
  const ruleDirty = dialog.open && JSON.stringify([draftCustom, draftMode, draftUnit, draftHours, draftBlock, draftPercent, draftMax]) !== ruleInit

  // Lo que vale en el diálogo: la regla propia que se está editando, o la general si la materia usa esa
  const usesGeneral = !isGlobalScope && !draftCustom
  const effMode: AbsenceMode = usesGeneral ? (scopeBase?.mode ?? "calc") : draftMode
  const effUnit: AbsenceUnit = effMode === "none" ? "classes" : usesGeneral ? (scopeBase?.unit ?? "classes") : draftUnit
  const hours = num(draftHours), block = num(draftBlock), percent = num(draftPercent), max = num(draftMax)
  const effPercent = usesGeneral ? (globalCfg?.percent || DEFAULT_PERCENT) : percent
  const percentOk = effPercent > 0 && effPercent <= 100
  const inHours = effUnit === "hours"
  const calcOk = block > 0 && percentOk && (isGlobalScope || hours > 0)
  const maxOk = Number.isFinite(max) && max >= 0 && (draftUnit === "hours" || Number.isInteger(max))
  const canSave = usesGeneral
    ? effMode === "none" || (block > 0 && (draftHours.trim() === "" || hours > 0))
    : draftMode === "none" || (draftMode === "calc" ? calcOk : maxOk)

  function saveRule() {
    if (!canSave) return
    if (isGlobalScope) {
      const rule: SubjectConfig =
        draftMode === "calc" ? { mode: "calc", unit: draftUnit, percent, blockHours: block }
        : draftMode === "manual" ? { mode: "manual", unit: draftUnit, maxAbsences: max, ...(block > 0 ? { blockHours: block } : {}) }
        : { mode: "none" }
      setSubjectConfigs((prev) => ({ ...prev, [GLOBAL_CONFIG_KEY]: rule }))
    } else if (usesGeneral) {
      // con la regla general solo se guardan sus horas (y las horas por clase si no son las de siempre)
      patchConfig(dialog.scope, {
        custom: undefined, mode: undefined, unit: undefined, percent: undefined, maxAbsences: undefined,
        directHours: hours > 0 ? hours : undefined,
        blockHours: block > 0 && block !== globalBlock ? block : undefined, weeklyHours: undefined,
      })
    } else {
      patchConfig(dialog.scope, {
        custom: true, mode: draftMode, unit: draftMode === "none" ? undefined : draftUnit,
        percent: draftMode === "calc" ? percent : undefined, maxAbsences: draftMode === "manual" ? max : undefined,
        ...(draftMode === "calc" ? { directHours: hours } : {}),
        ...(draftMode !== "none" && block > 0 ? { blockHours: block, weeklyHours: undefined } : {}),
      })
    }
    setDialog((d) => ({ ...d, open: false }))
  }

  if (subjects.length === 0) {
    return (
      <section className="rounded-xl border bg-card px-6 py-12 text-center">
        <h2 className="text-xl font-semibold">Aún no tienes materias</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Crea tus materias para llevar tus faltas y saber cuántas te quedan en cada una.
        </p>
        <Button onClick={() => onGoMaterias()} className="mt-6 h-12 px-5 text-base"><Plus className="size-5" />Crear mis materias</Button>
      </section>
    )
  }

  // lo perdido o en riesgo primero, las actividades al final
  const visible = subjects.filter((s) => !hiddenSubjects.includes(s.id)).sort((a, b) => Number(!!a.extra) - Number(!!b.extra) || (rank[a.id] ?? 3) - (rank[b.id] ?? 3))
  const hiddenList = subjects.filter((s) => hiddenSubjects.includes(s.id))
  function hide(s: Subject) {
    onToggleHidden(s.id)
    toast(`${s.name} ya no se ve en Faltas.`, () => onToggleHidden(s.id))
  }
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const listOf = (id: string) => absences.filter((a) => a.subjectId === id)
  const statusOf = (s: Subject) => absenceStatus(subjectConfigs[s.id], generalRule(s, subjectConfigs), listOf(s.id))

  // Resumen de todas las materias: una frase y, si falta algo, qué hacer
  const sts = visible.map(statusOf)
  const lostN = sts.filter((st) => st.cancelled).length
  const riskN = sts.filter((st) => st.atRisk).length
  const unset = visible.filter((_, i) => sts[i].needsHours || (sts[i].mode === "manual" && sts[i].limit === null))
  // Todo lo que hay que saber, en un título y una línea; si aún no hay ningún límite, lo primero es ponerlo
  const setup = unset.length > 0 && !sts.some((st) => st.limit !== null)
  const head = setup ? "¿Cuántas faltas puedes tener?"
    : lostN ? `${lostN} ${plural(lostN, "materia perdida", "materias perdidas")}`
    : riskN ? `${riskN} ${plural(riskN, "materia", "materias")} en riesgo`
    : sts.some((st) => st.limit !== null) ? "Vas bien con tus faltas" : "Tus faltas"
  const visibleAbs = absences.filter((a) => visible.some((s) => s.id === a.subjectId)).length

  function openBulk() {
    setBulk(Object.fromEntries(unset.map((s) => {
      const c = subjectConfigs[s.id]
      return [s.id, { h: "", b: String(c?.blockHours ?? c?.weeklyHours ?? globalBlock), m: "" }]
    })))
  }
  function saveBulk() {
    if (!bulk) return
    let n = 0
    for (const [id, v] of Object.entries(bulk)) {
      const h = num(v.h), b = num(v.b), m = num(v.m)
      if (byMax) {
        if (!Number.isInteger(m) || m < 0) continue
        n++
        patchConfig(id, { custom: true, mode: "manual", unit: "classes", maxAbsences: m })
        continue
      }
      if (!(h > 0)) continue
      n++
      patchConfig(id, { directHours: h, ...(b > 0 && b !== globalBlock ? { blockHours: b, weeklyHours: undefined } : {}) })
    }
    setBulk(null)
    if (n) toast(n === 1 ? "Listo: ya se sabe el límite de 1 materia." : `Listo: ya se sabe el límite de ${n} materias.`)
  }

  // Hoy: tus clases, qué pasaría si faltaras a cada una y un botón para anotar (o quitar) la falta
  type Level = "free" | "last" | "block" | "unknown"
  const nowMin = now ? now.getHours() * 60 + now.getMinutes() : 0
  const todayStr = now ? ymd(now) : ""
  const todayIdx = now ? todayIndex(now) : -1 // 0 = lunes … 6 = domingo
  // en vacaciones (fuera de las fechas del semestre) hoy no hay clases que marcar
  const todayAll = todayIdx >= 0 && !enVacaciones(activeSemester(semestersFromConfigs(subjectConfigs)), todayStr)
    ? classes.filter((c) => c.day === todayIdx && visible.some((s) => s.id === c.subjectId)).sort((x, y) => x.startTime - y.startTime)
    : []
  const seen: Record<string, number> = {}
  const items = todayAll.map((c) => {
    const subject = getSubject(subjects, c.subjectId)!
    const list = listOf(subject.id)
    // la k-ésima clase de esa materia hoy cuenta como anotada si ya hay k+1 faltas de hoy (dos bloques el mismo día = dos faltas)
    const k = (seen[subject.id] = (seen[subject.id] ?? -1) + 1)
    const marked = k < list.filter((a) => a.date === todayStr).length
    const st = absenceStatus(subjectConfigs[subject.id], generalRule(subject, subjectConfigs), list)
    const cost = st.unit === "hours" ? (c.endTime - c.startTime) / 60 : 1 // lo que costaría esta falta
    let level: Level = "unknown"
    if (!st.needsHours && st.remaining !== null) {
      const after = Math.round((st.remaining - cost) * 100) / 100
      level = after < 0 ? "block" : after === 0 ? "last" : "free"
    }
    return { cls: c, subject, level, marked, past: c.endTime <= nowMin, unit: st.unit }
  })

  // un solo aviso: la clase de hoy que menos aguanta otra falta
  const pend = items.filter((i) => !i.marked && !i.past)
  const alert = pend.find((i) => i.level === "block") ?? pend.find((i) => i.level === "last")

  function markToday(i: (typeof items)[number]) {
    const hours = i.unit === "hours" ? Math.round(((i.cls.endTime - i.cls.startTime) / 60) * 100) / 100 : undefined
    addAbsence(i.subject, { subjectId: i.subject.id, date: todayStr, ...(hours ? { hours } : {}) })
  }
  /** Tocar «Anotada» la quita (la última de hoy en esa materia), con Deshacer. */
  function unmarkToday(i: (typeof items)[number]) {
    const last = listOf(i.subject.id).filter((a) => a.date === todayStr).at(-1)
    if (last) removeAbsence(last)
  }

  const renderCard = (subject: Subject, where: "m" | "d") => {
    const config = subjectConfigs[subject.id]
    const list = listOf(subject.id).sort((a, b) => b.date.localeCompare(a.date)) // la más reciente primero
    const count = list.length
    const st = absenceStatus(config, generalRule(subject, subjectConfigs), list)
    const { limit, remaining, used, unit, block, cancelled, atRisk } = st
    const hoursUnit = unit === "hours"
    const u = (n: number) => (hoursUnit ? `${fh(n)} h` : fh(n))
    const isExpanded = expanded[subject.id] ?? false
    const rule = st.custom ? config : generalRule(subject, subjectConfigs)
    const pct = rule?.percent || DEFAULT_PERCENT
    const hd = config?.directHours
    const bodyId = `faltas-${where}-${subject.id}`

    // Debajo del nombre, lo que llevas; a la derecha, lo que importa: cuánto te queda. Ícono y color, solo si algo va mal.
    const tone: Tone = limit === null || remaining === null ? "none" : cancelled ? "bad" : atRisk ? "warn" : "ok"
    const status = limit === null ? `${count === 0 ? "Sin faltas" : `${count} ${plural(count, "falta", "faltas")}`}${st.mode === "none" ? "" : " · sin límite aún"}`
      : `${tone === "bad" ? "Perdida · " : tone === "warn" ? "En riesgo · " : ""}${fh(used)} de ${u(limit)}${hoursUnit ? "" : ` ${plural(limit, "falta", "faltas")}`}`
    const t = TONE[tone]

    // de dónde sale el máximo, en una frase
    const explain =
      st.mode === "calc" && limit !== null && hd
        ? hoursUnit
          ? `Puedes faltar ${fh(limit)} h: el ${fh(pct)} % de ${fh(hd)} h de clase.`
          : `Puedes faltar ${limit} ${plural(limit, "vez", "veces")}: el ${fh(pct)} % de ${fh(hd)} h de clase, en clases de ${fh(block)} h.`
        : st.mode === "manual" && limit !== null
          ? `Puedes faltar hasta ${u(limit)}${hoursUnit ? "" : ` ${plural(limit, "vez", "veces")}`}.`
          : ""
    const marks = !hoursUnit && limit !== null && limit > 0 && Math.max(limit, count) <= 30 ? Math.max(limit, count) : 0

    return (
      <div key={subject.id} className="bg-card sm:overflow-hidden sm:rounded-xl sm:border sm:shadow-[var(--card-shadow)]">
        {/* Desde tablet, todas las tarjetas cerradas miden lo mismo (como en Notas): nombre de hasta dos líneas y estado en una. */}
        <h3>
          <button
            type="button"
            onClick={() => toggleExpanded(subject.id)}
            aria-expanded={isExpanded}
            aria-controls={bodyId}
            data-ver={subject.id}
            className="lift flex w-full flex-col gap-2 px-4 py-3.5 text-left"
          >
            {/* Arriba la materia; abajo cómo vas, en palabras, y una barra de lo usado. Color e ícono solo si algo va mal. */}
            <span className="flex w-full items-start gap-3">
              <span aria-hidden className="mt-1.5 size-3 shrink-0 rounded-full" style={{ background: subject.border }} />
              <span className="line-clamp-2 min-w-0 flex-1 font-semibold leading-snug hyphens-none sm:min-h-[2.75em]">{subject.name}</span>
              <ChevronDown aria-hidden className={cn("mt-0.5 size-5 shrink-0 text-muted-foreground transition-transform duration-200", isExpanded && "rotate-180")} />
            </span>
            <span className="flex w-full items-baseline gap-3 pl-6 text-sm">
              <span className={cn("min-w-0 flex-1 truncate", t.text)}>{t.icon && <t.icon aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />}{status}</span>
              {remaining !== null && !cancelled && (
                <span className={cn("shrink-0", tone === "warn" ? "font-medium text-warning" : "text-muted-foreground")}>
                  {remaining === 1 ? "Queda" : "Quedan"} <span className="num text-base font-semibold text-foreground">{u(remaining)}</span>
                </span>
              )}
            </span>
            {limit !== null && limit > 0 && (
              <span aria-hidden className="ml-6 block h-1.5 w-[calc(100%-1.5rem)] overflow-hidden rounded-full bg-foreground/10">
                <span className={cn("block h-full rounded-full transition-[width] duration-300", cancelled ? "bg-destructive" : atRisk ? "bg-warning" : "bg-brand")}
                  style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
              </span>
            )}
          </button>
        </h3>

        {/* Cuerpo plegable; cerrado no recibe foco (inert). Solo lo del día a día: anotar y ver las faltas. */}
        <div id={bodyId} inert={!isExpanded} className={cn("grid transition-[grid-template-rows] duration-200 ease-out-soft", isExpanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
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

              {st.mode === "manual" && limit === null && (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 py-2 pr-2 pl-3">
                  <p className="text-sm">¿Cuántas faltas puedes tener?</p>
                  <Button size="sm" variant="outline" onClick={() => openRule(subject.id)} className="h-11 shrink-0 px-4">Poner máximo</Button>
                </div>
              )}
              {/* Sin horas no hay límite: un solo paso, en su ventana */}
              {st.needsHours && (
                <div className="flex flex-col gap-3 rounded-lg bg-muted/60 p-3">
                  <p className="text-sm">Escribe sus horas de clase del semestre para saber cuántas faltas puedes tener.</p>
                  <Button size="sm" variant="outline" onClick={() => openRule(subject.id)} className="h-11 self-start px-4">Escribir horas</Button>
                </div>
              )}

              <Button variant="outline" className="h-11 w-full" onClick={() => setSheet({ open: true, subjectId: subject.id, fixed: true })}>
                <Plus className="size-4" />Anotar falta
              </Button>

              {/* Faltas anotadas, la más reciente primero */}
              {count > 0 ? (
                <div>
                  <h4 className="text-sm font-semibold">Faltas anotadas <span className="num font-normal text-muted-foreground">({count})</span></h4>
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

              {/* Lo que casi no se toca, al final y discreto */}
              <div className="-mx-1 flex flex-wrap items-center gap-x-2 border-t pt-2 text-sm text-muted-foreground">
                <button type="button" onClick={() => openRule(subject.id)} className="inline-flex h-11 items-center gap-2 rounded-lg px-1 transition hover:text-foreground">
                  <SlidersHorizontal aria-hidden className="size-4" />{st.custom ? "Límite (regla propia)" : "Ajustar límite"}
                </button>
                <button type="button" onClick={() => onGoMaterias(subject.id)} className="inline-flex h-11 items-center gap-2 rounded-lg px-1 transition hover:text-foreground">
                  <Pencil aria-hidden className="size-4" />Editar
                </button>
                <button type="button" onClick={() => hide(subject)} className="ml-auto inline-flex h-11 items-center gap-2 rounded-lg px-1 transition hover:text-foreground">
                  <EyeOff aria-hidden className="size-4" />Ocultar aquí
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const scopeSubject = subjects.find((s) => s.id === dialog.scope)
  const scopeName = scopeSubject?.name
  const pctLabel = fh(percentOk ? effPercent : DEFAULT_PERCENT)
  const preview = effMode === "calc" && block > 0 && percentOk && (isGlobalScope || hours > 0)
    ? calcAbsenceLimit(isGlobalScope ? 64 : hours, block, effPercent, effUnit) : null
  const times = (n: number) => (inHours ? `${fh(n)} h` : `${n} ${plural(n, "vez", "veces")}`)

  return (
    <div className="space-y-6">
      {/* 1. Cómo vas en todas: solo texto, es lo primero que se lee */}
      <section>
        <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-balance">
          {!setup && lostN > 0 && <CircleAlert aria-hidden className="size-6 shrink-0 text-destructive" />}
          {!setup && !lostN && riskN > 0 && <AlertTriangle aria-hidden className="size-6 shrink-0 text-warning" />}
          {head}
        </h2>
        <p className="mt-1 text-muted-foreground">
          {setup ? (byMax ? "Escríbelo una vez y verás cuántas te quedan en cada materia." : "Escribe las horas de clase de cada materia y verás cuántas te quedan.")
            : [lostN > 0 && riskN > 0 && `${riskN} más en riesgo`, visibleAbs === 0 ? "Sin faltas anotadas" : `${visibleAbs} ${plural(visibleAbs, "falta anotada", "faltas anotadas")} en total`].filter(Boolean).join(" · ")}
        </p>
        {setup && <Button onClick={openBulk} className="mt-4 h-11 px-5 max-sm:w-full">{byMax ? "Poner mis máximos" : "Escribir horas de clase"}</Button>}
      </section>

      {/* 2. Hoy: un toque en la clase a la que faltaste la anota; otro la quita */}
      {now && items.length > 0 && (
        <section aria-labelledby={`${uid}-hoy`}>
          <h3 id={`${uid}-hoy`} className="text-sm"><span className="font-medium">¿Faltaste hoy?</span> <span className="text-muted-foreground">Toca la clase.</span></h3>
          <div className="mt-2 grid grid-cols-2 gap-2 tight:grid-cols-1 sm:flex sm:flex-wrap">
            {items.map((i) => (
              <button key={i.cls.id} type="button" aria-pressed={i.marked} onClick={() => (i.marked ? unmarkToday(i) : markToday(i))}
                aria-label={i.marked ? `Quitar la falta de hoy en ${i.subject.name}` : `Falté hoy a ${i.subject.name}, ${label(i.cls.startTime)}`}
                className={cn("flex h-11 max-w-full items-center gap-2 rounded-lg border px-3 text-sm transition-colors sm:max-w-64",
                  i.marked ? "border-transparent bg-foreground font-medium text-background" : "border-input hover:bg-foreground/5")}>
                {i.marked ? <Check aria-hidden className="size-4 shrink-0" /> : <ColorDot s={i.subject} />}
                <span className="min-w-0 truncate text-left">{i.subject.name}</span>
                {seen[i.subject.id] > 0 && <span className="num shrink-0 text-xs">{label(i.cls.startTime)}</span>}
              </button>
            ))}
          </div>
          {alert && (
            <p className={cn("mt-2 flex items-start gap-2 text-sm font-medium", alert.level === "block" ? "text-destructive" : "text-warning")}>
              <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />{alert.level === "block" ? `Si faltas a ${alert.subject.name}, la pierdes.` : `En ${alert.subject.name} solo puedes faltar una vez más.`}
            </p>
          )}
        </section>
      )}

      {/* 3. Cada materia. Móvil: una lista. PC: dos columnas independientes (izquierda, derecha, izquierda…) */}
      {wide !== true && <div className="stagger rows sm:hidden">{visible.map((s) => renderCard(s, "m"))}</div>}
      {/* desde 1280 px, tres columnas: el ancho se usa en vez de dejar espacio vacío */}
      {wide !== false && <div className={cn("hidden gap-4 sm:grid sm:items-start", cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {Array.from({ length: cols }, (_, c) => <div key={c} className="stagger space-y-4">{visible.filter((_, i) => i % cols === c).map((s) => renderCard(s, "d"))}</div>)}
      </div>}

      {/* 4. Lo que casi no se toca: solo texto, al final */}
      <div className="flex flex-col items-center sm:flex-row sm:justify-center sm:gap-x-4 sm:*:mx-0!">
        {!setup && unset.length > 0 && <button type="button" onClick={openBulk} className={QUIET}><CircleDashed aria-hidden className="size-4" />Poner el límite de {unset.length} {plural(unset.length, "materia", "materias")}</button>}
        <button type="button" onClick={() => openRule("global")} className={QUIET}><SlidersHorizontal aria-hidden className="size-4" />Regla para todas</button>
        <MateriasVisibles where="Faltas" subjects={subjects} hidden={hiddenSubjects} onToggle={onToggleHidden} note="Apaga las que no quieras ver aquí. Sus faltas siguen guardadas." />
      </div>

      <Fab label="Anotar falta" onClick={() => setSheet({ open: true, subjectId: visible.length === 1 ? visible[0].id : "", fixed: false })} />
      <AbsenceSheet
        open={sheet.open}
        subjects={[...visible, ...hiddenList]}
        subjectId={sheet.subjectId}
        fixed={sheet.fixed}
        onSubject={(id) => setSheet((x) => ({ ...x, subjectId: id }))}
        unitOf={(id) => { const st = absenceStatus(subjectConfigs[id], baseOf(id), listOf(id)); return { unit: st.unit, block: st.block } }}
        onClose={() => setSheet((x) => ({ ...x, open: false }))}
        onSave={saveSheet}
      />

      {/* Diálogo: el máximo (u horas de clase) de todas las materias que no lo tienen, de una vez */}
      <Dialog open={bulk !== null} dirty={!!bulk && Object.values(bulk).some((v) => (v.h + v.m).trim() !== "")} onOpenChange={(o) => { if (!o) setBulk(null) }}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{byMax ? "Máximo de faltas" : "Horas de clase"}</DialogTitle>
            <DialogDescription>
              {byMax ? "Cuántas veces puedes faltar a cada materia. Deja vacías las que no sepas."
                : "Búscalas en el programa de cada materia (a veces dice «horas de trabajo directo» o HD). Puedes dejar alguna vacía y completarla después."}
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y">
            {bulk && byMax && unset.filter((s) => bulk[s.id]).map((s) => (
              <li key={s.id} className="flex min-h-15 items-center gap-3 py-2">
                <Label htmlFor={`${uid}-bm-${s.id}`} className="min-w-0 flex-1 text-base leading-snug font-medium"><ColorDot s={s} /><span className="min-w-0">{s.name}</span></Label>
                <Input id={`${uid}-bm-${s.id}`} inputMode="numeric" placeholder="Ej.: 4" aria-label={`Máximo de faltas en ${s.name}`} value={bulk[s.id].m}
                  onChange={(e) => setBulk((b) => b && { ...b, [s.id]: { ...b[s.id], m: e.target.value.replace(/\D/g, "").slice(0, 3) } })} className="num h-11 w-24 text-center text-base" />
              </li>
            ))}
            {bulk && !byMax && unset.filter((s) => bulk[s.id]).map((s) => (
              <li key={s.id} className="space-y-2 py-3">
                <p className="flex items-start gap-2 font-medium leading-snug">
                  <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: s.border }} />{s.name}
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor={`${uid}-bh-${s.id}`} className="text-sm font-normal text-muted-foreground">Horas del semestre</Label>
                    <Input id={`${uid}-bh-${s.id}`} inputMode="decimal" placeholder="Ej.: 64" value={bulk[s.id].h}
                      onChange={(e) => setBulk((b) => b && { ...b, [s.id]: { ...b[s.id], h: e.target.value } })} className="num h-11 text-base" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`${uid}-bb-${s.id}`} className="text-sm font-normal text-muted-foreground">Horas por clase</Label>
                    <Input id={`${uid}-bb-${s.id}`} inputMode="decimal" value={bulk[s.id].b}
                      onChange={(e) => setBulk((b) => b && { ...b, [s.id]: { ...b[s.id], b: e.target.value } })} className="num h-11 text-base" />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button onClick={saveBulk} className="h-11 w-full">Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo: regla general, o el límite de una materia (sus horas y, si quiere, una regla propia) */}
      <Dialog open={dialog.open} dirty={ruleDirty} onOpenChange={(o) => setDialog((d) => ({ ...d, open: o }))}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>{isGlobalScope ? "Regla de faltas" : "Límite de faltas"}</DialogTitle>
            <DialogDescription>
              {isGlobalScope ? "Vale para todas las materias, menos las que tengan una regla propia." : scopeName}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-5 py-2">
            {/* Materia: primero sus datos; la regla general ya viene puesta */}
            {!isGlobalScope && (effMode === "calc" || inHours) && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 items-end gap-3">
                  {effMode === "calc" && (
                    <div className="space-y-1.5">
                      <Label htmlFor={`${uid}-hd`}>Horas de clase del semestre</Label>
                      <Input id={`${uid}-hd`} inputMode="decimal" placeholder="Ej.: 64" value={draftHours} onChange={(e) => setDraftHours(e.target.value)} className="num h-11 text-base" />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor={`${uid}-blk`}>Horas por clase</Label>
                    <Input id={`${uid}-blk`} inputMode="decimal" placeholder="Ej.: 2" value={draftBlock} onChange={(e) => setDraftBlock(e.target.value)} className="num h-11 text-base" />
                  </div>
                </div>
                {effMode === "calc" && <p className="text-sm text-muted-foreground">Están en el programa de la materia, a veces como «horas de trabajo directo» (HD).</p>}
              </div>
            )}

            {!isGlobalScope && !justMax && (
              <div className="space-y-1.5">
                <Label id={`${uid}-which`}>Qué regla usa</Label>
                <div role="radiogroup" aria-labelledby={`${uid}-which`} className="grid gap-2">
                  {([[false, scopeSubject?.extra ? "Sin límite" : "La general", describeRule(scopeBase)], [true, "Una propia", "Solo para esta materia (otro porcentaje o un máximo fijo)"]] as const).map(([v, title, desc]) => (
                    <button key={title} type="button" role="radio" aria-checked={draftCustom === v} onClick={() => setDraftCustom(v)}
                      className={cn("flex min-h-12 items-start gap-3 rounded-lg border p-3 text-left transition", draftCustom === v ? "border-brand bg-brand/[0.06]" : "hover:bg-foreground/[0.03]")}>
                      <span aria-hidden className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2", draftCustom === v ? "border-brand" : "border-input")}>
                        {draftCustom === v && <span className="size-2.5 rounded-full bg-brand" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-medium">{title}</span>
                        <span className="block text-sm text-muted-foreground first-letter:uppercase">{desc}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(isGlobalScope || draftCustom) && (
              <>
                {!justMax && <div role="radiogroup" aria-label="Cómo se fija el máximo de faltas" className="grid gap-2">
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
                </div>}

                {/* Contar en clases enteras o en horas */}
                {draftMode !== "none" && !justMax && (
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
                  <div className="grid grid-cols-2 items-end gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${uid}-pct`}>Porcentaje que puedes faltar</Label>
                      <Input id={`${uid}-pct`} inputMode="decimal" value={draftPercent} onChange={(e) => setDraftPercent(e.target.value)} className="num h-11 text-base" />
                    </div>
                    {isGlobalScope && (
                      <div className="space-y-1.5">
                        <Label htmlFor={`${uid}-gblk`}>Horas por clase</Label>
                        <Input id={`${uid}-gblk`} inputMode="decimal" placeholder="Ej.: 2" value={draftBlock} onChange={(e) => setDraftBlock(e.target.value)} className="num h-11 text-base" />
                      </div>
                    )}
                  </div>
                )}

                {draftMode === "manual" && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${uid}-max`}>{inHours ? "Máximo de horas que puedes faltar" : isGlobalScope ? "Máximo de faltas por materia" : "Máximo de faltas"}</Label>
                      <Input id={`${uid}-max`} inputMode="decimal" placeholder={inHours ? "Ej.: 9,6" : "Ej.: 4"} value={draftMax} onChange={(e) => setDraftMax(e.target.value)} className="num h-11 text-base" />
                      <p className="text-sm text-muted-foreground">
                        {maxOk ? (inHours ? "Si pasas de ese tiempo, pierdes la materia." : `Con ${max + 1} faltas pierdes la materia.`) : inHours ? "Escribe un número de horas (0 o más)." : "Escribe un número entero (0 o más)."}
                      </p>
                    </div>
                    {inHours && isGlobalScope && (
                      <div className="space-y-1.5">
                        <Label htmlFor={`${uid}-mblk`}>Horas por clase (si no dices otra cosa)</Label>
                        <Input id={`${uid}-mblk`} inputMode="decimal" placeholder="Ej.: 2" value={draftBlock} onChange={(e) => setDraftBlock(e.target.value)} className="num h-11 text-base" />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {justMax && (
              <button type="button" onClick={() => setJustMax(false)} className="-my-2 flex min-h-11 items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground">
                <SlidersHorizontal aria-hidden className="size-4" />Otras formas de contar
              </button>
            )}

            {/* El resultado, en una frase */}
            {effMode === "calc" && (
              <div className="space-y-1 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
                {preview !== null ? (
                  isGlobalScope ? (
                    <p>Ejemplo: con 64 h de clase puedes faltar <strong>{times(preview)}</strong>. En cada materia solo escribes sus horas de clase.</p>
                  ) : (
                    <>
                      <p>Puedes faltar <strong>{times(preview)}</strong>: el {pctLabel} % de {fh(hours)} h de clase{inHours ? "" : `, en clases de ${fh(block)} h`}.</p>
                      {!inHours && <p className="text-muted-foreground">Con {preview + 1} faltas pierdes la materia.</p>}
                    </>
                  )
                ) : (
                  <p className="text-muted-foreground">{isGlobalScope ? "Completa las horas por clase y un porcentaje entre 1 y 100." : "Escribe las horas de clase para ver cuántas veces puedes faltar."}</p>
                )}
              </div>
            )}
            {effMode === "none" && (
              <p className="rounded-lg border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                Solo anotarás tus faltas, sin máximo ni avisos. Puedes cambiarlo cuando quieras.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button onClick={saveRule} className="h-11 w-full" disabled={!canSave}>Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** «Anotar falta»: la materia, el día (hoy, si no eliges otro) y, si la materia cuenta en horas, cuántas. */
function AbsenceSheet({ open, subjects, subjectId, fixed, onSubject, unitOf, onClose, onSave }: {
  open: boolean
  subjects: Subject[]
  subjectId: string
  /** Se abrió desde una materia: no se vuelve a preguntar cuál */
  fixed: boolean
  onSubject: (id: string) => void
  unitOf: (id: string) => { unit: AbsenceUnit; block: number }
  onClose: () => void
  onSave: (a: Omit<Absence, "id">) => void
}) {
  // fecha local (no UTC): de noche, toISOString ya daría el día siguiente
  const [today, setToday] = useState("")
  const [date, setDate] = useState("")
  const [hrs, setHrs] = useState("") // vacío = una clase completa
  const [error, setError] = useState("")
  useSheetBack(open, onClose)
  useEffect(() => {
    if (!open) return
    const t = ymd(new Date())
    setToday(t); setDate(t); setHrs(""); setError("")
  }, [open])

  const sub = subjects.find((s) => s.id === subjectId)
  const { unit, block } = sub ? unitOf(sub.id) : { unit: "classes" as AbsenceUnit, block: 0 }
  const ago = date && today ? Math.round((dateOf(today).getTime() - dateOf(date).getTime()) / 864e5) : null
  const when = !date ? "Elige el día" : `${ago === 0 ? "Hoy · " : ago === 1 ? "Ayer · " : ""}${fmtDate(dateOf(date))}`

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!sub) return setError("Elige la materia.")
    if (!date) return setError("Elige el día.")
    const h = num(hrs)
    if (unit === "hours" && hrs.trim() !== "" && !(h > 0)) return setError("Las horas deben ser más de 0.")
    const hours = unit === "hours" ? (h > 0 ? h : block) : undefined
    onSave({ subjectId: sub.id, date, ...(hours ? { hours } : {}) })
  }

  return (
    <Dialog open={open} dirty={open && (date !== today || hrs !== "")} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="gap-5 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Anotar falta</DialogTitle>
          <DialogDescription>{fixed && sub ? <><ColorDot s={sub} className="mr-2" />{sub.name}</> : "Elige la materia y el día en que faltaste."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <FieldGroup>
            {!(fixed && sub) && (
              <FieldRow icon={sub ? <span className="size-3.5 rounded-full" style={{ backgroundColor: sub.bg, boxShadow: `0 0 0 1.5px ${sub.border}` }} /> : <BookOpen />}>
                <SubjectPicker bare id="abs-subject" subjects={subjects} value={subjectId} onChange={(id) => { onSubject(id); setError("") }} invalid={!!error && !sub} />
              </FieldRow>
            )}
            {/* El día se ve en palabras («Ayer · dom 6 dic»); tocar la fila abre el calendario del sistema */}
            <FieldRow icon={<CalendarDays />} label="Día" htmlFor="abs-date" className="cursor-pointer">
              <span className={cn("block truncate text-right font-medium", !date && "text-muted-foreground")}>{when}</span>
              <input id="abs-date" type="date" value={date} onChange={(e) => { setDate(e.target.value); setError("") }}
                onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* sin showPicker: se abre con el teclado */ } }}
                className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
            </FieldRow>
            {sub && unit === "hours" && (
              <FieldRow icon={<Clock />} label="Horas" htmlFor="abs-hours">
                <span className="flex items-center gap-2">
                  <Input id="abs-hours" inputMode="decimal" enterKeyHint="done" maxLength={5} value={hrs} onChange={(e) => { setHrs(e.target.value); setError("") }}
                    placeholder={fh(block)} aria-describedby="abs-hours-h" className={cn(BARE, "w-16 text-right font-medium tabular-nums")} />
                  <span id="abs-hours-h" className="truncate text-muted-foreground">h que faltaste</span>
                </span>
              </FieldRow>
            )}
          </FieldGroup>

          <p aria-live="polite" className={cn("min-h-6 text-sm", error ? "font-medium text-destructive" : "text-muted-foreground")}>
            {error || (sub && unit === "hours" && hrs.trim() === "" ? `Si no escribes las horas, cuenta una clase de ${fh(block)} h.` : "")}
          </p>

          <div className="sheet-actions flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button type="submit">Anotar falta</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
