"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useFocus, FocusTab, FocusOverlay, FocusNavBadge, clock } from "@/components/focus"
import { CalendarDays, GraduationCap, ClipboardList, UserX, House, Settings, WifiOff, Timer, Check, Loader2, CloudOff, AlertCircle } from "lucide-react"
import { clearOfflineCache } from "@/components/sw-register"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { HoyTab } from "@/components/hoy-tab"
import { NO_HIDDEN, addStudy, planFromConfigs, studyFromConfigs, withStudy, withStudyGoal, type HiddenMap } from "@/lib/horario-data"
import dynamic from "next/dynamic"
import type { PlannerState } from "@/app/actions/planner"
import { SemesterSwitcher } from "@/components/semester-switcher"
import { usePlanner, type SaveStatus } from "@/lib/use-planner"
import { ToastProvider } from "@/components/toast"
import { Button } from "@/components/ui/button"
import { useSettings } from "@/lib/settings"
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

// Escritorio: lista completa (atajos 1–7). "ajustes" va al final: en móvil se abre desde el engranaje del encabezado.
const NAV_ITEMS = [
  { value: "hoy", label: "Hoy", icon: House },
  { value: "horario", label: "Horario", icon: CalendarDays },
  { value: "examenes", label: "Agenda", icon: ClipboardList },
  { value: "notas", label: "Notas", icon: GraduationCap },
  { value: "faltas", label: "Faltas", icon: UserX },
  { value: "enfoque", label: "Enfoque", icon: Timer },
  { value: "ajustes", label: "Ajustes", icon: Settings },
] as const
const TAB_KEYS: string[] = NAV_ITEMS.map((n) => n.value)
// Móvil y tablet: cinco destinos con Enfoque al centro (como el original); Faltas vive junto a Notas (selector arriba de la vista).
const MOBILE_ITEMS = (["hoy", "horario", "enfoque", "notas", "examenes"] as const).map((v) => NAV_ITEMS.find((n) => n.value === v)!)
const NOTAS_GROUP = ["notas", "faltas"]
const tabFromUrl = () => {
  const t = new URLSearchParams(window.location.search).get("tab")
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
  const { settings, loaded } = useSettings()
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
    if (wanted) setTab(wanted)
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
  // en móvil/tablet «Notas» queda activo también al ver Faltas
  const isActive = (value: string) => value === tab || (value === "notas" && tab === "faltas")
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

  const navButton = (item: (typeof NAV_ITEMS)[number], compact: boolean) => {
    const active = compact ? isActive(item.value) : item.value === tab
    const running = item.value === "enfoque" && focus.run
    // Como en el diseño original: Enfoque es el botón central, en relieve sobre la barra (móvil) o en un mosaico (tablet).
    const hero = compact && item.value === "enfoque"
    return (
      <button
        key={item.value}
        type="button"
        onClick={() => go(item.value)}
        aria-current={active ? "page" : undefined}
        aria-label={running ? `Enfoque: quedan ${clock(focus.remaining)}` : undefined}
        className={cn(
          compact
            ? "flex flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors md:w-[4.5rem] md:flex-none md:py-2"
            : "group flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
          hero && "max-md:justify-end max-md:pb-1.5",
          active ? (compact ? "text-brand" : "bg-brand/10 text-brand") : "text-muted-foreground hover:text-foreground",
          !compact && !active && "hover:bg-muted"
        )}
      >
        {hero ? (
          <span className={cn("brand-fill grid size-14 place-items-center rounded-full shadow-lg shadow-black/25 ring-4 ring-background transition-transform duration-300 max-md:-mt-7 md:size-12 md:rounded-2xl md:ring-0", active && "scale-105")}>
            {running ? <FocusNavBadge focus={focus} size={44} /> : <item.icon className="size-6" />}
          </span>
        ) : compact ? (
          <span className={cn("grid h-8 w-14 place-items-center rounded-lg transition-[background-color,scale] duration-200", active ? "bg-brand/10" : "scale-95")}>
            <item.icon className="size-[22px]" />
          </span>
        ) : <item.icon className="size-5" />}
        {compact ? item.label : <span className="flex-1 text-left">{item.label}</span>}
        {!compact && (running ? (
          <span className={cn("num rounded-md bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand", focus.run?.pausedAt && "animate-glow")}>{clock(focus.remaining)}</span>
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
          {NAV_ITEMS.map((item) => navButton(item, false))}
        </nav>
        <div className="mt-auto"><SaveLine status={status} offline={offline} onRetry={retry} /></div>
      </aside>

      <main className="pb-nav mx-auto w-full max-w-6xl px-4 sm:px-6 md:pl-28 lg:px-10 lg:pt-10">
        {/* Móvil y tablet: barra superior fija y compacta (marca · semestre · ajustes). En tablet la marca vive en el riel lateral. */}
        <div className="sticky top-0 z-30 -mx-4 mb-4 border-b bg-background px-4 pt-[env(safe-area-inset-top)] sm:-mx-6 sm:px-6 lg:hidden">
          <div className="flex h-14 items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 md:hidden">
                <div className="brand-fill grid size-8 shrink-0 place-items-center rounded-lg">
                  <GraduationCap className="size-[18px]" />
                </div>
                <p className="truncate font-semibold">Mi semestre</p>
              </div>
            </div>
            {semesterSwitcher}
            <button
              type="button"
              onClick={() => go(inSettings ? beforeSettings.current : "ajustes")}
              aria-label={inSettings ? "Cerrar ajustes" : "Ajustes"}
              aria-pressed={inSettings}
              className={cn(
                "grid size-11 shrink-0 place-items-center rounded-lg transition-colors",
                inSettings ? "bg-brand/10 text-brand" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Settings className="size-5" />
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
        {(tab === "hoy" || inSettings) && (
          <header className="mb-5 lg:mb-8">
            <h1 className="text-2xl font-semibold tracking-tight text-balance lg:text-3xl">
              {inSettings ? "Ajustes" : firstName ? `Hola, ${firstName}` : "Mi semestre"}
            </h1>
            <p className="mt-0.5 min-h-5 text-sm text-muted-foreground first-letter:uppercase">
              {inSettings ? "Personaliza la app y administra tu cuenta" : today}
            </p>
          </header>
        )}

        {NOTAS_GROUP.includes(tab) && (
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 lg:hidden" role="group" aria-label="Ver notas o faltas">
            {[{ v: "notas", label: "Notas", Icon: GraduationCap }, { v: "faltas", label: "Faltas", Icon: UserX }].map(({ v, label, Icon }) => (
              <button key={v} type="button" aria-pressed={tab === v} onClick={() => go(v, true)}
                className={cn("flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-colors", tab === v ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
                <Icon className={cn("size-4", tab === v && "text-brand")} />{label}
              </button>
            ))}
          </div>
        )}

        <Tabs value={tab} onValueChange={(v) => go(String(v))} className="w-full">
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
          <TabsContent value="horario" className="animate-rise">
            <HorarioTab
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
              onGoHorario={() => go("horario")}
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
              onGoHorario={() => go("horario")}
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

        <footer className={cn("mt-10 text-center text-xs text-muted-foreground", !inSettings && "hidden")}>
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
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Secciones">
        <div className="mx-auto flex h-16 max-w-md">
          {MOBILE_ITEMS.map((item) => navButton(item, true))}
        </div>
      </nav>
    </div>
  )
}
