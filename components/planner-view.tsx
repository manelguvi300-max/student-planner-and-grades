"use client"

import { useClock } from "@/lib/use-clock"
import { useState, useEffect, useLayoutEffect, useCallback, useRef, useDeferredValue, useSyncExternalStore, type ReactNode, type RefObject } from "react"
import { useFocus, FocusTab, FocusOverlay, FocusNavBadge, FocusClock, FocusPill } from "@/components/focus"
import { LogoMark } from "@/app/components/logo-mark"
import { ArrowLeft, CalendarDays, ClipboardList, UserX, House, Settings, WifiOff, Timer, Check, Loader2, CloudOff, AlertCircle, BookCheck, BookOpen, Contact, Users, PanelLeftClose, PanelLeftOpen, type LucideIcon } from "lucide-react"
import { clearOfflineCache } from "@/components/sw-register"
import { useAvisos } from "@/lib/use-avisos"
import { setTracking, trackStudy } from "@/lib/actividad"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { HoyTab } from "@/components/hoy-tab"
import { COLORS_PALETTE, NO_HIDDEN, activeSemester, enVacaciones, nextSemesterName, SETTINGS_ACCOUNT_KEY, addStudy, planFromConfigs, studyFromConfigs, withSettings, withStudy, withStudyGoal, type HiddenMap } from "@/lib/horario-data"
import dynamic from "next/dynamic"
import type { PlannerState } from "@/app/actions/planner"
import { SemesterSwitcher } from "@/components/semester-switcher"
import { FechasSemestre, diaMes } from "@/components/fechas-semestre"
import { usePlanner, type SaveStatus } from "@/lib/use-planner"
import { useSocial } from "@/lib/use-social"
import { CODE_RE, mergeSchedule, ymd, type Social } from "@/lib/social"
import { myBlocks } from "@/components/amigos-parts"
import type { CodeWindow, ImportSchedule } from "@/components/codigos"
import type { PlanWindow } from "@/components/plan-dialog"
import { ToastProvider, useToast } from "@/components/toast"
import { PreguntaSemana } from "@/components/pregunta-semana"
import { Button } from "@/components/ui/button"
import { normalizeSettings, useSettings } from "@/lib/settings"
import { useKeyboard } from "@/lib/use-keyboard"
import { APK, enAndroid } from "@/lib/android"
import { useAppVieja } from "@/lib/use-app-vieja"
import { cn, reducedMotion } from "@/lib/utils"

// Cada pestaña se descarga aparte (la primera carga pesa menos) y el resto se precarga en segundo plano al quedar libre el navegador.
const tabLoaders = {
  horario: () => import("@/components/horario-tab").then((m) => m.HorarioTab),
  notas: () => import("@/components/notas-tab").then((m) => m.NotasTab),
  examenes: () => import("@/components/examenes-tab").then((m) => m.ExamenesTab),
  faltas: () => import("@/components/faltas-tab").then((m) => m.FaltasTab),
  ajustes: () => import("@/components/settings-tab").then((m) => m.SettingsTab),
  amigos: () => import("@/components/amigos-tab").then((m) => m.AmigosTab),
  codigos: () => import("@/components/codigos").then((m) => m.CodeDialogs),
  plan: () => import("@/components/plan-dialog").then((m) => m.PlanDialog),
}
const TabSkeleton = () => <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted/40" />
const HorarioTab = dynamic(tabLoaders.horario, { loading: TabSkeleton })
const NotasTab = dynamic(tabLoaders.notas, { loading: TabSkeleton })
const ExamenesTab = dynamic(tabLoaders.examenes, { loading: TabSkeleton })
const FaltasTab = dynamic(tabLoaders.faltas, { loading: TabSkeleton })
const SettingsTab = dynamic(tabLoaders.ajustes, { loading: TabSkeleton })
const AmigosTab = dynamic(tabLoaders.amigos, { loading: TabSkeleton })
const CodeDialogs = dynamic(tabLoaders.codigos)
const PlanDialog = dynamic(tabLoaders.plan)
const WidgetsAndroid = dynamic(() => import("@/components/widgets-android").then((m) => m.WidgetsAndroid), { ssr: false })
const PromedioSheet = dynamic(() => import("@/components/materias-opciones").then((m) => m.PromedioSheet))

type NavItem = { value: string; label: string; icon: LucideIcon }
// Escritorio: lista completa (atajos 1–9 y 0). Mis materias, Notas, Faltas y Profesores van bajo el título «Materias».
const NAV_ITEMS: NavItem[] = [
  { value: "hoy", label: "Hoy", icon: House },
  { value: "horario", label: "Horario", icon: CalendarDays },
  { value: "examenes", label: "Agenda", icon: ClipboardList },
  { value: "enfoque", label: "Enfoque", icon: Timer },
  { value: "amigos", label: "Amigos", icon: Users },
  { value: "materias", label: "Mis materias", icon: BookOpen },
  { value: "notas", label: "Notas", icon: BookCheck },
  { value: "faltas", label: "Faltas", icon: UserX },
  { value: "profesores", label: "Profesores", icon: Contact },
  { value: "ajustes", label: "Ajustes", icon: Settings },
]
const TAB_KEYS = NAV_ITEMS.map((n) => n.value)
// Todo lo que se lleva por materia: en el celular es un solo destino («Materias») con selector arriba
const MATERIAS_GROUP = ["materias", "notas", "faltas", "profesores"]
// Materias y Profesores las muestra HorarioTab (comparten con el horario la ventana de clase)
const HORARIO_HOST = ["horario", "materias", "profesores"]
const nav = (v: string) => NAV_ITEMS.find((n) => n.value === v)!
// Móvil y tablet: cinco destinos del mismo estilo. Amigos va arriba, junto a tu cuenta, con su aviso de pendientes
const MOBILE_ITEMS: NavItem[] = [nav("hoy"), nav("horario"), nav("examenes"), { value: "notas", label: "Materias", icon: BookOpen }, nav("enfoque")]
const TITLES: Record<string, string> = { hoy: "Hoy", horario: "Horario", examenes: "Agenda", enfoque: "Enfoque", amigos: "Amigos", ajustes: "Ajustes", notas: "Materias", faltas: "Materias", profesores: "Materias", materias: "Materias" }
const tabFromUrl = () => {
  const q = new URLSearchParams(window.location.search)
  const t = q.get("tab"), v = q.get("vista")
  if (t === "horario" && (v === "materias" || v === "profesores")) return v // enlaces de antes: ?tab=horario&vista=materias
  return t && TAB_KEYS.includes(t) ? t : null
}

// PC, menú contraído: los textos se desvanecen (el panel los recorta). Solo opacidad, que corre fuera del hilo de la app
// (una transición de visibility la devolvería a él); siguen dando nombre a su botón. Lo que se puede tocar usa además inert.
const railFade = "transition-opacity duration-200 rail:opacity-0"
// Filas del menú de PC. Contraído, cada una es un ícono solo, un blanco chico: al presionarlo se hunde más (90 % en vez
// del 98 % de toda la app). El color del texto cambia sin transición: una de color la corre el hilo de la app, y al
// cambiar de vista ese hilo se ocupa dibujándola, así que se congelaría a medias y saltaría.
const rowBtn = "group relative flex h-11 min-h-7 w-full short:h-9 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-[scale] duration-150 rail:w-11 rail:active:scale-90"
// Fondos de la fila: con el menú abierto, la barra entera; contraído, un cuadro alrededor del ícono. Hay uno gris (puntero
// encima) y otro índigo (sección activa), y cada cambio (pasar el puntero, elegir sección, contraer) es solo opacidad o
// escala: el navegador lo anima aparte del hilo de la app, fluido aunque la vista nueva tarde en dibujarse y también sin
// GPU. Barra y cuadro con la misma duración y curva: sus opacidades suman siempre 1 y donde se cruzan el color no se
// oscurece. Se ubican respecto al botón (relative): al presionarlo, su scale lo vuelve la referencia de lo absoluto.
const rowBg = (active: boolean) => [false, true].map((on) => ( // on: la capa índigo de la sección activa
  <span key={+on} aria-hidden className={cn("absolute inset-0 -z-10 transition-opacity duration-150 ease-out", (on ? !active : active) && "opacity-0", !on && !active && "opacity-0 group-hover:opacity-100")}>
    <span className={cn("absolute inset-y-0 left-0 w-54 rounded-lg transition-opacity duration-200 ease-out-soft rail:opacity-0", on ? "bg-brand/10" : "bg-muted")} />
    <span className={cn("absolute inset-y-0 left-0 w-11 rounded-lg opacity-0 transition-[opacity,scale] duration-200 ease-out-soft rail:opacity-100", on ? "bg-brand/10" : "bg-muted rail:scale-75 rail:group-hover:scale-100")} />
  </span>
))
const RAIL_KEY = "planner.rail" // lo lee también THEME_SCRIPT (app/layout.tsx) para pintar ya contraído
const railSubs = new Set<() => void>()
const subscribeRail = (f: () => void) => { railSubs.add(f); return () => { railSubs.delete(f) } }
const isRail = () => document.documentElement.hasAttribute("data-rail")

/** Estado del guardado, en una línea (barra lateral en PC). */
function SaveLine({ status, offline, onRetry, rail }: { status: SaveStatus; offline: boolean; onRetry: () => void; rail: boolean }) {
  const st = offline && status !== "error" ? "offline" : status
  return (
    // px-3.5: el ícono queda en el centro del menú contraído, donde siguen viéndose solo los íconos
    <p role="status" className="flex min-h-10 items-center gap-2 px-3.5 text-xs text-muted-foreground">
      {st === "saved" && <><Check className="size-4 shrink-0 text-success" /><span className={railFade}>Todo guardado</span></>}
      {st === "saving" && <><Loader2 className="size-4 shrink-0 animate-spin" /><span className={railFade}>Guardando…</span></>}
      {st === "offline" && <><CloudOff className="size-4 shrink-0" /><span className={railFade}>Sin conexión: se guarda en este equipo</span></>}
      {st === "error" && <><AlertCircle className="mt-2 size-4 shrink-0 self-start text-destructive" />
        <span className={cn("flex flex-col items-start pt-2", railFade)}>No se pudo guardar
          <button type="button" onClick={onRetry} inert={rail} className="-mx-2 h-8 rounded-md px-2 font-semibold text-foreground underline-offset-4 hover:underline rail:pointer-events-none">Reintentar</button></span></>}
    </p>
  )
}


// PC: menú lateral contraído (solo íconos). Lo pinta el atributo data-rail de <html>; aquí se lee solo para los textos
// (títulos, nombre del botón): al contraer se redibuja el menú y no la app entera, y después de arrancar la animación.
function Rail({ main, children }: { main: RefObject<HTMLElement | null>; children: (rail: boolean, toggleButton: ReactNode) => ReactNode }) {
  const rail = useSyncExternalStore(subscribeRail, isRail, () => false)
  const slide = useRef<Animation | null>(null)
  // Fluido aun sin aceleración por GPU: todo lo que se mueve (panel, página, fondos, textos) es transform u opacidad, que
  // el navegador anima aparte del hilo de la app, sin recalcular ni redibujar en cada cuadro. La página toma su sitio
  // nuevo una sola vez y se desliza hasta él desde donde estaba.
  const toggle = () => {
    const html = document.documentElement, el = main.current, next = !html.hasAttribute("data-rail")
    const from = el?.getBoundingClientRect().left ?? 0 // con la animación anterior a medias, si la hay
    slide.current?.cancel()
    html.toggleAttribute("data-rail", next)
    try { if (next) localStorage.setItem(RAIL_KEY, "1"); else localStorage.removeItem(RAIL_KEY) } catch {}
    setTimeout(() => railSubs.forEach((f) => f())) // React, en la tarea siguiente: no retrasa el primer cuadro
    const dx = el ? from - el.getBoundingClientRect().left : 0
    // misma duración y curva que el panel (duration-240 ease-out-soft)
    if (dx && !reducedMotion()) slide.current = el!.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(0.16, 1, 0.3, 1)" })
  }
  const label = rail ? "Expandir menú" : "Contraer menú"
  return children(rail, (
    <button type="button" onClick={toggle} aria-label={label} title={rail ? label : undefined} className={cn(rowBtn, "shrink-0 text-muted-foreground hover:text-foreground")}>
      {rowBg(false)}
      {/* los dos íconos en la misma celda: se cambian con un fundido */}
      <span aria-hidden className="grid size-5 shrink-0 *:col-start-1 *:row-start-1 *:size-5 *:transition-opacity *:duration-200">
        <PanelLeftClose className="rail:opacity-0" /><PanelLeftOpen className="opacity-0 rail:opacity-100" />
      </span>
      <span className={cn("whitespace-nowrap", railFade)}>Contraer menú</span>
    </button>
  ))
}

/** Cuántas cosas de Amigos esperan tu respuesta */
const Count = ({ n, className }: { n: number; className?: string }) => <span aria-hidden className={cn("num grid h-5 min-w-5 animate-pop place-items-center rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-foreground", className)}>{n > 9 ? "9+" : n}</span>

type PlannerProps = { initial: PlannerState; social: Social | null; userName: string; userEmail: string; userImage: string }
export function PlannerView(props: PlannerProps) {
  return <ToastProvider><Planner {...props} /></ToastProvider>
}

function Planner({ initial, social: initialSocial, userName, userEmail, userImage }: PlannerProps) {
  const { settings, loaded, replace: replaceSettings, set: setSetting } = useSettings()
  useKeyboard()
  const [tab, setTab] = useState<string>("hoy")
  // Cada vista vive en la dirección (?tab=…): Atrás y Adelante del navegador o del teléfono funcionan, y se puede recargar o compartir
  // `ver`: id de un elemento de esa vista al que hay que llevar (ver revealFromUrl en lib/utils)
  const go = useCallback((next: string, replace = false, ver?: string) => {
    setTab(next)
    const url = new URL(window.location.href)
    if (url.searchParams.get("tab") === next && !ver) return
    url.searchParams.set("tab", next)
    url.searchParams.delete("vista") // la sub-vista pertenece a la pestaña anterior
    url.searchParams.delete("con"); url.searchParams.delete("ajuste")
    if (ver) url.searchParams.set("ver", ver)
    else url.searchParams.delete("ver")
    // con una hoja abierta (crear un semestre), la sección nueva toma la entrada de la hoja: al cerrarse no se deshace el cambio
    window.history[replace || window.history.state?.sheet ? "replaceState" : "pushState"](null, "", url)
  }, [])
  const {
    status, retry, conflict, resolveConflict,
    semesters, switchSemester, createSemester, renameSemester, deleteSemester, setSemesterDates,
    subjects, setSubjects,
    classes, setClasses,
    grades, setGrades,
    exams, setExams,
    absences, setAbsences,
    subjectConfigs, setSubjectConfigs,
    teachers, setTeachers,
    kinds, setKinds,
    hidden: hiddenSubjectsByTab, setHidden: setHiddenSubjectsByTab,
  } = usePlanner(initial, userEmail)

  // Ajustes en la cuenta: lo que cambias aquí se sube con lo demás; lo que cambió en otro dispositivo se aplica aquí.
  // `synced` es lo último en que coincidieron, para saber de qué lado vino el cambio.
  const accountSettings = subjectConfigs[SETTINGS_ACCOUNT_KEY]?.settings
  const synced = useRef<string | null>(null)
  useEffect(() => {
    if (!loaded) return
    const here = JSON.stringify(settings)
    if (!accountSettings) { synced.current = here; setSubjectConfigs((prev) => withSettings(prev, settings)); return } // primera vez: suben los de este navegador
    // la altura de las filas del horario es de cada dispositivo (vive en la copia de este navegador): la de la cuenta no cuenta
    let account = { ...normalizeSettings(accountSettings), rowHeight: settings.rowHeight }
    if (synced.current === null) {
      // al abrir: colores propios que solo estaban guardados en este navegador se suman a los de la cuenta
      const extra = settings.customColors.filter((c) => !account.customColors.some((a) => a.bg.toLowerCase() === c.bg.toLowerCase()))
      if (extra.length) { account = { ...account, customColors: [...account.customColors, ...extra] }; setSubjectConfigs((prev) => withSettings(prev, account)) }
    }
    const there = JSON.stringify(account)
    if (there === here) synced.current = here
    else if (synced.current === null || there !== synced.current) { synced.current = there; replaceSettings(account) } // vino de la cuenta
    else { synced.current = here; setSubjectConfigs((prev) => withSettings(prev, settings)) } // cambió aquí
  }, [loaded, settings, accountSettings, replaceSettings, setSubjectConfigs])

  useEffect(() => { if (loaded) setTracking(settings.activity === "on") }, [loaded, settings.activity])

  // Modo enfoque: cada sesión suma sus minutos al registro del día
  const logStudy = useCallback((subjectId: string, minutes: number) => {
    const d = new Date()
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    setSubjectConfigs((prev) => withStudy(prev, addStudy(studyFromConfigs(prev), day, subjectId, minutes)))
    trackStudy(minutes)
  }, [setSubjectConfigs])
  const focus = useFocus(logStudy)
  // «Armar horario» (desde el PDF de la universidad) vive dentro de Horario; se abre desde ahí o desde Hoy
  const [planning, setPlanning] = useState(false)
  const [fechasOpen, setFechasOpen] = useState(false)
  const plan = planFromConfigs(subjectConfigs)
  const startPlanning = () => { setPlanning(true); go("horario") }

  // Amigos: sus planes también salen en Hoy, Horario y Agenda. Las dos ventanas (códigos y planes) se abren desde cualquier
  // sección; `open` va aparte del contenido para que no se vacíen mientras se cierran.
  const toast = useToast()
  const api = useSocial(initialSocial, (text) => (tab === "amigos" ? toast(text) : toast(text, () => go("amigos"), "Ver")))
  const avisos = useAvisos(api.social?.me) // si Amigos no cargó al abrir, se activa cuando cargue
  const me = api.social?.me
  const { toggle: toggleAvisos } = avisos

  // Días de la semana del horario: a una cuenta sin materias se le pregunta al entrar; a las que ya las tienen, un aviso
  // que no estorba. Una sola vez por cuenta (el ajuste se guarda en ella), en el dispositivo que sea
  const [preguntaSemana, setPreguntaSemana] = useState(false)
  const avisoSemana = useRef(false)
  useEffect(() => {
    if (!loaded || !accountSettings || avisoSemana.current) return
    if (settings.semanaPreguntada === "si" || normalizeSettings(accountSettings).semanaPreguntada === "si") return
    avisoSemana.current = true
    if (!subjects.length) { setPreguntaSemana(true); return }
    setSetting("semanaPreguntada", "si")
    toast("Ahora puedes ver tu semana con los 7 días siempre, o solo los que tienen clases.", () => {
      // directo a Ajustes → Horario: la dirección de una vez y el cambio de pestaña como si fuera «Atrás»
      const url = new URL(window.location.origin + window.location.pathname)
      url.searchParams.set("tab", "ajustes"); url.searchParams.set("ajuste", "horario")
      window.history.pushState(null, "", url)
      window.dispatchEvent(new PopStateEvent("popstate"))
    }, "Revisar")
  }, [loaded, accountSettings, settings.semanaPreguntada, subjects.length, setSetting, toast])
  useEffect(() => {
    const url = new URL(window.location.href), a = url.searchParams.get("avisos") // de vuelta de la app de Android (lib/android.ts)
    if (!a || !me || !loaded) return
    url.searchParams.delete("avisos")
    window.history.replaceState(window.history.state, "", url)
    const update = () => toast("Para activar los avisos hace falta la versión nueva de la app.", () => { window.location.href = APK }, "Descargar")
    if (a === "actualizar") update()
    // 1: vuelve la app 1.1, que podía dejar a Chrome con el permiso bloqueado; 2: de la 1.2 en adelante
    else void toggleAvisos(true, true).then((e) => (e && a === "1" ? update() : toast(e ?? "Listo: te avisaremos en este dispositivo.")))
  }, [me, loaded, toast, toggleAvisos])
  const [codeWin, setCodeWin] = useState<{ open: boolean; w: CodeWindow } | null>(null)
  const [planWin, setPlanWin] = useState<{ open: boolean; w: PlanWindow } | null>(null)
  const openCode = (w: CodeWindow) => setCodeWin({ open: true, w })
  const openPlan = (w: PlanWindow) => setPlanWin({ open: true, w })
  const closeCode = () => setCodeWin((c) => c && { ...c, open: false })
  const importSchedule: ImportSchedule = (pack, mode, from, links, semester) => {
    const put = (p: { subjects: typeof subjects; classes: typeof classes }) => { setSubjects(p.subjects); setClasses(p.classes) }
    // "clean": se van tus materias que no vienen en el horario, con todo lo suyo (igual que al eliminar una materia)
    const gone = new Set(mode === "clean" ? subjects.filter((s) => !Object.values(links).includes(s.id)).map((s) => s.id) : [])
    const keep = <T,>(o: Record<string, T>) => Object.fromEntries(Object.entries(o).filter(([id]) => !gone.has(id)))
    const before = { subjects, classes, grades, exams, absences, configs: Object.fromEntries(Object.entries(subjectConfigs).filter(([id]) => gone.has(id))) }
    closeCode()
    setPlanning(false)
    const undo = semester ? createSemester(semester, mergeSchedule({ subjects: [], classes: [] }, pack, "replace", COLORS_PALETTE)) : () => {
      put(before)
      if (gone.size) { setGrades(before.grades); setExams(before.exams); setAbsences(before.absences); setSubjectConfigs((prev) => ({ ...prev, ...before.configs })) }
    }
    if (!semester) put(mergeSchedule({ subjects: subjects.filter((s) => !gone.has(s.id)), classes }, pack, mode === "add" ? "add" : "replace", COLORS_PALETTE, links))
    if (gone.size) { setGrades(keep); setExams((p) => p.filter((e) => !gone.has(e.subjectId))); setAbsences((p) => p.filter((a) => !gone.has(a.subjectId))); setSubjectConfigs(keep) }
    setTimeout(() => go("horario"), 250) // la ventana retira su entrada del historial al cerrarse: se navega después
    toast(semester ? `Creaste ${semester} con el horario de ${from}.` : `Copiaste el horario de ${from}.`, undo)
  }

  // Precarga el resto de pestañas cuando el navegador está libre (salvo con ahorro de datos): al cambiar de pestaña ya están listas.
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    const run = () => Object.values(tabLoaders).forEach((load) => load())
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number; cancelIdleCallback?: (id: number) => void }
    if (w.requestIdleCallback) { const id = w.requestIdleCallback(run); return () => w.cancelIdleCallback?.(id) }
    const id = window.setTimeout(run, 1500)
    return () => window.clearTimeout(id)
  }, [])

  // Abrir en la pestaña elegida en Ajustes (solo la primera vez que se leen los ajustes)
  useEffect(() => {
    if (!loaded) return
    // los atajos del icono (/?tab=examenes) mandan sobre la pestaña de inicio elegida en Ajustes
    const wanted = tabFromUrl()
    // enlace de un amigo (/?tab=amigos&codigo=…): se abre una vez y sale de la dirección
    const code = new URLSearchParams(window.location.search).get("codigo")
    if (code) {
      const url = new URL(window.location.href)
      url.searchParams.delete("codigo")
      window.history.replaceState(null, "", url)
      if (CODE_RE.test(code)) openCode({ kind: "codigo", code })
    }
    if (wanted && new URLSearchParams(window.location.search).get("vista")) go(wanted, true)
    else if (wanted) setTab(wanted)
    else go(settings.startTab, true)
    const onPop = () => setTab(tabFromUrl() ?? settings.startTab)
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded])

  // Sesión siempre verificada: al volver a la pestaña se consulta al servidor y, si ya no hay sesión
  // (cerrada aquí o en otro dispositivo), se va al login. «Atrás» tras cerrar sesión no muestra la página cacheada.
  useEffect(() => {
    let last = 0
    const check = async () => {
      if (document.visibilityState !== "visible") return
      if (Date.now() - last < 20_000) return // no más de una consulta cada 20 s al ir y venir entre apps
      last = Date.now()
      try {
        const r = await fetch("/api/auth/get-session", { cache: "no-store" })
        const d = r.ok ? await r.json() : null
        if (!d?.session) { await clearOfflineCache(); window.location.replace("/sign-in") }
      } catch {} // sin red: se vuelve a comprobar en la próxima visita
    }
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload() }
    document.addEventListener("visibilitychange", check)
    window.addEventListener("pageshow", onShow)
    return () => { document.removeEventListener("visibilitychange", check); window.removeEventListener("pageshow", onShow) }
  }, [])

  // Atajos de teclado en escritorio: 1–9 y 0 cambian de pestaña
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || el?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return
      const item = /^\d$/.test(e.key) && NAV_ITEMS[(Number(e.key) + 9) % 10]
      if (item) go(item.value)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  // Materias ocultas por pestaña: viven en el planner (base de datos), así se ven igual en todos los dispositivos
  function toggleHidden(tabKey: keyof HiddenMap, subjectId: string) {
    setHiddenSubjectsByTab((prev) => {
      const current = prev[tabKey]
      const next = current.includes(subjectId)
        ? current.filter((id) => id !== subjectId)
        : [...current, subjectId]
      return { ...prev, [tabKey]: next }
    })
  }

  const [promedio, setPromedio] = useState<boolean | null>(null) // «Créditos y promedio»: null = aún no se ha abierto
  const openPromedio = () => setPromedio(true)

  const hiddenCount = Object.values(hiddenSubjectsByTab).reduce((n, ids) => n + ids.length, 0)

  // Aviso de conexión: sin red la app sigue abierta y los cambios se envían al volver
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine)
    sync()
    window.addEventListener("online", sync); window.addEventListener("offline", sync)
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync) }
  }, [])

  const [android, setAndroid] = useState(false)
  useEffect(() => { if (loaded) setAndroid(enAndroid()) }, [loaded])

  const inSettings = tab === "ajustes"
  const appVieja = useAppVieja()
  // el engranaje del móvil vuelve a la vista desde la que se abrió Ajustes
  const beforeSettings = useRef("hoy")
  if (!inSettings) beforeSettings.current = tab
  // en móvil/tablet «Materias» queda activo en Notas, Faltas, Profesores y Mis materias, y vuelve a la última que viste
  const inMaterias = MATERIAS_GROUP.includes(tab)
  const lastMaterias = useRef("notas") // la primera vez abre Notas: lo que más se consulta; la lista de materias se arma una vez
  if (inMaterias) lastMaterias.current = tab
  const isActive = (value: string) => value === tab || (value === "notas" && inMaterias)
  // Al tocar una sección, la barra responde al instante y el contenido nuevo se arma justo después, sin
  // bloquear el toque (en un celular sencillo armar una pestaña puede tardar). Si tocas otra antes, se salta.
  const view = useDeferredValue(tab)
  const viewInSettings = view === "ajustes"

  // Cada sección recuerda hasta dónde bajaste: al volver sigues ahí, y una que no has abierto empieza arriba
  // (antes todas compartían la misma posición: bajar en Ajustes y volver te dejaba abajo en la otra sección).
  // La app lleva la cuenta, no el navegador, para que «Atrás» no la mueva por su lado.
  const scrollOf = useRef<Record<string, number>>({})
  const shownView = useRef(view)
  const restoring = useRef(false)
  useEffect(() => {
    window.history.scrollRestoration = "manual"
    const onScroll = () => { if (!restoring.current) scrollOf.current[shownView.current] = window.scrollY }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])
  // antes de pintar la sección nueva, para que no se vea un instante en la posición de la anterior
  useLayoutEffect(() => {
    if (shownView.current === view) return
    const from = scrollOf.current[shownView.current] ?? 0
    shownView.current = view
    // con ?ver= la sección lleva ella misma al elemento pedido (revealFromUrl): no se interfiere
    if (new URLSearchParams(window.location.search).has("ver")) return
    const target = scrollOf.current[view] ?? 0
    if (!target && !from) return // ya está arriba: moverla obligaría a calcular la página entera dos veces
    window.scrollTo(0, target)
    if (target === 0) return
    // Durante un cuadro la sección anterior sigue encima de la nueva (las pestañas la quitan después) y la nueva
    // puede crecer en sus primeros cuadros: al cambiar el alto, el navegador movería la posición. Se sostiene
    // ~0,4 s (hasta 1 s si aún no alcanza) y se suelta en cuanto tocas la pantalla.
    restoring.current = true
    const t0 = performance.now()
    let raf = 0
    const done = () => {
      cancelAnimationFrame(raf); restoring.current = false
      scrollOf.current[view] = window.scrollY
      window.removeEventListener("touchstart", done); window.removeEventListener("wheel", done); window.removeEventListener("keydown", done)
    }
    const step = () => {
      if (Math.abs(window.scrollY - target) > 1) window.scrollTo(0, target)
      const t = performance.now() - t0
      if ((t > 400 && Math.abs(window.scrollY - target) <= 1) || t > 1000) done()
      else raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    window.addEventListener("touchstart", done, { passive: true }); window.addEventListener("wheel", done, { passive: true }); window.addEventListener("keydown", done)
    return done
  }, [view])
  const [imgFailed, setImgFailed] = useState(false)
  const initialLetter = (userName || userEmail || "?").trim().charAt(0).toUpperCase()
  const firstName = userName ? userName.split(" ")[0] : ""
  // se calcula tras montar para evitar diferencias servidor/cliente por zona horaria
  const clock = useClock() // el mismo reloj de Hoy y Horario: se pone al día al volver a la pestaña (antes se leía una vez al abrir)
  const today = clock ? clock.toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" }) : ""

  const mainRef = useRef<HTMLElement>(null) // el menú lateral la desliza al contraerse (ver Rail)

  // al cambiar de semestre se avisa cuál se ve ahora, con la vuelta a la mano
  const switchRef = useRef(switchSemester)
  switchRef.current = switchSemester
  function changeSemester(id: string) {
    if (id === semesters.activeId) return
    const from = semesters.list.find((s) => s.id === semesters.activeId), to = semesters.list.find((s) => s.id === id)
    setPlanning(false)
    switchSemester(id)
    toast(`Ahora ves el semestre ${to?.name}.`, () => switchRef.current(semesters.activeId), `Volver a ${from?.name}`)
  }
  // al guardar las fechas se dice qué pasa hoy con ellas
  function guardarFechas(d?: string, h?: string) {
    setSemesterDates(semesters.activeId, d, h)
    const vac = enVacaciones({ id: "", name: "", desde: d, hasta: h }, ymd(new Date()))
    toast(d && h ? `Listo: clases del ${diaMes(d)} al ${diaMes(h)}. ${vac ? "Hoy estás de vacaciones." : "Hoy estás en clases."}` : "Listo: tus clases salen todas las semanas.")
  }
  // terminado el semestre, empezar el siguiente es un toque: tus planes personales pasan contigo
  function nuevoSemestre() {
    const name = nextSemesterName(activeSemester(semesters)?.name ?? "")
    const undo = createSemester(name)
    setPlanning(false); go("horario"); setFechasOpen(true)
    if (undo) toast(`Empezaste ${name}. Tus planes personales pasaron contigo.`, undo)
  }
  const semesterSwitcher = (sidebar = false) => (
    <SemesterSwitcher className="max-sm:max-w-32" sidebar={sidebar} semesters={semesters} activeSubjectCount={subjects.length}
      onSwitch={changeSemester}
      onCreate={(name) => { createSemester(name); setPlanning(false); go("horario"); setFechasOpen(true) }} // semestre nuevo = horario vacío: Horario muestra las formas de llenarlo
      onRename={renameSemester} onDelete={deleteSemester} />
  )

  const navButton = (item: NavItem, compact: boolean, rail = false) => {
    const active = compact ? isActive(item.value) : item.value === tab
    const running = item.value === "enfoque" && focus.run
    const pending = item.value === "amigos" ? api.pending : 0
    return (
      <button
        key={item.value + (compact ? "-m" : "")}
        type="button"
        onClick={() => go(compact && item.value === "notas" ? lastMaterias.current : item.value)}
        aria-current={active ? "page" : undefined}
        title={!compact && rail ? item.label : undefined}
        className={cn(
          compact
            ? cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[13px] font-medium leading-tight tracking-tight transition-colors md:w-[4.5rem] md:flex-none md:py-2", active && "tight:flex-[2]")
            : rowBtn,
          active ? "text-brand" : "text-muted-foreground hover:text-foreground"
        )}
      >
        {!compact && rowBg(active)}
        {compact ? (
          <span className={cn("grid h-8 w-14 place-items-center rounded-full transition-[background-color,scale] duration-200", active ? "bg-brand/10" : "scale-95")}>
            {running ? <FocusNavBadge focus={focus} size={30} /> : <item.icon className="size-[22px]" />}
          </span>
        ) : running && rail ? (
          <span className="-mx-[5px] grid size-[30px] shrink-0 place-items-center"><FocusNavBadge focus={focus} size={30} /></span>
        ) : <span className="relative shrink-0"><item.icon className="size-5" />{pending > 0 && <span aria-hidden className={cn("absolute -right-1 -top-1 size-2.5 rounded-full bg-brand ring-2 ring-sidebar transition-opacity duration-200", !rail && "opacity-0")} />}</span>}
        {compact ? <span className={cn("max-w-full truncate", !active && "tight:sr-only")}>{item.label}</span> : <span className={cn("flex-1 whitespace-nowrap text-left", railFade)}>{item.label}{pending > 0 && <span className="sr-only">, {pending} por responder</span>}</span>}
        {!compact && (running ? (
          <FocusClock run={focus.run!} className="num rounded-md bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand rail:hidden" />
        ) : pending ? <Count n={pending} className="rail:hidden" /> : (
          <kbd className="num hidden px-1 text-xs text-muted-foreground/70 xl:pointer-fine:block rail:hidden">{(NAV_ITEMS.indexOf(item) + 1) % 10}</kbd>
        ))}
      </button>
    )
  }

  return (
    // overflow-x-clip: mientras la página se desliza, lo que sobresale no abre una barra de desplazamiento lateral
    <div className="lg:flex lg:overflow-x-clip">
      {/* PC: barra lateral. El aside reserva el ancho (cambia de golpe). El panel (fondo, borde y recorte) se corre a la
          izquierda y su contenido, lo mismo a la derecha: los íconos quedan quietos y el borde barre los textos, que se
          desvanecen. Solo transform: nada se reacomoda ni se vuelve a dibujar en cada cuadro. */}
      <Rail main={mainRef}>{(rail, toggleButton) => (
      <aside className="sticky top-0 z-20 hidden h-dvh w-64 shrink-0 rail:w-21 lg:block">
        <div className="absolute inset-y-0 left-0 w-64 overflow-hidden bg-sidebar shadow-[inset_-1px_0_0_var(--border)] transition-[translate] duration-240 ease-out-soft rail:-translate-x-43">
          <div className="relative isolate flex h-full w-64 flex-col gap-2 p-5 short:py-3 transition-[translate] duration-240 ease-out-soft rail:translate-x-43">
            <div className="mb-4 flex items-center gap-3 px-0.5 short:mb-1 tiny:hidden">
              <LogoMark />
              <div className={railFade}>
                <p className="font-semibold leading-tight">Mi semestre</p>
                <p className="text-xs text-muted-foreground">Tu agenda de la universidad</p>
              </div>
            </div>
            <div className="-mt-1 mb-2 short:mb-0 tiny:mt-0">{semesterSwitcher(true)}</div>
            {/* Con poca altura las filas se encogen (hasta min-h-7) para que todo quepa; solo se desplaza con un zoom extremo */}
            <nav aria-label="Secciones" className="-m-1 flex min-h-0 flex-col gap-1 overflow-y-auto overflow-x-hidden p-1 short:gap-0">
              {NAV_ITEMS.filter((n) => !MATERIAS_GROUP.includes(n.value) && n.value !== "ajustes").map((item) => navButton(item, false, rail))}
              <p className={cn("mt-3 mb-0.5 shrink-0 px-3 text-xs short:mt-1.5 font-semibold text-muted-foreground", railFade)}>Materias</p>
              {NAV_ITEMS.filter((n) => MATERIAS_GROUP.includes(n.value)).map((item) => navButton(item, false, rail))}
              <span className="mt-3 short:mt-1.5" />
              {navButton(nav("ajustes"), false, rail)}
            </nav>
            <div className="mt-auto"><SaveLine status={status} offline={offline} onRetry={retry} rail={rail} /></div>
            {toggleButton}
          </div>
        </div>
      </aside>
      )}</Rail>

      <main ref={mainRef} className="pb-nav mx-auto w-full max-w-6xl overflow-x-clip px-4 sm:px-6 md:pl-28 lg:px-10 lg:pt-10">
        {/* Móvil y tablet: barra superior fija y compacta (sección · enfoque en curso · semestre · cuenta) */}
        <div className="sticky top-0 z-30 -mx-4 mb-4 border-b bg-background px-4 pt-[env(safe-area-inset-top)] sm:-mx-6 sm:px-6 lg:hidden">
          <div className="flex h-14 items-center gap-2">
            {inSettings && (
              <button type="button" onClick={() => go(beforeSettings.current)} aria-label="Volver" className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full active:bg-muted">
                <ArrowLeft className="size-5" />
              </button>
            )}
            <p className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight tight:text-base">{TITLES[tab] ?? "Mi semestre"}</p>
            {focus.run && tab !== "enfoque" && <FocusPill run={focus.run} onOpen={() => focus.setOpen(true)} />}
            {/* en el celular, mientras corre el enfoque su reloj ocupa el sitio del semestre */}
            {/* en Ajustes sobran: el semestre tiene su fila ahí, y con la flecha de volver el título no cabría */}
            <div className={cn("contents", (focus.run && tab !== "enfoque" || inSettings) && "max-sm:hidden")}>{semesterSwitcher()}</div>
            <button type="button" onClick={() => go("amigos")} hidden={inSettings} aria-current={tab === "amigos" ? "page" : undefined} aria-label={api.pending ? `Amigos, ${api.pending} por responder` : "Amigos"}
              className={cn("relative grid size-11 shrink-0 place-items-center rounded-full border transition-colors active:bg-muted", tab === "amigos" ? "border-brand/50 bg-brand/15 text-brand" : "border-foreground/20 bg-muted text-foreground")}>
              <Users className="size-5" />
              {api.pending > 0 && <Count n={api.pending} className="absolute -right-0.5 top-0 ring-2 ring-background" />}
            </button>
            <button
              type="button"
              onClick={() => go(inSettings ? beforeSettings.current : "ajustes")}
              aria-label={inSettings ? "Cerrar ajustes" : `Tu cuenta y ajustes${appVieja ? ", hay una versión nueva de la app" : ""}`}
              aria-pressed={inSettings}
              className="relative ml-0.5 grid size-11 shrink-0 place-items-center rounded-full"
            >
              {appVieja && !inSettings && <span aria-hidden className="absolute right-0.5 top-0.5 z-10 size-3 rounded-full bg-brand ring-2 ring-background" />}
              {/* el engranaje dice que tu foto abre Ajustes */}
              <span aria-hidden className="absolute bottom-0 right-0 z-10 grid size-5 place-items-center rounded-full border bg-card text-foreground"><Settings className="size-3.5" /></span>
              <span className={cn("grid size-10 place-items-center overflow-hidden rounded-full text-sm font-semibold ring-2 transition", inSettings ? "ring-brand" : "ring-foreground/20")}>
                {userImage && !imgFailed
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={userImage} alt="" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} className="size-full object-cover" />
                  : <span className="grid size-full place-items-center bg-brand text-brand-foreground">{initialLetter}</span>}
              </span>
            </button>
          </div>
        </div>

        {conflict && (
          <div role="alert" className="mb-4 rounded-xl border border-warning/40 bg-warning/10 p-4">
            <p className="font-semibold">Hay cambios de este dispositivo que no se subieron</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Los hiciste el {new Date(conflict.at).toLocaleString("es-CO", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}, sin conexión.
              Mientras tanto tu cuenta cambió desde otro lugar. Elige qué versión conservar; la otra se descarta.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button onClick={() => resolveConflict(true)}>Usar los de este dispositivo</Button>
              <Button variant="outline" onClick={() => resolveConflict(false)}>Quedarme con la cuenta</Button>
            </div>
          </div>
        )}

        {(offline || status === "error") && (
          <div role="status" className="mb-4 flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2.5 text-sm lg:hidden">
            {status === "error" && !offline ? <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" /> : <WifiOff className="mt-0.5 size-5 shrink-0 text-warning" />}
            <span className="flex-1">
              {status === "error" && !offline
                ? "No se pudieron guardar tus últimos cambios. Siguen en este dispositivo; se reintenta solo."
                : "Sin conexión. Puedes seguir usando la app: lo que cambies se guarda en este dispositivo y se sube solo al volver internet."}
            </span>
            {status === "error" && !offline && <button type="button" onClick={retry} className="-my-1 h-9 shrink-0 rounded-md px-2 font-semibold underline-offset-4 hover:underline">Reintentar</button>}
          </div>
        )}

        {/* Saludo: solo en Hoy y en Ajustes; las demás vistas abren directo con su propio título */}
        {(view === "hoy" || viewInSettings) && (
          <header className={cn("mb-5 lg:mb-8", viewInSettings && "max-lg:hidden")}>
            <h1 className="text-2xl font-semibold tracking-tight text-balance lg:text-3xl">
              {viewInSettings ? "Ajustes" : firstName ? `Hola, ${firstName}` : "Mi semestre"}
            </h1>
            <p className="mt-0.5 min-h-5 text-sm text-muted-foreground first-letter:uppercase">
              {viewInSettings ? "Se guardan en tu cuenta: los ves igual en el teléfono y en el computador" : today}
            </p>
          </header>
        )}

        {MATERIAS_GROUP.includes(view) && (
          <div className="mb-4 lg:hidden">
            {/* cada botón mide según su texto: los cuatro caben hasta en 320 px */}
            <div className="flex gap-0.5 rounded-xl bg-muted p-1 tight:flex-wrap" role="group" aria-label="Qué ver de tus materias">
              {/* solo texto: con la letra grande del teléfono, un icono al lado cortaría «Profesores» */}
              {[{ v: "notas", label: "Notas" }, { v: "faltas", label: "Faltas" }, { v: "materias", label: "Mis materias" }, { v: "profesores", label: "Profesores" }].map(({ v, label }) => (
                <button key={v} type="button" aria-pressed={tab === v} onClick={() => go(v, true)}
                  className={cn("flex h-11 min-w-0 flex-auto items-center justify-center rounded-lg px-1 text-sm font-semibold transition-colors max-[359px]:px-0 max-[359px]:text-[13px] tight:px-3", tab === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <Tabs value={view} onValueChange={(v) => go(String(v))} className="w-full">
          <TabsContent value="hoy" className="animate-rise">
            <HoyTab
              subjects={subjects}
              classes={classes}
              grades={grades}
              exams={exams}
              absences={absences}
              subjectConfigs={subjectConfigs}
              hiddenNotas={hiddenSubjectsByTab.notas}
              onNavigate={(t, ver) => go(t, false, ver)}
              plans={api.plans}
              onOpenPlan={(plan) => openPlan({ plan })}
              onFocus={() => go("enfoque")}
              onPlan={startPlanning}
            />
          </TabsContent>
          <TabsContent value="enfoque" className="animate-rise">
            <FocusTab focus={focus} subjects={subjects} subjectConfigs={subjectConfigs} onGoal={(g) => setSubjectConfigs((prev) => withStudyGoal(prev, g))} />
          </TabsContent>
          <TabsContent value={HORARIO_HOST.includes(view) ? view : "horario"} className="animate-rise">
            <HorarioTab
              view={view === "materias" || view === "profesores" ? view : "semana"}
              onView={(v) => go(v === "semana" ? "horario" : v)}
              subjects={subjects}
              setSubjects={setSubjects}
              classes={classes}
              setClasses={setClasses}
              setGrades={setGrades}
              exams={exams}
              kinds={kinds}
              onNavigate={(t, ver) => go(t, false, ver)}
              setExams={setExams}
              setAbsences={setAbsences}
              setSubjectConfigs={setSubjectConfigs}
              semesters={semesters}
              teachers={teachers}
              setTeachers={setTeachers}
              plan={plan}
              planning={planning}
              setPlanning={setPlanning}
              plans={api.plans}
              onOpenPlan={(plan) => openPlan({ plan })}
              onCode={openCode}
              hidden={hiddenSubjectsByTab}
              onToggleHidden={toggleHidden}
              onPromedio={openPromedio}
              onFechas={() => setFechasOpen(true)}
              onNuevoSemestre={nuevoSemestre}
            />
          </TabsContent>
          <TabsContent value="notas" className="animate-rise">
            <NotasTab
              subjects={subjects}
              grades={grades}
              setGrades={setGrades}
              absences={absences}
              subjectConfigs={subjectConfigs}
              setSubjectConfigs={setSubjectConfigs}
              hiddenSubjects={hiddenSubjectsByTab.notas}
              onToggleHidden={(id) => toggleHidden("notas", id)}
              onGoMaterias={(id) => go("materias", false, id)}
              onPromedio={openPromedio}
            />
          </TabsContent>
          <TabsContent value="examenes" className="animate-rise">
            <ExamenesTab
              subjects={subjects}
              exams={exams}
              setExams={setExams}
              kinds={kinds}
              setKinds={setKinds}
              plans={api.plans}
              onOpenPlan={(plan) => openPlan({ plan })}
              hiddenSubjects={hiddenSubjectsByTab.examenes}
              onToggleHidden={(id) => toggleHidden("examenes", id)}
            />
          </TabsContent>
          <TabsContent value="faltas" className="animate-rise">
            <FaltasTab
              subjects={subjects}
              absences={absences}
              classes={classes}
              setAbsences={setAbsences}
              subjectConfigs={subjectConfigs}
              setSubjectConfigs={setSubjectConfigs}
              hiddenSubjects={hiddenSubjectsByTab.faltas}
              onToggleHidden={(id) => toggleHidden("faltas", id)}
              onGoMaterias={(id) => go("materias", false, id)}
            />
          </TabsContent>
          <TabsContent value="amigos" className="animate-rise">
            <AmigosTab api={api} avisos={avisos} subjects={subjects} semesters={semesters} classes={classes} onCode={openCode} onPlan={openPlan} onImport={importSchedule} />
          </TabsContent>
          <TabsContent value="ajustes">
            <SettingsTab
              userName={userName}
              userEmail={userEmail}
              userImage={userImage}
              avisos={avisos}
              hiddenCount={hiddenCount}
              onShowHidden={() => setHiddenSubjectsByTab(NO_HIDDEN)}
              onPromedio={openPromedio}
              semester={semesterSwitcher()}
              semesterId={semesters.activeId}
              activeSemester={activeSemester(semesters)}
              onFechas={() => setFechasOpen(true)}
            />
          </TabsContent>
        </Tabs>

        <footer className={cn("mt-10 text-center text-xs text-muted-foreground", !viewInSettings && "hidden")}>
          <p>Por Manuel Gutiérrez. Todos los derechos reservados.</p>
        </footer>

        {android && <WidgetsAndroid />}
        {promedio !== null && <PromedioSheet open={promedio} onClose={() => setPromedio(false)} subjects={subjects} setSubjects={setSubjects} grades={grades} hiddenNotas={hiddenSubjectsByTab.notas} />}
        <PreguntaSemana open={preguntaSemana} onPick={(v) => {
          setPreguntaSemana(false)
          replaceSettings({ ...settings, ...(v && { semana: v }), semanaPreguntada: "si" })
        }} />
        {fechasOpen && activeSemester(semesters) && <FechasSemestre semester={activeSemester(semesters)!} onClose={() => setFechasOpen(false)} onSave={guardarFechas} />}
        {codeWin && <CodeDialogs open={codeWin.open} window={codeWin.w} onClose={closeCode} api={api} subjects={subjects} semesters={semesters} hasClasses={classes.length > 0} onImport={importSchedule} />}
        {planWin && <PlanDialog open={planWin.open} window={planWin.w} api={api} mine={myBlocks(subjects, enVacaciones(activeSemester(semesters), ymd(new Date())) ? [] : classes)} onClose={() => setPlanWin((p) => p && { ...p, open: false })} onToast={toast} />}

        <FocusOverlay focus={focus} subjects={subjects} subjectConfigs={subjectConfigs} />
      </main>

      {/* Tablet: riel lateral con icono y etiqueta */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-24 flex-col items-center gap-1 border-r bg-sidebar py-4 md:flex lg:hidden">
        <LogoMark className="mb-4 size-10" />
        <nav aria-label="Secciones" className="flex flex-col items-center gap-1">
          {MOBILE_ITEMS.map((item) => navButton(item, true))}
        </nav>
      </aside>

      {/* Móvil: barra inferior anclada al borde (no tapa el contenido) */}
      <nav className="kb-hide task-hide fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Secciones">
        <div className="mx-auto flex min-h-16 max-w-md">
          {MOBILE_ITEMS.map((item) => navButton(item, true))}
        </div>
      </nav>
    </div>
  )
}
