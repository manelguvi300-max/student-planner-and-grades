"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { ArrowLeft, ArrowLeftRight, ArrowRight, CalendarCheck, CalendarDays, Check, ChevronDown, ChevronRight, Clock, FileUp, Hourglass, Lock, Minus, Plus, Search, SlidersHorizontal, ListChecks, CircleAlert, Camera, Pencil } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Corregir, LeerFotos, PHOTOS, Tips, type Fix } from "@/components/oferta-fotos"
import { useSheetBack } from "@/lib/use-sheet-back"
import { usePhotos } from "@/lib/use-photos"
import { addPhotos, parsePdf } from "@/lib/photo-table"
import { Button } from "@/components/ui/button"
import { COLORS_PALETTE, DAY_SHORT, subjectVars, titleCase, type ClassSession, type ColorSwatch, type Subject } from "@/lib/horario-data"
import { DEFAULT_PREFS, MIN_GAP, clash, isBuilt, optionsOf, pdfImages, readPdf, solve, type FreeDay, type Opt, type Proposal, type PCourse, type PlanPrefs, type SavedPlan, type WeightKey } from "@/lib/schedule-planner"
import { cn, fmt } from "@/lib/utils"
import { useSettings } from "@/lib/settings"

const SHORT = DAY_SHORT
const FREE: [FreeDay, string][] = [["mon", "Lunes"], ["fri", "Viernes"], ["any", "Lun o vie"], ["none", "Me da igual"]]
const WEIGHTS: [WeightKey, string][] = [["gap", "Evitar huecos"], ["late", "Salir temprano"], ["free", "Tener el día libre"], ["early", "No madrugar"], ["days", "Ir menos días"]]
/** Qué tanto pesa cada prioridad (0–5), en palabras (para lectores de pantalla) */
const LEVELS = ["Nada", "Muy poco", "Poco", "Algo", "Bastante", "Mucho"]
const FREE_SUMMARY: Record<FreeDay, string> = { mon: "lunes libre", fri: "viernes libre", any: "lun o vie libre", none: "" }
const sameWeights = (p: PlanPrefs) => WEIGHTS.every(([k]) => p.w[k] === DEFAULT_PREFS.w[k])
const samePrefs = (p: PlanPrefs) => sameWeights(p) && p.end === DEFAULT_PREFS.end && p.start === DEFAULT_PREFS.start && p.free === DEFAULT_PREFS.free
const spring = "cubic-bezier(.22,1,.36,1)" // la curva de salida suave de la app (la misma de «rise»)
const PX = 40 // px por hora en la vista previa
const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
/** Vibración muy corta al elegir o cambiar de propuesta (solo donde el teléfono la permite). */
const buzz = () => { try { navigator.vibrate?.(8) } catch {} }
/** Duración con coma y en la unidad natural: «40 min», «2 h», «1,5 h». */
const dur = (min: number) => { if (min < 60) return `${Math.round(min)} min`; const h = min / 60; return `${Number.isInteger(h) ? h : fmt(h, 1)} h` }
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i)
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
type Result = ReturnType<typeof solve>
const EMPTY: Result = solve([], DEFAULT_PREFS, {})
/** Aparece solo si el cálculo tarda (≥0,3 s): en ofertas normales no se alcanza a ver */
const LATE = "animate-[fade_.2s_ease-out_.3s_both]"

/** Qué cambia esta propuesta frente a la mejor, en dos o tres palabras (para las miniaturas). */
function diffTrait(p: Proposal, best: Proposal, timeLabel: (min: number) => string) {
  const m = p.m, b = best.m
  if (p === best) return "La mejor"
  if (m.gap > b.gap) return `+${dur(m.gap - b.gap)} de hueco`
  if ((b.mon || b.fri) && !m.mon && !m.fri) return "Sin día libre"
  if (m.last > b.last) return `Sales ${timeLabel(m.last)}`
  if (m.first < b.first) return `Entras ${timeLabel(m.first)}`
  if (m.days > b.days) return `${m.days} días`
  if (m.fri !== b.fri || m.mon !== b.mon) return m.fri ? "Viernes libre" : m.mon ? "Lunes libre" : "Otro día libre"
  // igual de buena: lo que cambia son los grupos
  const n = p.pick.filter((o, i) => o.sig !== best.pick[i].sig).length
  return `Cambia${n === 1 ? "" : "n"} ${plural(n, "grupo", "grupos")}`
}

export type PlanPick = { course: PCourse; opt: Opt }

type Props = {
  plan: SavedPlan | undefined
  subjects: Subject[]
  classes: ClassSession[]
  onChange: (plan: SavedPlan | undefined) => void
  onApply: (plan: SavedPlan, picks: PlanPick[], colors: Record<string, ColorSwatch>) => void
  onClose: () => void
  timeLabel: (min: number) => string
}

/** Arma el horario del semestre desde el PDF de oferta (eliges materias y te propone las mejores combinaciones de grupos)
 * o lo pasa tal cual desde el horario que ya inscribiste (cada materia trae un solo grupo). */
export function ArmarHorario({ plan, subjects, classes, onChange, onApply, onClose, timeLabel }: Props) {
  const [reading, setReading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // fotos de la oferta (lib/use-photos.ts). «sumar»: se agregan a la oferta que ya se estaba usando
  const photos = usePhotos()
  const [shooting, setShooting] = useState<"nueva" | "sumar" | null>(null)
  const leave = () => { setShooting(null); photos.reset() }
  useSheetBack(shooting !== null, leave)
  // En el celular, armar el horario es una tarea a pantalla completa: se aparta la barra de secciones (globals.css, data-task)
  useEffect(() => {
    document.documentElement.dataset.task = "armar"
    return () => { delete document.documentElement.dataset.task }
  }, [])
  // planes guardados antes leían los nombres tal cual vienen del PDF (EN MAYÚSCULAS)
  const shown = useMemo(() => plan && { ...plan, courses: plan.courses.map((c) => ({ ...c, name: titleCase(c.name) })) }, [plan])

  function use(courses: PCourse[], file: string) {
    // al cambiar de oferta se conserva lo que ya estaba elegido (si los códigos siguen existiendo)
    // un horario ya armado entra con todo marcado: solo queda revisarlo y usarlo
    const keep = isBuilt(courses) ? courses.map((c) => c.code) : (plan?.sel ?? []).filter((k) => courses.some((c) => c.code === k))
    onChange({ courses, sel: keep, pins: {}, prefs: plan?.prefs ?? DEFAULT_PREFS, links: plan?.links ?? {}, file })
  }
  function shoot(list: Parameters<typeof photos.add>[0], mode: "nueva" | "sumar") {
    if (!shooting) photos.reset()
    setShooting(shooting ?? mode)
    photos.add(list)
  }

  async function load(files: FileList | null, sumar = false) {
    if (!files?.length) return
    setError(null)
    const all = [...files], pdf = all.find((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name)), pics = all.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(f.name))
    if (!pdf && !pics.length) return setError("Ese archivo no es un PDF ni una foto. Sube tu horario o la oferta en PDF, o fotos o pantallazos.")
    if (!pdf) return shoot(pics.map((src) => ({ name: src.name, src })), sumar ? "sumar" : "nueva")
    setReading(pdf.name)
    try {
      const pages = await readPdf(await pdf.arrayBuffer())
      const courses = parsePdf(pages).map((c) => ({ ...c, name: titleCase(c.name) }))
      if (!courses.length) {
        // casi sin texto: está escaneado, y sus páginas se leen como fotos
        if (pages.flat().length > pages.length * 25) throw new Error("No encontré materias con horario en ese PDF. Sube tu horario inscrito o la oferta de grupos, donde se vean días y horas.")
        return shoot((await pdfImages(await pdf.arrayBuffer())).slice(0, 30).map((src) => ({ name: pdf.name, src })), "nueva")
      }
      use(courses, pdf.name)
    } catch (e) {
      // los errores del lector de PDF vienen en inglés: se traducen a lo que la persona puede hacer
      const name = e instanceof Error ? e.name : ""
      setError(
        name === "PasswordException" ? "Ese PDF tiene contraseña. Descárgalo sin protección desde el portal de tu universidad."
        : name === "InvalidPDFException" || name === "FormatError" ? "Ese archivo no es un PDF válido o está dañado. Descárgalo otra vez del portal de tu universidad."
        : e instanceof Error && /[áéíóúñ]|^(No|Ese)\b/.test(e.message) ? e.message
        : "No se pudo leer ese PDF. Descárgalo otra vez del portal de tu universidad.",
      )
    } finally {
      setReading(null)
    }
  }

  if (shooting) return (
    <LeerFotos photos={photos} onPick={load} onCancel={leave} onDone={() => {
      const fresh = photos.courses.map((c) => ({ ...c, name: titleCase(c.name) }))
      if (shooting === "sumar" && plan) onChange({ ...plan, courses: addPhotos(plan.courses, fresh) })
      else use(fresh, plural(photos.shots.length, "foto", "fotos"))
      setShooting(null)
    }} />
  )
  if (!plan?.courses.length) return <Upload reading={reading} error={error} onFile={load} onClose={onClose} hasClasses={classes.length > 0} />
  return <Planner plan={shown ?? plan} subjects={subjects} onChange={onChange} onApply={onApply} onFile={load} crops={photos.crops} reading={reading} error={error} timeLabel={timeLabel} />
}

/* ───────────── Paso 1: subir la oferta ───────────── */

// lo que se puede subir: las dos cosas están en el portal de la universidad
const KINDS = [
  [CalendarCheck, "¿Ya inscribiste?", "Sube tu horario, el que muestra el portal con tus materias. Lo pasamos tal cual y solo lo revisas."],
  [ListChecks, "¿Aún no?", "Sube la oferta de grupos (matrícula u oferta académica). Marcas tus materias y te proponemos semanas sin cruces."],
] as const

function Upload({ reading, error, onFile, onClose, hasClasses }: { reading: string | null; error: string | null; onFile: (f: FileList | null) => void; onClose: () => void; hasClasses: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <div className="animate-rise space-y-6">
      <label
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files) }}
        className={cn(
          "group flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed bg-card px-6 py-12 text-center transition-colors duration-200 focus-within:border-brand focus-within:bg-brand/[0.04]",
          over ? "border-brand bg-brand/[0.06]" : "hover:border-foreground/30"
        )}
      >
        <input type="file" accept={`application/pdf,${PHOTOS}`} multiple className="sr-only" disabled={!!reading} onChange={(e) => { onFile(e.target.files); e.target.value = "" }} />
        {/* la semana que se va a armar, en miniatura */}
        <div aria-hidden className="mb-6 flex h-12 items-end gap-1.5">
          {COLORS_PALETTE.slice(0, 5).map((c, i) => (
            <span key={c.bg} className={cn("w-4 rounded-[5px] border", reading && "animate-pulse")}
              style={{ background: c.bg, borderColor: c.border, height: [30, 46, 22, 38, 26][i] }} />
          ))}
        </div>
        {reading ? (
          <>
            <h3 className="text-lg font-semibold">Leyendo tu PDF…</h3>
            <p className="mt-1 max-w-xs truncate text-sm text-muted-foreground">{reading}</p>
          </>
        ) : (
          <>
            <h3 className="text-lg font-semibold text-balance">Sube tu horario o la oferta de tu universidad</h3>
            <p className="mx-auto mt-1.5 max-w-sm text-sm text-pretty text-muted-foreground">Un PDF, o fotos o pantallazos donde se vean los días y las horas. Todo se lee aquí mismo: no sale de tu dispositivo.</p>
            <span className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 font-semibold text-primary-foreground transition-opacity group-hover:opacity-90">
              <FileUp className="size-4" /> Elegir PDF o fotos
            </span>
            <p className="mt-3 text-xs text-muted-foreground pointer-coarse:hidden">o arrástralos a este recuadro</p>
          </>
        )}
      </label>
      {/* en el teléfono, directo a la cámara */}
      {!reading && (
        <label className="lift -mt-3 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-input bg-card px-4 font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring pointer-fine:hidden">
          <Camera aria-hidden className="size-4" /> Tomar una foto
          <input type="file" accept={PHOTOS} capture="environment" className="sr-only" onChange={(e) => { onFile(e.target.files); e.target.value = "" }} />
        </label>
      )}
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/[0.06] px-4 py-3">
          <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-destructive" />
          <div className="min-w-0 flex-1">
            <p>{error}</p>
            <button type="button" onClick={onClose} className="mt-1 min-h-10 font-semibold text-brand underline-offset-4 hover:underline">
              {hasClasses ? "Volver a mi horario" : "Agregar mis clases a mano"}
            </button>
          </div>
        </div>
      )}

      <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6">
        {KINDS.map(([Icon, title, text]) => (
          <li key={title} className="flex gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted"><Icon aria-hidden className="size-4" /></span>
            <span>
              <span className="block text-sm font-semibold">{title}</span>
              <span className="block text-sm text-pretty text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <Tips />

      <button type="button" onClick={onClose} className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" /> {hasClasses ? "Volver a mi horario" : "Prefiero agregar mis clases a mano"}
      </button>
    </div>
  )
}

/* ───────────── Paso 2: elegir y comparar ───────────── */

function Planner({ plan, subjects, onChange, onApply, onFile, crops, reading, error, timeLabel }: {
  plan: SavedPlan; subjects: Subject[]; onChange: (p: SavedPlan) => void; onApply: Props["onApply"]
  onFile: (f: FileList | null, sumar?: boolean) => void; crops: ReturnType<typeof usePhotos>["crops"]; reading: string | null; error: string | null; timeLabel: (m: number) => string
}) {
  const { courses, sel, pins } = plan
  const built = isBuilt(courses) // horario ya inscrito: nada que combinar
  // memorizado: un objeto nuevo en cada render hacía recalcular todas las combinaciones (y reacomodar la propuesta) con cualquier cambio, hasta al pasar el mouse
  const prefs = useMemo(() => ({ ...DEFAULT_PREFS, ...plan.prefs, w: { ...DEFAULT_PREFS.w, ...plan.prefs?.w } }), [plan.prefs])
  const set = (p: Partial<SavedPlan>) => onChange({ ...plan, ...p })
  const setPrefs = (p: Partial<PlanPrefs>) => set({ prefs: { ...prefs, ...p } })

  // grupos que no se leyeron con claridad (solo importan los de las materias elegidas) y correcciones a mano
  const [fixing, setFixing] = useState<Fix[] | null>(null)
  useSheetBack(fixing !== null, () => setFixing(null))
  const unsure: Fix[] = courses.filter((c) => sel.includes(c.code)).flatMap((c) => c.groups.filter((g) => g.check).map((g) => ({ code: c.code, g: g.g })))
  const photo = courses.some((c) => c.groups.some((g) => g.src))
  function fixed(next: PCourse[], code: string) {
    const { [code]: _p, ...rest } = pins // su grupo fijado pudo cambiar
    const gone = !next.some((c) => c.code === code), added = !courses.some((c) => c.code === code)
    set({ courses: next, pins: rest, sel: gone ? sel.filter((k) => k !== code) : added ? [...sel, code] : sel })
  }

  const [q, setQ] = useState("")
  const [onlySel, setOnlySel] = useState(false)
  useEffect(() => { if (!sel.length) setOnlySel(false) }, [sel.length])
  const [idx, setIdx] = useState(0)
  const [lit, setLit] = useState<number | null>(null)

  const chosen = useMemo(() => sel.map((k) => courses.find((c) => c.code === k)).filter((c): c is PCourse => !!c), [sel, courses])

  // Las propuestas se calculan en un worker (lib/solve.worker.ts): con muchos grupos por materia el cálculo tarda y en un
  // teléfono sencillo congelaría la pantalla. Si llega un cambio mientras calcula, ese cálculo se descarta y empieza el nuevo.
  // «solved» guarda con qué materias se calculó: la semana, las miniaturas y la lista usan siempre ese mismo par.
  const [solved, setSolved] = useState<{ chosen: PCourse[]; prefs: PlanPrefs; pins: Record<string, string>; result: Result } | null>(null)
  const worker = useRef<{ w: Worker; busy: boolean } | null>(null)
  const job = useRef(0)
  const reply = useRef<(e: MessageEvent<{ id: number; result: Result }>) => void>(() => {})
  const failed = useRef(() => {})
  useEffect(() => () => { worker.current?.w.terminate(); worker.current = null }, [])
  useEffect(() => {
    const id = ++job.current
    const done = (result: Result) => { if (id === job.current) setSolved({ chosen, prefs, pins, result }) }
    const here = () => { worker.current = null; done(solve(chosen, prefs, pins)) } // sin workers (o si falla): aquí mismo
    reply.current = (e) => { if (worker.current) worker.current.busy = false; if (e.data.id === id) done(e.data.result) }
    failed.current = here
    try {
      if (worker.current?.busy) { worker.current.w.terminate(); worker.current = null } // lo que calculaba ya no sirve
      if (!worker.current) {
        const w = new Worker(new URL("../lib/solve.worker.ts", import.meta.url))
        w.onmessage = (e) => reply.current(e)
        w.onerror = (e) => { e.preventDefault(); w.terminate(); failed.current() }
        worker.current = { w, busy: false }
      }
      worker.current.busy = true
      worker.current.w.postMessage({ id, courses: chosen, prefs, pins })
    } catch { here() }
  }, [chosen, prefs, pins])
  const busy = !solved || solved.chosen !== chosen || solved.prefs !== prefs || solved.pins !== pins
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setSlow(true), 300)
    return () => { clearTimeout(t); setSlow(false) }
  }, [busy])
  const result = solved?.result ?? EMPTY
  const shown = useMemo(() => solved?.chosen ?? [], [solved])

  // colores: los de la materia que ya existe en Mi semestre; si es nueva, el siguiente de la paleta que no se use
  const colors = useMemo(() => {
    const out: Record<string, ColorSwatch> = {}
    const used = new Set(subjects.map((s) => s.bg))
    for (const c of [...chosen, ...shown.filter((x) => !chosen.includes(x))]) {
      const s = subjects.find((x) => x.id === plan.links[c.code]) ?? subjects.find((x) => norm(x.name) === norm(c.name))
      if (s) { out[c.code] = { bg: s.bg, border: s.border }; continue }
      const free = COLORS_PALETTE.find((p) => !used.has(p.bg)) ?? COLORS_PALETTE[Object.keys(out).length % COLORS_PALETTE.length]
      used.add(free.bg)
      out[c.code] = free
    }
    return out
  }, [chosen, shown, subjects, plan.links])

  const key = (i: number) => result.list[i]?.pick.map((o) => o.sig).join("#") ?? ""
  const shownKey = useRef("")
  useEffect(() => {
    // si la propuesta que estabas viendo sigue existiendo, te quedas en ella
    const k = result.list.findIndex((_, i) => key(i) === shownKey.current)
    setIdx(k >= 0 ? k : 0)
  }, [result]) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = result.list[Math.min(idx, result.list.length - 1)]
  shownKey.current = cur ? cur.pick.map((o) => o.sig).join("#") : ""

  function go(i: number) {
    if (i < 0 || i >= result.list.length || i === idx) return
    const motion = document.documentElement.dataset.motion !== "reduced" && !matchMedia("(prefers-reduced-motion: reduce)").matches
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
    if (motion && doc.startViewTransition) doc.startViewTransition(() => flushSync(() => setIdx(i))).ready.catch(() => {})
    else setIdx(i)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest("input, textarea, select, [role=dialog]")) return
      if (e.key === "ArrowRight") go(idx + 1)
      if (e.key === "ArrowLeft") go(idx - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const toggle = (code: string) => {
    buzz()
    if (sel.includes(code)) { const { [code]: _p, ...rest } = pins; set({ sel: sel.filter((k) => k !== code), pins: rest }) }
    else set({ sel: [...sel, code] })
  }
  const pin = (code: string, sig: string) => { buzz(); const { [code]: _p, ...rest } = pins; set({ pins: sig ? { ...rest, [code]: sig } : rest }) }

  // lista de materias por categoría, con búsqueda sin tildes
  const groups = useMemo(() => {
    const nq = norm(q.trim())
    const m = new Map<string, PCourse[]>()
    for (const c of courses) {
      if (nq && !norm(`${c.name} ${c.code}`).includes(nq)) continue
      if (onlySel && !sel.includes(c.code)) continue
      const cat = c.cat ?? "Materias"
      m.set(cat, [...(m.get(cat) ?? []), c])
    }
    return [...m]
  }, [courses, q, onlySel, sel])

  const { settings } = useSettings()
  const nd = settings.semana === "7" ? 7 : shown.some((c) => c.groups.some((g) => g.ses.some((s) => s.d === 5))) ? 6 : 5
  const newCount = shown.filter((c) => !subjects.some((s) => s.id === plan.links[c.code] || norm(s.name) === norm(c.name))).length

  // ── Móvil y tablet: dos pasos (elegir materias → ver propuestas); en escritorio se ve todo a la vez ──
  const narrow = useNarrow()
  const [step, setStep] = useState<"elegir" | "ver">(() => (sel.length ? "ver" : "elegir"))
  const goStep = (s: "elegir" | "ver") => { setStep(s); window.scrollTo({ top: 0, behavior: "smooth" }) }
  useSheetBack(narrow && step === "ver", () => setStep("elegir")) // «Atrás» del teléfono vuelve a la lista de materias
  useEffect(() => { if (!sel.length) setStep("elegir") }, [sel.length])
  const [prioOpen, setPrioOpen] = useState(false)
  useSheetBack(prioOpen, () => setPrioOpen(false))
  // celular y tablet: todas las preferencias en una hoja (en PC van en pastillas sobre la propuesta)
  const [prefsOpen, setPrefsOpen] = useState(false)
  useSheetBack(prefsOpen, () => setPrefsOpen(false))
  // en el celular solo se dibuja el paso que se ve: elegir no redibuja la semana ni las miniaturas escondidas
  const showList = !narrow || step === "elegir", showProps = !narrow || step === "ver"
  // tocar una clase (o «Cambiar grupo» en la lista) abre sus grupos para elegir uno
  const [sheet, setSheet] = useState<number | null>(null)
  useSheetBack(sheet !== null, () => setSheet(null))

  // deslizar la semana a los lados = cambiar de propuesta; la semana sigue al dedo (con resistencia en los extremos)
  // (se mueve el elemento directamente, sin volver a dibujar la página a cada movimiento del dedo: fluido en teléfonos sencillos)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const weekRef = useRef<HTMLDivElement>(null)
  const slide = (x: number) => {
    const el = weekRef.current
    if (!el) return
    el.style.transition = x ? "none" : `transform .35s ${spring}`
    el.style.transform = x ? `translateX(${x}px)` : ""
  }
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } },
    onTouchCancel: () => { touch.current = null; slide(0) },
    onTouchMove: (e: React.TouchEvent) => {
      const t = touch.current
      if (!t) return
      const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y
      if (Math.abs(dx) < Math.abs(dy)) return
      const edge = (dx > 0 && idx === 0) || (dx < 0 && idx >= result.list.length - 1)
      slide(dx * (edge ? 0.12 : 0.35))
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const t = touch.current; touch.current = null
      slide(0)
      if (!t) return
      const dx = e.changedTouches[0].clientX - t.x, dy = e.changedTouches[0].clientY - t.y
      const next = idx + (dx < 0 ? 1 : -1)
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && next >= 0 && next < result.list.length) { buzz(); go(next) }
    },
  }

  // «Elegidas»: ver solo lo marcado (en el celular junto al buscador; en PC junto al título)
  const onlyToggle = (cls: string) => (
    <button type="button" aria-pressed={onlySel} onClick={() => setOnlySel(!onlySel)} disabled={!sel.length}
      className={cn("flex shrink-0 items-center gap-1.5 rounded-xl border text-sm font-medium transition-colors disabled:opacity-40", cls,
        onlySel ? "border-transparent bg-foreground text-background" : "bg-card hover:bg-muted lg:bg-background")}>
      Elegidas
      <span className={cn("num grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs", onlySel ? "bg-background/20" : sel.length ? "bg-brand text-brand-foreground" : "bg-muted")}>{sel.length}</span>
    </button>
  )

  const apply = () => cur && onApply(plan, cur.pick.map((opt, ci) => ({ course: shown[ci], opt })), colors)

  return (
    // una sola columna limitada al ancho de la pantalla (minmax(0,1fr)): ningún texto largo puede ensanchar la página
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-6">
      {/* ───── Materias (celular y tablet: paso 1, a pantalla completa; PC: columna con su propio desplazamiento) ───── */}
      {showList && <aside className={cn("min-w-0 lg:sticky lg:top-6 lg:flex lg:max-h-[calc(100dvh-3rem)] lg:flex-col lg:overflow-hidden lg:rounded-xl lg:border lg:bg-card", step === "ver" && "max-lg:hidden")}>
        <div className="flex items-center justify-between gap-3 lg:px-4 lg:pt-3.5">
          <h3 className="font-semibold">Tus materias</h3>
          <span className="text-sm text-muted-foreground lg:hidden"><span className="num">{sel.length}</span> de <span className="num">{courses.length}</span></span>
          {onlyToggle("h-9 px-3 max-lg:hidden")}
        </div>
        {/* en el celular solo el buscador queda fijo arriba: la lista se queda con el resto de la pantalla */}
        <div className="z-20 -mx-4 flex flex-wrap items-center gap-2 bg-background px-4 py-2.5 max-lg:sticky max-lg:top-[var(--appbar-h)] sm:-mx-6 sm:px-6 lg:mx-0 lg:bg-card lg:px-4 lg:pt-3 lg:pb-2">
          {/* con letra muy grande, «Elegidas» baja a otra línea en vez de aplastar el buscador */}
          <label className="relative min-w-[11rem] flex-1">
            <span className="sr-only">Buscar materia</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Materia o código" type="search" enterKeyHint="search"
              className="h-12 w-full rounded-xl border bg-card pr-3 pl-10 text-base outline-none transition-colors focus:border-foreground/40 lg:h-10 lg:bg-background lg:text-sm" />
          </label>
          {onlyToggle("h-12 px-3.5 lg:hidden")}
        </div>
        {!sel.length && !q && <p className="pt-1 pb-3 text-sm text-muted-foreground lg:px-4 lg:pb-1">Toca las materias que vas a ver este semestre.</p>}

        <div className="min-h-0 flex-1 [scrollbar-width:thin] max-lg:pt-1 lg:overflow-auto lg:px-2 lg:pb-2">
          {groups.map(([cat, list]) => (
            <section key={cat} className="max-lg:mb-5">
              {groups.length > 1 && (
                <h4 className="flex justify-between px-1 pb-2 text-sm font-semibold text-muted-foreground lg:sticky lg:top-0 lg:z-10 lg:bg-card lg:px-3 lg:pt-3 lg:pb-1.5 lg:text-xs lg:font-medium">
                  {cat}<span className="num font-normal">{list.length}</span>
                </h4>
              )}
              {/* celular y tablet: filas dentro de un solo bloque, separadas por una línea (como el resto de listas) */}
              <ul className="max-lg:rows lg:space-y-0.5">
                {list.map((c) => {
                  const on = sel.includes(c.code)
                  const virtual = c.groups.every((g) => !g.ses.length && !g.check) // sin hora porque no se leyó no es virtual
                  const col = colors[c.code]
                  return (
                    <li key={c.code}>
                      <button type="button" onClick={() => toggle(c.code)} aria-pressed={on}
                        className="lift flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-3 text-left active:bg-foreground/[0.06] max-lg:scroll-mt-[calc(var(--appbar-h)+4.75rem)] max-lg:scroll-mb-24 lg:min-h-0 lg:rounded-lg lg:px-3 lg:py-2">
                        <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors duration-200 lg:size-5", on ? "border-transparent" : "border-foreground/25")}
                          style={on ? { background: col?.border } : undefined}>
                          {on && <Check className="size-3.5 text-brand-foreground" strokeWidth={3} />}
                        </span>
                        <span className={cn("min-w-0 flex-1 leading-snug lg:text-sm", on ? "font-medium text-foreground" : "text-foreground/85")}>{c.name}</span>
                        {on && c.groups.some((g) => g.check) && <span className="flex shrink-0 items-center gap-1 text-[13px] text-warning"><CircleAlert aria-hidden className="size-3.5" />Revisar</span>}
                        {virtual && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Virtual</span>}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
          {!groups.length && (
            <p className="px-3 py-10 text-center text-sm text-muted-foreground">
              {onlySel ? "Aún no eliges materias." : <>Ninguna materia coincide con «{q}». Prueba con parte del nombre o el código.</>}
            </p>
          )}
        </div>
        <div className="py-2 text-sm text-muted-foreground lg:border-t lg:px-4">
          <button type="button" onClick={() => setFixing([{}])} className="flex min-h-11 w-full items-center gap-2 text-left transition-colors hover:text-foreground lg:min-h-9"><Plus aria-hidden className="size-4 shrink-0" />¿Falta una materia? Agrégala</button>
          {photo && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 transition-colors focus-within:text-foreground hover:text-foreground lg:min-h-9">
              <Camera aria-hidden className="size-4 shrink-0" />Agregar más fotos
              <input type="file" accept={PHOTOS} multiple className="sr-only" onChange={(e) => { onFile(e.target.files, true); e.target.value = "" }} />
            </label>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 transition-colors focus-within:text-foreground hover:text-foreground lg:min-h-9">
            <FileUp aria-hidden className="size-4 shrink-0" />
            <span className="truncate">{reading ? `Leyendo ${reading}…` : <>{plan.file ?? "PDF cargado"} · <span className="font-medium text-foreground underline underline-offset-4">Cambiar archivo</span></>}</span>
            <input type="file" accept={`application/pdf,${PHOTOS}`} multiple className="sr-only" onChange={(e) => { onFile(e.target.files); e.target.value = "" }} />
          </label>
        </div>
        {error && <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/[0.06] px-3 py-2 text-sm lg:mx-4"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />{error}</p>}
      </aside>}

      {/* Celular y tablet · paso 1: pasar a las propuestas, a la altura del pulgar. Solo aparece con algo elegido; con el teclado abierto se aparta */}
      {step === "elegir" && sel.length > 0 && (
        <div className="kb-hide sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 md:bottom-4 lg:hidden">
          <button type="button" onClick={() => goStep("ver")}
            className="float flex h-16 w-full min-w-0 items-center gap-3 rounded-xl bg-primary pr-3 pl-5 text-left text-primary-foreground">
            <span aria-hidden className="flex shrink-0 -space-x-1.5">
              {chosen.slice(0, 5).map((c) => <span key={c.code} className="size-4 rounded-full ring-2 ring-primary" style={{ background: colors[c.code]?.bg }} />)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">Ver propuestas</span>
              <span className="block truncate text-sm opacity-85">{plural(sel.length, "materia", "materias")} · {slow ? <span className="animate-fade-in">calculando…</span> : cur ? plural(result.list.length, "opción", "opciones") : "chocan entre sí"}</span>
            </span>
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-foreground/15"><ArrowRight className="size-5" /></span>
          </button>
        </div>
      )}

      {/* ───── Propuestas (celular y tablet: paso 2) ───── */}
      {showProps && <section className={cn("min-w-0 space-y-3", step === "elegir" && "max-lg:hidden")}>
        <button type="button" onClick={() => goStep("elegir")}
          className="-ml-2 flex min-h-11 items-center gap-1.5 rounded-lg pr-3 pl-2 font-medium whitespace-nowrap transition-colors hover:bg-muted lg:hidden">
          <ArrowLeft aria-hidden className="size-4" /> Tus materias
          <span className="num grid h-6 min-w-6 place-items-center rounded-full bg-brand px-1.5 text-xs text-brand-foreground">{sel.length}</span>
        </button>
        {built
          ? <p className="flex items-start gap-2.5 rounded-xl border bg-card px-4 py-3 text-sm text-pretty"><CalendarCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" /><span>Leímos tu horario tal como lo inscribiste. Revisa que cada clase esté en su día y hora, y úsalo.</span></p>
          : <PrefsBar prefs={prefs} setPrefs={setPrefs} timeLabel={timeLabel} onPriorities={() => setPrioOpen(true)} onOpen={() => setPrefsOpen(true)} />}

        {unsure.length > 0 && (
          <button type="button" onClick={() => setFixing(unsure)} className="lift flex min-h-14 w-full items-center gap-3 rounded-xl border border-warning/40 bg-warning/[0.07] px-4 py-2.5 text-left">
            <CircleAlert aria-hidden className="size-5 shrink-0 text-warning" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Revisa {plural(unsure.length, "grupo", "grupos")} de tus materias</span>
              <span className="block text-sm text-muted-foreground">{unsure.length === 1 ? "No se leyó" : "No se leyeron"} con claridad. {unsure.length === 1 ? "Compáralo" : "Compáralos"} con la {Object.keys(crops).length ? "foto" : "oferta"}.</span>
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        )}

        {!chosen.length ? (
          <div className="rounded-xl border border-dashed px-6 py-16 text-center">
            <ListChecks aria-hidden className="mx-auto mb-3 size-8 text-muted-foreground" />
            <h3 className="font-semibold">Marca las materias que vas a ver</h3>
            <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">Hay {courses.length} en la oferta. En cuanto elijas, aquí aparece tu mejor semana.</p>
          </div>
        ) : !cur && busy ? (
          <div aria-busy className="rounded-xl border border-dashed px-6 py-16 text-center text-sm text-muted-foreground"><span className={LATE}>Calculando propuestas…</span></div>
        ) : !cur ? (
          <div className="rounded-xl border border-dashed px-6 py-14 text-center">
            <h3 className="font-semibold">No hay forma de verlas todas sin cruces</h3>
            <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
              {result.conflicts.length ? "Estas materias chocan en todos sus grupos. Quita una de cada par:" : Object.keys(pins).length ? "Algún grupo fijado lo impide. Suéltalo y vuelve a intentar." : "Quita una materia y vuelve a intentar."}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {result.conflicts.map(([a, b]) => <span key={`${a}-${b}`} className="rounded-full bg-destructive/10 px-3 py-1 text-sm font-medium text-destructive">{shown[a].name} y {shown[b].name}</span>)}
            </div>
            <button type="button" onClick={() => goStep("elegir")} className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg border border-input bg-card px-4 font-medium lg:hidden">
              <ArrowLeft className="size-4" /> Cambiar materias
            </button>
          </div>
        ) : (
          <>
            {/* una sola tarjeta: qué propuesta es, sus datos clave, las demás en miniatura y la semana */}
            <div className="overflow-hidden rounded-xl border bg-card">
              <ProposalHeader result={result} idx={idx} go={go} prefs={prefs} timeLabel={timeLabel} onApply={apply} slow={slow} built={built} />
              {result.list.length > 1 && <Strip result={result} idx={idx} go={go} chosen={shown} colors={colors} nd={nd} timeLabel={timeLabel} />}
              <div {...swipe} className="touch-pan-y border-t">
                <div ref={weekRef}>
                  <Week pick={cur.pick} chosen={shown} colors={colors} prefs={prefs} nd={nd} lit={lit ?? sheet} setLit={setLit} onPick={setSheet} timeLabel={timeLabel} />
                </div>
              </div>
            </div>
            <p className="text-center text-sm text-muted-foreground">
              {built ? "¿Algo no cuadra? Corrígelo después en tu horario." : <>{result.list.length > 1 && <span className="lg:hidden">Desliza la semana para ver otra propuesta. </span>}Toca una clase para cambiar su grupo.</>}
            </p>

            {/* lo que vas a inscribir: materia, código y grupo */}
            <div className="rounded-xl border bg-card">
              <h3 className="px-4 pt-4 pb-1 font-semibold">Tu selección</h3>
              <ul className="px-1.5">
                {cur.pick.map((o, ci) => {
                  const c = shown[ci]
                  return (
                    <li key={c.code}>
                      <button type="button" onClick={() => setSheet(ci)} aria-label={`${c.name}, código ${c.code}, grupo ${o.groups.join(" o ")}. Cambiar grupo`}
                        onPointerEnter={(e) => e.pointerType === "mouse" && setLit(ci)} onPointerLeave={(e) => e.pointerType === "mouse" && setLit(null)}
                        className={cn("lift flex min-h-14 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left", lit === ci && "bg-foreground/[0.04]")}>
                        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: colors[c.code]?.border }} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium lg:text-sm">{c.name}</span>
                          <span className="num block truncate text-sm text-muted-foreground">{c.code}</span>
                        </span>
                        {pins[c.code] && <Lock aria-label="Grupo fijado" className="size-4 shrink-0 text-muted-foreground" />}
                        <span className="shrink-0 text-right text-sm"><span className="text-muted-foreground">Grupo </span><span className="num font-semibold">{o.groups.join(" o ")}</span></span>
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="px-4 pt-1 pb-4 text-sm text-muted-foreground">
                {newCount ? `Al usarlo se crean ${plural(newCount, "materia nueva", "materias nuevas")}. ` : ""}Tus notas, faltas y agenda no se tocan.
              </p>
            </div>
          </>
        )}

        {/* celular y tablet: la acción principal fija a la altura del pulgar (en PC vive en el encabezado de la propuesta) */}
        {cur && (
          <div className="kb-hide sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 pt-1 md:bottom-4 lg:hidden">
            <Button onClick={apply} className="float h-14 w-full rounded-xl text-base">
              <Check className="size-5" /> Usar este horario
            </Button>
          </div>
        )}
      </section>}

      {/* Grupos de una materia: cada opción con sus horas y si encaja con el resto de esta propuesta */}
      <Dialog open={sheet !== null && !!cur && !!shown[sheet]} onOpenChange={(o) => !o && setSheet(null)}>
        <DialogContent className="gap-4 sm:max-w-md">
          {sheet !== null && cur && shown[sheet] && (() => {
            const c = shown[sheet], now = cur.pick[sheet]
            const others = cur.pick.map((o, i) => ({ o, i })).filter((x) => x.i !== sheet)
            return (
              <>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2.5 pr-6">
                    <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: colors[c.code]?.border }} />{c.name}
                  </DialogTitle>
                  <DialogDescription>Elige el grupo que prefieras. El resto del horario se acomoda alrededor.</DialogDescription>
                </DialogHeader>
                <ul className="-mx-1 max-h-[55dvh] space-y-2 overflow-auto px-1">
                  {optionsOf(c).map((a) => {
                    const isNow = a.sig === now.sig
                    const hits = others.filter((x) => clash(a, x.o))
                    const blocked = hits.filter((x) => pins[shown[x.i].code])
                    // estado con ícono y texto (no solo color)
                    const fit = isNow ? null
                      : blocked.length ? { Icon: Lock, ink: "text-destructive", text: `Choca con ${shown[blocked[0].i].name}, que fijaste` }
                      : hits.length ? { Icon: ArrowLeftRight, ink: "text-warning", text: `Mueve ${hits.length === 1 ? shown[hits[0].i].name : `${hits.length} materias`}` }
                      : { Icon: Check, ink: "text-success", text: "Encaja sin mover nada" }
                    return (
                      <li key={a.sig} className="relative">
                        <button type="button" onClick={() => { pin(c.code, a.sig); setSheet(null) }} aria-current={isNow}
                          className={cn("w-full rounded-xl border p-3.5 text-left transition-colors", isNow ? "border-brand/60 bg-brand/[0.06]" : "hover:bg-foreground/[0.03]")}>
                          <span className="flex items-center justify-between gap-3">
                            <span className="font-semibold">Grupo <span className="num">{a.groups.join(" o ")}</span></span>
                            {isNow && <span className="flex items-center gap-1 text-sm font-medium text-brand"><Check aria-hidden className="size-4" />{pins[c.code] ? "Fijado" : "El actual"}</span>}
                          </span>
                          <span className="mt-2.5 flex flex-wrap gap-1.5">
                            {a.ses.length ? a.ses.map((s) => <span key={`${s.d}${s.s}`} className="rounded-md bg-muted px-2 py-1 text-sm">{SHORT[s.d]} <span className="num">{timeLabel(s.s)}–{timeLabel(s.e)}</span></span>)
                              : <span className="text-sm text-muted-foreground">{c.groups.some((g) => a.groups.includes(g.g) && g.check) ? "No se leyó la hora" : "Virtual, sin horario fijo"}</span>}
                          </span>
                          {fit && <span className="mt-2.5 flex items-center gap-1.5 text-sm"><fit.Icon aria-hidden className={cn("size-4 shrink-0", fit.ink)} /><span className="min-w-0">{fit.text}</span></span>}
                          {a.teacher && <span className="mt-1.5 block truncate pr-10 text-sm text-muted-foreground">{a.teacher}</span>}
                        </button>
                        <button type="button" onClick={() => { setSheet(null); setFixing(a.groups.map((g) => ({ code: c.code, g }))) }} aria-label={`Corregir el grupo ${a.groups.join(" o ")}`} title="Corregir"
                          className="absolute right-1.5 bottom-1.5 grid size-11 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground"><Pencil aria-hidden className="size-4" /></button>
                      </li>
                    )
                  })}
                </ul>
                <button type="button" onClick={() => { setSheet(null); setFixing([{ code: c.code }]) }} className="-my-1 flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand underline-offset-4 hover:underline"><Plus aria-hidden className="size-4" /> Falta un grupo</button>
                {pins[c.code] && (
                  <Button variant="outline" onClick={() => { pin(c.code, ""); setSheet(null) }} className="h-11 w-full rounded-xl">Que lo elija automáticamente</Button>
                )}
              </>
            )
          })()}
        </DialogContent>
      </Dialog>

      <Corregir queue={fixing} courses={courses} crops={crops} timeLabel={timeLabel} onChange={fixed} onClose={() => setFixing(null)} />

      {/* Prioridades (PC): cuánto pesa cada criterio al ordenar. «Restablecer» solo devuelve los pesos */}
      <Dialog open={prioOpen} onOpenChange={setPrioOpen}>
        <DialogContent className="gap-4 sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Prioridades</DialogTitle>
            <DialogDescription>Cuánto pesa cada cosa al ordenar las propuestas. A la derecha, más.</DialogDescription>
          </DialogHeader>
          <PriorityRows prefs={prefs} setPrefs={setPrefs} />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setPrefs({ w: DEFAULT_PREFS.w })} disabled={sameWeights(prefs)} className="h-11 rounded-xl">Restablecer</Button>
            <Button onClick={() => setPrioOpen(false)} className="h-11 flex-1 rounded-xl">Listo</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Preferencias (celular y tablet): todo en una hoja, con botones grandes; las prioridades, plegadas al final */}
      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent className="gap-5 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Preferencias</DialogTitle>
            <DialogDescription>Las propuestas se ordenan según esto.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Stepper label="Salir antes de" value={prefs.end} min={8} max={22} onChange={(end) => setPrefs({ end })} timeLabel={timeLabel} />
            <Stepper label="Entrar desde" value={prefs.start} min={6} max={14} onChange={(start) => setPrefs({ start })} timeLabel={timeLabel} />
          </div>
          <div>
            <p id="ah-libre" className="mb-2 font-medium">Día libre</p>
            <div role="radiogroup" aria-labelledby="ah-libre" className="grid grid-cols-2 gap-1.5">
              {FREE.map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={prefs.free === v} onClick={() => setPrefs({ free: v })}
                  className={cn("h-11 touch-manipulation rounded-xl border text-sm font-medium transition-colors", prefs.free === v ? "border-transparent bg-foreground text-background" : "hover:bg-muted active:bg-muted")}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <details className="group rounded-xl border">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-medium [&::-webkit-details-marker]:hidden">
              Prioridades <ChevronDown aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="border-t px-4 pt-2 pb-2">
              <p className="pb-1 text-[13px] text-muted-foreground">Cuánto pesa cada cosa. A la derecha, más.</p>
              <PriorityRows prefs={prefs} setPrefs={setPrefs} />
            </div>
          </details>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setPrefs(DEFAULT_PREFS)} disabled={samePrefs(prefs)} className="h-11 rounded-xl">Restablecer</Button>
            <Button onClick={() => setPrefsOpen(false)} className="h-11 flex-1 rounded-xl">Listo</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** ¿Pantalla de teléfono o tablet? (por debajo de lg, donde la app usa la barra inferior o el riel) */
function useNarrow() {
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const mq = matchMedia("(max-width: 1023px)")
    const sync = () => setNarrow(mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => mq.removeEventListener("change", sync)
  }, [])
  return narrow
}

/* ───────────── Preferencias: chips siempre visibles, con el selector nativo del sistema ───────────── */

function Chip({ label, value, options, onChange }: { label: string; value: string; options: (readonly [string, string])[]; onChange: (v: string) => void }) {
  return (
    <label className="relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-input bg-card pr-8 pl-3.5 text-sm transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring hover:bg-muted pointer-coarse:h-11">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{options.find(([v]) => v === value)?.[1]}</span>
      <ChevronDown className="pointer-events-none absolute right-3 size-3.5 text-muted-foreground" />
      {/* la lista que abre el sistema toma estos colores: sin ellos salía blanca con texto claro en modo oscuro */}
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer bg-popover text-popover-foreground opacity-0 [&>option]:bg-popover [&>option]:text-popover-foreground">
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  )
}

function PrefsBar({ prefs, setPrefs, timeLabel, onPriorities, onOpen }: {
  prefs: PlanPrefs; setPrefs: (p: Partial<PlanPrefs>) => void; timeLabel: (m: number) => string; onPriorities: () => void; onOpen: () => void
}) {
  const hoursOpts = (a: number, b: number) => range(a, b).map((h) => [String(h), timeLabel(h * 60)] as const)
  // corto para que quepa en una línea: «Hasta 12:00 · lun o vie libre» (o «7:00 a 12:00 · …» si también cambiaste la entrada)
  const hours = prefs.start !== DEFAULT_PREFS.start ? `${timeLabel(prefs.start * 60)} a ${timeLabel(prefs.end * 60)}` : `Hasta ${timeLabel(prefs.end * 60)}`
  const summary = [hours, FREE_SUMMARY[prefs.free]].filter(Boolean).join(" · ")
  return (
    <>
      {/* celular y tablet: una fila con lo que está elegido; al tocarla se abre la hoja con todo */}
      <button type="button" onClick={onOpen}
        className="flex min-h-14 w-full items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-left transition-colors active:bg-muted lg:hidden">
        <SlidersHorizontal aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Preferencias</span>
          <span className="block truncate text-sm text-muted-foreground">{summary}</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {/* PC: pastillas con el selector del sistema, en una fila */}
      <div className="flex flex-wrap gap-2 max-lg:hidden">
      <Chip label="Salir antes de" value={String(prefs.end)} options={hoursOpts(8, 22)} onChange={(v) => setPrefs({ end: Number(v) })} />
      <Chip label="Día libre" value={prefs.free} options={FREE} onChange={(v) => setPrefs({ free: v as FreeDay })} />
      <Chip label="Entrar desde" value={String(prefs.start)} options={hoursOpts(6, 14)} onChange={(v) => setPrefs({ start: Number(v) })} />
      <button type="button" onClick={onPriorities} title="Prioridades"
        className="flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-input bg-card px-3.5 text-sm transition-colors hover:bg-muted pointer-coarse:h-11 lg:px-3">
        <SlidersHorizontal aria-hidden className="size-4 text-muted-foreground" /><span className="lg:sr-only">Prioridades</span>
      </button>
      </div>
    </>
  )
}

/** Una hora más o menos con un toque (botones grandes; el valor se anuncia al cambiar) */
function Stepper({ label, value, min, max, onChange, timeLabel }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; timeLabel: (m: number) => string }) {
  const btn = "grid size-11 touch-manipulation place-items-center transition-colors hover:bg-muted active:bg-muted disabled:pointer-events-none disabled:opacity-30"
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <span role="group" aria-label={label} className="flex shrink-0 items-center overflow-hidden rounded-xl border">
        <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`${label}: una hora antes`} className={btn}><Minus className="size-4" /></button>
        <output aria-live="polite" className="num w-[5.5rem] text-center">{timeLabel(value * 60)}</output>
        <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`${label}: una hora después`} className={btn}><Plus className="size-4" /></button>
      </span>
    </div>
  )
}

/** Prioridades en una línea cada una: el criterio y su deslizador (0–5). El valor se anuncia en palabras */
function PriorityRows({ prefs, setPrefs }: { prefs: PlanPrefs; setPrefs: (p: Partial<PlanPrefs>) => void }) {
  return (
    <div>
      {WEIGHTS.map(([k, label]) => (
        <label key={k} className="grid min-h-11 grid-cols-[minmax(0,1fr)_minmax(7rem,10rem)] items-center gap-3 text-sm">
          {label}
          <input type="range" min={0} max={5} value={prefs.w[k]} aria-valuetext={LEVELS[prefs.w[k]]}
            onChange={(e) => setPrefs({ w: { ...prefs.w, [k]: Number(e.target.value) } })} className="h-11 w-full cursor-pointer accent-brand" />
        </label>
      ))}
    </div>
  )
}

/* ───────────── Encabezado de la propuesta: cuál es, qué la distingue, sus datos clave y cómo moverse ───────────── */

function ProposalHeader({ result, idx, go, prefs, timeLabel, onApply, slow, built }: {
  result: ReturnType<typeof solve>; idx: number; go: (i: number) => void; prefs: PlanPrefs; timeLabel: (m: number) => string; onApply: () => void; slow: boolean; built: boolean
}) {
  const p = result.list[idx], m = p.m
  const facts: { Icon: typeof Clock; ok: boolean | null; text: string }[] = [
    { Icon: Hourglass, ok: !m.gap, text: m.gap ? `${dur(m.gap)} de huecos` : "Sin huecos" },
    { Icon: Clock, ok: m.last <= prefs.end * 60, text: `Sales ${timeLabel(m.last)}` },
    { Icon: CalendarCheck, ok: prefs.free === "none" ? null : m.mon || m.fri, text: m.mon && m.fri ? "Lun y vie libres" : m.mon ? "Lunes libre" : m.fri ? "Viernes libre" : "Sin día libre" },
    { Icon: CalendarDays, ok: null, text: plural(m.days, "día", "días") },
  ]
  return (
    <div className="px-4 pt-3 pb-3.5">
      <div className="flex items-center gap-3">
        <h3 className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 leading-snug">
          {built ? <span className="font-semibold">Tu horario</span> : <>
          <span className="font-semibold">Propuesta <span className="num">{idx + 1}</span> <span className="font-normal text-muted-foreground">de <span className="num">{result.list.length}</span></span></span>
          <span className={cn("text-sm font-medium", idx === 0 ? "text-brand" : "text-muted-foreground")}>{slow ? <span className="animate-fade-in text-muted-foreground">Calculando…</span> : idx === 0 ? "La mejor" : diffTrait(p, result.list[0], timeLabel)}</span></>}
        </h3>
      <div className="flex shrink-0 items-center gap-1.5">
        {!built && ([[-1, ArrowLeft, "Propuesta anterior"], [1, ArrowRight, "Siguiente propuesta"]] as const).map(([d, Icon, label]) => (
          <button key={label} type="button" onClick={() => go(idx + d)} disabled={idx + d < 0 || idx + d >= result.list.length} aria-label={label}
            className="grid size-11 place-items-center rounded-full border transition-colors hover:bg-foreground hover:text-background disabled:pointer-events-none disabled:opacity-30 sm:size-10">
            <Icon className="size-4" />
          </button>
        ))}
        <Button onClick={onApply} className="ml-1.5 h-10 rounded-xl px-4 max-lg:hidden">
          <Check className="size-4" /> Usar este horario
        </Button>
      </div>
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground">
        {facts.map(({ Icon, ok, text }) => (
          <li key={text} className="flex items-center gap-1.5 whitespace-nowrap">
            <Icon aria-hidden className={cn("size-3.5 shrink-0", ok === true ? "text-success" : ok === false ? "text-warning" : "")} />
            <span className={cn(ok === false && "text-foreground")}>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ───────────── Vista previa de las propuestas: miniaturas de la semana para saltar a cualquiera ─────────────
 * Móvil: fila deslizable con «imán» (scroll-snap) y tarjetas un poco más grandes para el dedo.
 * PC: la misma fila, más compacta; la actual siempre queda a la vista. */

function Strip({ result, idx, go, chosen, colors, nd, timeLabel }: {
  result: ReturnType<typeof solve>; idx: number; go: (i: number) => void; chosen: PCourse[]; colors: Record<string, ColorSwatch>; nd: number; timeLabel: (m: number) => string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const strip = ref.current, el = strip?.querySelector<HTMLElement>("[aria-selected=true]")
    if (strip && el) strip.scrollTo({ left: el.offsetLeft - strip.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" })
  }, [idx])
  // la miniatura usa el mismo rango de horas que la semana: así las clases llenan el recuadro
  const all = chosen.flatMap((c) => c.groups.flatMap((g) => g.ses))
  const h0 = Math.min(...all.map((s) => Math.floor(s.s / 60)), 7), h1 = Math.max(...all.map((s) => Math.ceil(s.e / 60)), h0 + 6)
  const k = 36 / (h1 - h0)
  return (
    <div ref={ref} role="listbox" aria-label="Propuestas" className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto border-t px-4 py-3">
      {result.list.slice(0, 30).map((p, i) => (
        <button key={p.pick.map((o) => o.sig).join("#")} type="button" role="option" aria-selected={i === idx} onClick={() => go(i)}
          aria-label={`Propuesta ${i + 1}: ${i === 0 ? "la mejor" : diffTrait(p, result.list[0], timeLabel)}`}
          className={cn("flex w-[5.25rem] shrink-0 snap-start flex-col gap-1.5 rounded-xl p-1.5 text-left transition-colors duration-200 lg:w-[4.75rem]",
            i === idx ? "bg-foreground/[0.06] ring-1 ring-foreground/30" : "hover:bg-foreground/[0.04]")}>
          <svg viewBox={`0 0 ${nd * 12} 40`} className="h-auto w-full rounded-md bg-muted" aria-hidden>
            {p.pick.flatMap((o, ci) => o.ses.map((s, j) => (
              <rect key={`${ci}-${j}`} x={s.d * 12 + 1.5} y={(s.s / 60 - h0) * k + 2} width={9} height={Math.max(2, ((s.e - s.s) / 60) * k - 1)} rx={1.5} fill={colors[chosen[ci].code]?.bg} />
            )))}
          </svg>
          <span className="flex gap-1 px-0.5 text-xs leading-tight">
            <span className={cn("num font-semibold", i === idx ? "text-foreground" : "text-muted-foreground")}>{i + 1}</span>
            <span className={cn("line-clamp-2", i === idx ? "text-foreground" : "text-muted-foreground")}>{i === 0 ? "La mejor" : diffTrait(p, result.list[0], timeLabel)}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

/* ───────────── Vista previa de la semana ───────────── */

function Week({ pick, chosen, colors, prefs, nd, lit, setLit, onPick, timeLabel }: {
  pick: Opt[]; chosen: PCourse[]; colors: Record<string, ColorSwatch>; prefs: PlanPrefs; nd: number; lit: number | null; setLit: (i: number | null) => void
  onPick: (ci: number) => void; timeLabel: (m: number) => string
}) {
  // rango fijo según todas las opciones elegibles: al pasar de propuesta la cuadrícula no «salta»
  const all = chosen.flatMap((c) => c.groups.flatMap((g) => g.ses))
  const h0 = Math.min(...all.map((s) => Math.floor(s.s / 60)), 7)
  const h1 = Math.max(...all.map((s) => Math.ceil(s.e / 60)), h0 + 6)
  const y = (min: number) => ((min - h0 * 60) / 60) * PX
  // en el teléfono el eje de horas es mínimo («7», «1p») para dejarle el ancho a las clases
  const twelve = /M$/.test(timeLabel(0))
  const shortHour = (h: number) => (twelve ? `${h % 12 || 12}${h < 12 ? "a" : "p"}` : String(h))
  const byDay = Array.from({ length: nd }, (_, d) => pick.flatMap((o, ci) => o.ses.map((s, k) => ({ s, ci, k })).filter((x) => x.s.d === d)).sort((a, b) => a.s.s - b.s.s))

  return (
    <div className="pb-2">
      <div>
        <div className="flex px-1 pt-3 pb-2">
          <div className="w-7 shrink-0 sm:w-14" />
          {byDay.map((list, d) => (
            <div key={d} className="flex-1 text-center">
              <span className={cn("text-xs font-semibold", list.length ? "text-muted-foreground" : "text-brand")}>{SHORT[d]}</span>
              <span className="block h-4 text-xs text-brand">{list.length ? "" : "libre"}</span>
            </div>
          ))}
        </div>
        <div className="relative flex border-t" style={{ height: (h1 - h0) * PX + 12 }}>
          <div className="relative w-7 shrink-0 sm:w-14">
            {range(0, h1 - h0).map((i) => (
              <span key={i} className="num absolute right-1 text-xs whitespace-nowrap text-muted-foreground sm:right-2.5" style={{ top: i * PX }}>
                <span className="sm:hidden">{shortHour(h0 + i)}</span>
                <span className="max-sm:hidden">{timeLabel((h0 + i) * 60).replace(/:00 (AM|PM)$/, " $1")}</span>
              </span>
            ))}
          </div>
          {byDay.map((list, d) => {
            const gaps: { s: number; e: number }[] = []
            let end = -1
            for (const { s } of list) { if (end >= 0 && s.s - end >= MIN_GAP) gaps.push({ s: end, e: s.s }); end = Math.max(end, s.e) }
            return (
              <div key={d} className={cn("relative flex-1 border-l border-border/60 transition-colors duration-200", !list.length && "bg-brand/[0.04]")}>
                {range(0, h1 - h0).map((i) => <div key={i} className="absolute inset-x-0 border-t border-dashed border-border/50" style={{ top: i * PX + 6 }} />)}
                {gaps.map((g) => (
                  <div key={g.s} className="absolute inset-x-0.5 grid place-items-center rounded-md border border-dashed border-warning/60 bg-warning/[0.06] text-xs font-medium text-warning sm:inset-x-1.5"
                    style={{ top: y(g.s) + 6 + 2, height: y(g.e) - y(g.s) - 4 }}>
                    <span className="relative z-[6] rounded-sm bg-card px-1 tabular-nums"><span className="max-sm:hidden">Hueco </span>{dur(g.e - g.s)}</span>
                  </div>
                ))}
                {list.map(({ s, ci, k }) => {
                  const c = chosen[ci], col = colors[c.code]
                  const h = y(s.e) - y(s.s) - 3
                  return (
                    <div key={`${ci}-${k}`} role="button" tabIndex={0} aria-label={`${c.name}, ${SHORT[s.d]} ${timeLabel(s.s)}: cambiar grupo`}
                      onPointerEnter={(e) => e.pointerType === "mouse" && setLit(ci)} onPointerLeave={(e) => e.pointerType === "mouse" && setLit(null)}
                      onClick={() => onPick(ci)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(ci) } }}
                      className={cn("subject-fill absolute inset-x-0.5 z-[1] cursor-pointer overflow-hidden rounded-md border px-1 py-1 text-left transition-opacity duration-200 hyphens-auto [hyphenate-limit-chars:6_3_2] sm:inset-x-1.5 sm:px-2 sm:py-1.5",
                        lit !== null && (lit === ci ? "z-10" : "opacity-40"))}
                      style={{ ...subjectVars(col), top: y(s.s) + 6 + 1, height: h, viewTransitionName: `pv-${ci}-${k}` }}>
                      <p lang="es" className="line-clamp-3 text-xs leading-tight font-semibold break-words sm:line-clamp-2">{c.name}</p>
                      {h > 44 && <p className="mt-0.5 text-xs opacity-80 max-sm:hidden">G<span className="num">{pick[ci].groups[0]}</span></p>}
                    </div>
                  )
                })}
              </div>
            )
          })}
          {prefs.end > h0 && prefs.end < h1 && (
            <div aria-hidden className="pointer-events-none absolute top-0 right-0 left-7 z-[5] border-t-2 border-dashed border-brand/60 transition-transform duration-300 sm:left-14" style={{ transform: `translateY(${y(prefs.end * 60) + 6}px)`, viewTransitionName: "pv-end" }}>
              <span className="num absolute -top-3 right-1.5 rounded-full bg-brand px-2 py-px text-xs font-semibold text-brand-foreground">{timeLabel(prefs.end * 60)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
