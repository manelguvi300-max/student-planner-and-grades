"use client"

import { useState, useEffect, useLayoutEffect, useCallback, useRef, useDeferredValue } from "react"
import { useFocus, FocusTab, FocusOverlay, FocusNavBadge, FocusClock, FocusPill } from "@/components/focus"
import { CalendarDays, GraduationCap, ClipboardList, UserX, House, Settings, WifiOff, Timer, Check, Loader2, CloudOff, AlertCircle, BookCheck, BookOpen, Users, Pencil, ChevronRight, type LucideIcon } from "lucide-react"
import { clearOfflineCache } from "@/components/sw-register"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { HoyTab } from "@/components/hoy-tab"
import { NO_HIDDEN, SETTINGS_ACCOUNT_KEY, addStudy, planFromConfigs, studyFromConfigs, withSettings, withStudy, withStudyGoal, type HiddenMap } from "@/lib/horario-data"
import dynamic from "next/dynamic"
import type { PlannerState } from "@/app/actions/planner"
import { SemesterSwitcher } from "@/components/semester-switcher"
import { usePlanner, type SaveStatus } from "@/lib/use-planner"
import { ToastProvider } from "@/components/toast"
import { Button } from "@/components/ui/button"
import { normalizeSettings, useSettings } from "@/lib/settings"
import { useKeyboard } from "@/lib/use-keyboard"
import { cn } from "@/lib/utils"

// Cada pestaña se descarga aparte (la primera carga pesa menos) y el resto se precarga en segundo plano al quedar libre el navegador.
const tabLoaders = {
  horario: () => import("@/components/horario-tab").then((m) => m.HorarioTab),
  notas: () => import("@/components/notas-tab").then((m) => m.NotasTab),
  examenes: () => import("@/components/examenes-tab").then((m) => m.ExamenesTab),
  faltas: () => import("@/components/faltas-tab").then((m) => m.FaltasTab),
  ajustes: () => import("@/components/settings-tab").then((m) => m.SettingsTab),
}
const TabSkeleton = () => <div aria-hidden className="h-64 animate-pulse rounded-xl bg-muted/40" />
const HorarioTab = dynamic(tabLoaders.horario, { loading: TabSkeleton })
const NotasTab = dynamic(tabLoaders.notas, { loading: TabSkeleton })
const ExamenesTab = dynamic(tabLoaders.examenes, { loading: TabSkeleton })
const FaltasTab = dynamic(tabLoaders.faltas, { loading: TabSkeleton })
const SettingsTab = dynamic(tabLoaders.ajustes, { loading: TabSkeleton })

type NavItem = { value: string; label: string; icon: LucideIcon }
// Escritorio: lista completa (atajos 1–9). Notas, Faltas, Profesores y Mis materias van bajo el título «Materias».
const NAV_ITEMS: NavItem[] = [
  { value: "hoy", label: "Hoy", icon: House },
  { value: "horario", label: "Horario", icon: CalendarDays },
  { value: "examenes", label: "Agenda", icon: ClipboardList },
  { value: "enfoque", label: "Enfoque", icon: Timer },
  { value: "notas", label: "Notas", icon: BookCheck },
  { value: "faltas", label: "Faltas", icon: UserX },
  { value: "profesores", label: "Profesores", icon: Users },
  { value: "materias", label: "Mis materias", icon: BookOpen },
  { value: "ajustes", label: "Ajustes", icon: Settings },
]
const TAB_KEYS = NAV_ITEMS.map((n) => n.value)
// Todo lo que se lleva por materia: en el celular es un solo destino («Materias») con selector arriba
const MATERIAS_GROUP = ["notas", "faltas", "profesores", "materias"]
// Materias y Profesores las muestra HorarioTab (comparten con el horario la ventana de clase)
const HORARIO_HOST = ["horario", "materias", "profesores"]
const nav = (v: string) => NAV_ITEMS.find((n) => n.value === v)!
// Móvil y tablet: cinco destinos del mismo estilo
const MOBILE_ITEMS: NavItem[] = [nav("hoy"), nav("horario"), nav("examenes"), { value: "notas", label: "Materias", icon: BookOpen }, nav("enfoque")]
const TITLES: Record<string, string> = { hoy: "Hoy", horario: "Horario", examenes: "Agenda", enfoque: "Enfoque", ajustes: "Ajustes", notas: "Materias", faltas: "Materias", profesores: "Materias", materias: "Materias" }
const tabFromUrl = () => {
  const q = new URLSearchParams(window.location.search)
  const t = q.get("tab"), v = q.get("vista")
  if (t === "horario" && (v === "materias" || v === "profesores")) return v // enlaces de antes: ?tab=horario&vista=materias
  return t && TAB_KEYS.includes(t) ? t : null
}

/** Estado del guardado, en una línea (barra lateral en PC). */
function SaveLine({ status, offline, onRetry }: { status: SaveStatus; offline: boolean; onRetry: () => void }) {
  const st = offline && status !== "error" ? "offline" : status
  return (
    <p role="status" className="flex min-h-10 items-center gap-2 px-2 text-xs text-muted-foreground">
      {st === "saved" && <><Check className="size-4 text-success" />Todo guardado</>}
      {st === "saving" && <><Loader2 className="size-4 animate-spin" />Guardando…</>}
      {st === "offline" && <><CloudOff className="size-4" />Sin conexión: se guarda en este equipo</>}
      {st === "error" && <><AlertCircle className="size-4 text-destructive" /><span className="flex-1">No se pudo guardar</span>
        <button type="button" onClick={onRetry} className="h-8 rounded-md px-2 font-semibold text-foreground underline-offset-4 hover:underline">Reintentar</button></>}
    </p>
  )
}


export function PlannerView(props: { initial: PlannerState; userName: string; userEmail: string; userImage: string }) {
  return <ToastProvider><Planner {...props} /></ToastProvider>
}

function Planner({ initial, userName, userEmail, userImage }: { initial: PlannerState; userName: string; userEmail: string; userImage: string }) {
  const { settings, loaded, replace: replaceSettings } = useSettings()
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
    if (ver) url.searchParams.set("ver", ver)
    else url.searchParams.delete("ver")
    window.history[replace ? "replaceState" : "pushState"](null, "", url)
  }, [])
  const {
    status, retry, conflict, resolveConflict,
    semesters, switchSemester, createSemester, renameSemester, deleteSemester,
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
    let account = normalizeSettings(accountSettings)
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

  // Modo enfoque: cada sesión suma sus minutos al registro del día
  const logStudy = useCallback((subjectId: string, minutes: number) => {
    const d = new Date()
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
    setSubjectConfigs((prev) => withStudy(prev, addStudy(studyFromConfigs(prev), day, subjectId, minutes)))
  }, [setSubjectConfigs])
  const focus = useFocus(logStudy)
  // «Armar horario» (desde el PDF de la universidad) vive dentro de Horario; se abre desde ahí, desde Hoy o al crear un semestre
  const [planning, setPlanning] = useState(false)
  const plan = planFromConfigs(subjectConfigs)
  const startPlanning = () => { setPlanning(true); go("horario") }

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

  // Atajos de teclado en escritorio: 1–7 cambian de pestaña
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (e.ctrlKey || e.metaKey || e.altKey || el?.closest("input, textarea, select, [contenteditable], [role=dialog]")) return
      const item = NAV_ITEMS[Number(e.key) - 1]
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

  const hiddenCount = Object.values(hiddenSubjectsByTab).reduce((n, ids) => n + ids.length, 0)

  // Aviso de conexión: sin red la app sigue abierta y los cambios se envían al volver
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    const sync = () => setOffline(!navigator.onLine)
    sync()
    window.addEventListener("online", sync); window.addEventListener("offline", sync)
    return () => { window.removeEventListener("online", sync); window.removeEventListener("offline", sync) }
  }, [])

  const inSettings = tab === "ajustes"
  // el engranaje del móvil vuelve a la vista desde la que se abrió Ajustes
  const beforeSettings = useRef("hoy")
  if (!inSettings) beforeSettings.current = tab
  // en móvil/tablet «Materias» queda activo en Notas, Faltas, Profesores y Mis materias, y vuelve a la última que viste
  const inMaterias = MATERIAS_GROUP.includes(tab)
  const lastMaterias = useRef("notas")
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
    shownView.current = view
    // con ?ver= la sección lleva ella misma al elemento pedido (revealFromUrl): no se interfiere
    if (new URLSearchParams(window.location.search).has("ver")) return
    const target = scrollOf.current[view] ?? 0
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
  const [today, setToday] = useState("")
  useEffect(() => {
    setToday(new Date().toLocaleDateString("es-CO", { weekday: "long", day: "numeric", month: "long" }))
  }, [])

  const semesterSwitcher = (
    <SemesterSwitcher className="max-w-28 sm:max-w-44 lg:max-w-full" semesters={semesters} activeSubjectCount={subjects.length}
      onSwitch={(id) => { setPlanning(false); switchSemester(id) }}
      onCreate={(name) => { createSemester(name); startPlanning() }} // semestre nuevo = horario vacío: se arranca armándolo
      onRename={renameSemester} onDelete={deleteSemester} />
  )

  const navButton = (item: NavItem, compact: boolean) => {
    const active = compact ? isActive(item.value) : item.value === tab
    const running = item.value === "enfoque" && focus.run
    return (
      <button
        key={item.value + (compact ? "-m" : "")}
        type="button"
        onClick={() => go(compact && item.value === "notas" ? lastMaterias.current : item.value)}
        aria-current={active ? "page" : undefined}
        className={cn(
          compact
            ? cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium leading-tight tracking-tight transition-colors md:w-[4.5rem] md:flex-none md:py-2", active && "tight:flex-[2]")
            : "group flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
          active ? (compact ? "text-brand" : "bg-brand/10 text-brand") : "text-muted-foreground hover:text-foreground",
          !compact && !active && "hover:bg-muted"
        )}
      >
        {compact ? (
          <span className={cn("grid h-8 w-14 place-items-center rounded-full transition-[background-color,scale] duration-200", active ? "bg-brand/10" : "scale-95")}>
            {running ? <FocusNavBadge focus={focus} size={30} /> : <item.icon className="size-[22px]" />}
          </span>
        ) : <item.icon className="size-5" />}
        {compact ? <span className={cn("max-w-full truncate", !active && "tight:sr-only")}>{item.label}</span> : <span className="flex-1 text-left">{item.label}</span>}
        {!compact && (running ? (
          <FocusClock run={focus.run!} className="num rounded-md bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand" />
        ) : (
          <kbd className="num hidden rounded border px-1.5 text-xs text-muted-foreground xl:block">{NAV_ITEMS.indexOf(item) + 1}</kbd>
        ))}
      </button>
    )
  }

  return (
    <div className="lg:flex">
      {/* PC: barra lateral */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-2 border-r bg-sidebar p-5 lg:flex">
        <div className="mb-4 flex items-center gap-3 px-2">
          <div className="brand-fill grid size-10 place-items-center rounded-xl">
            <GraduationCap className="size-5" />
          </div>
          <div>
            <p className="font-semibold leading-tight">Mi semestre</p>
            <p className="text-xs text-muted-foreground">Tu agenda de la universidad</p>
          </div>
        </div>
        <div className="-mt-1 mb-3 px-1">{semesterSwitcher}</div>
        <nav aria-label="Secciones" className="flex flex-col gap-1">
          {NAV_ITEMS.filter((n) => !MATERIAS_GROUP.includes(n.value) && n.value !== "ajustes").map((item) => navButton(item, false))}
          <p className="mt-3 mb-0.5 px-3 text-xs font-semibold text-muted-foreground">Materias</p>
          {NAV_ITEMS.filter((n) => MATERIAS_GROUP.includes(n.value)).map((item) => navButton(item, false))}
          <span className="mt-3" />
          {navButton(nav("ajustes"), false)}
        </nav>
        <div className="mt-auto"><SaveLine status={status} offline={offline} onRetry={retry} /></div>
      </aside>

      <main className="pb-nav mx-auto w-full max-w-6xl px-4 sm:px-6 md:pl-28 lg:px-10 lg:pt-10">
        {/* Móvil y tablet: barra superior fija y compacta (sección · enfoque en curso · semestre · cuenta) */}
        <div className="sticky top-0 z-30 -mx-4 mb-4 border-b bg-background px-4 pt-[env(safe-area-inset-top)] sm:-mx-6 sm:px-6 lg:hidden">
          <div className="flex h-14 items-center gap-2">
            <p className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight tight:text-base">{TITLES[tab] ?? "Mi semestre"}</p>
            {focus.run && tab !== "enfoque" && <FocusPill run={focus.run} onOpen={() => focus.setOpen(true)} />}
            {semesterSwitcher}
            <button
              type="button"
              onClick={() => go(inSettings ? beforeSettings.current : "ajustes")}
              aria-label={inSettings ? "Cerrar ajustes" : "Tu cuenta y ajustes"}
              aria-pressed={inSettings}
              className="grid size-11 shrink-0 place-items-center rounded-full"
            >
              <span className={cn("grid size-9 place-items-center overflow-hidden rounded-full text-sm font-semibold ring-2 transition", inSettings ? "ring-brand" : "ring-transparent")}>
                {userImage && !imgFailed
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={userImage} alt="" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} className="size-full object-cover" />
                  : <span className="grid size-full place-items-center bg-foreground text-background">{initialLetter}</span>}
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
              {viewInSettings ? "Preferencias de la app y tu sesión" : today}
            </p>
          </header>
        )}

        {MATERIAS_GROUP.includes(view) && (
          <div className="mb-4 lg:hidden">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1 tight:flex tight:flex-wrap" role="group" aria-label="Qué ver de tus materias">
              {/* solo texto: con la letra grande del teléfono, un icono al lado cortaría «Profesores» */}
              {[{ v: "notas", label: "Notas" }, { v: "faltas", label: "Faltas" }, { v: "profesores", label: "Profesores" }].map(({ v, label }) => (
                <button key={v} type="button" aria-pressed={tab === v} onClick={() => go(v, true)}
                  className={cn("flex h-11 min-w-0 items-center justify-center rounded-lg px-1 text-sm font-semibold transition-colors tight:flex-auto tight:px-3", tab === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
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
              setExams={setExams}
              setAbsences={setAbsences}
              setSubjectConfigs={setSubjectConfigs}
              teachers={teachers}
              setTeachers={setTeachers}
              plan={plan}
              planning={planning}
              setPlanning={setPlanning}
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
              onGoMaterias={() => go("materias")}
            />
          </TabsContent>
          <TabsContent value="examenes" className="animate-rise">
            <ExamenesTab
              subjects={subjects}
              exams={exams}
              setExams={setExams}
              kinds={kinds}
              setKinds={setKinds}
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
              onGoMaterias={() => go("materias")}
            />
          </TabsContent>
          <TabsContent value="ajustes">
            <SettingsTab
              userName={userName}
              userEmail={userEmail}
              userImage={userImage}
              hiddenCount={hiddenCount}
              onShowHidden={() => setHiddenSubjectsByTab(NO_HIDDEN)}
            />
          </TabsContent>
        </Tabs>

        {/* Celular: la lista de materias (color, créditos, profesores) se edita desde aquí; en PC está en la barra lateral */}
        {(view === "notas" || view === "faltas") && subjects.length > 0 && (
          <button type="button" onClick={() => go("materias")}
            className="mt-6 flex min-h-13 w-full items-center gap-3 rounded-xl border bg-card px-4 text-left font-medium transition-colors active:bg-muted lg:hidden">
            <Pencil aria-hidden className="size-4 text-muted-foreground" />
            <span className="flex-1">Editar materias</span>
            <span className="num text-sm text-muted-foreground">{subjects.length}</span>
            <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </button>
        )}

        <footer className={cn("mt-10 text-center text-xs text-muted-foreground", !viewInSettings && "hidden")}>
          <p>Por Manuel Gutiérrez. Todos los derechos reservados.</p>
        </footer>

        <FocusOverlay focus={focus} subjects={subjects} subjectConfigs={subjectConfigs} />
      </main>

      {/* Tablet: riel lateral con icono y etiqueta */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-24 flex-col items-center gap-1 border-r bg-sidebar py-4 md:flex lg:hidden">
        <div className="brand-fill mb-4 grid size-10 place-items-center rounded-xl">
          <GraduationCap className="size-5" />
        </div>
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
