"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Bell, CalendarDays, Check, ChevronRight, Ellipsis, LayoutGrid, LogOut, ListChecks, Loader2, Palette, ShieldCheck, type LucideIcon } from "lucide-react"
import { ACCENTS, DEFAULT_SETTINGS, useSettings, type Settings } from "@/lib/settings"
import { minutesToLabel, type Semester } from "@/lib/horario-data"
import { diaMes, textoFechas } from "@/components/fechas-semestre"
import { cn } from "@/lib/utils"
import { ActualizarApp, DescargarApp } from "@/components/app-android"
import { OtherApps } from "@/components/other-apps"
import { InvitameCafe } from "@/components/invitame-cafe"
import { clearOfflineCache } from "@/components/sw-register"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CalendarioDialog } from "@/components/calendario-dialog"
import { IconTile } from "@/components/ui/icon-tile"
import { Seg } from "@/components/ui/seg"
import { SwitchRow } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { authClient } from "@/lib/auth-client"
import { getPlannerData } from "@/app/actions/planner"
import { refreshSocial } from "@/app/actions/social"
import { forgetLocalCopy } from "@/lib/use-planner"
import type { Avisos } from "@/lib/use-avisos"
import { useToast } from "@/components/toast"
import { useParam } from "@/lib/use-param"
import { useWide } from "@/lib/use-wide"
import { SIN_APK, calendarioNativo, conectar, desconectar, enAndroid, verWidgets, widgetsConectados } from "@/lib/android"

const rowPad = "px-4 py-4 sm:px-5"

/** Una opción: qué es a la izquierda y su control a la derecha. Si la tarjeta es angosta el control baja; `inline` lo deja al lado (botones cortos). */
function Row({ title, note, inline, children }: { title: string; note?: React.ReactNode; inline?: boolean; children?: React.ReactNode }) {
  return (
    <div className={cn(rowPad, inline ? "flex items-center justify-between gap-4 tight:flex-wrap" : "grid gap-3 @2xl:flex @2xl:items-center @2xl:justify-between @2xl:gap-6")}>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
  )
}

/** Las filas de una sección van en una sola tarjeta, con título si la sección trata de dos cosas. */
function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section>
      {title && <h3 className="mb-2 px-1 font-semibold">{title}</h3>}
      <div className="surface @container divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  )
}

/** Todo lo registrado en el LRS, página por página (para «Descargar mis datos»). */
async function allActivity() {
  const all: unknown[] = []
  for (let url = "/api/xapi/statements"; url;) {
    const r = await fetch(url)
    if (!r.ok) throw new Error(String(r.status))
    const page: { statements: unknown[]; more: string } = await r.json()
    all.push(...page.statements); url = page.more
  }
  return all
}

/**
 * Tus datos (Ley 1581: acceso y supresión): descargar todo lo guardado en la cuenta y eliminarla para siempre.
 * Para eliminar: con contraseña se pide; con Google, Better Auth exige haber entrado hace menos de un día.
 */
function DataGroup({ userName, userEmail, onRelogin, onReset }: { userName: string; userEmail: string; onRelogin: () => void; /** Sin ella: ya están los de fábrica */ onReset?: () => void }) {
  const { settings, set } = useSettings()
  const [dl, setDl] = useState<"idle" | "busy" | "error">("idle")
  const [open, setOpen] = useState(false)
  const [hasPassword, setHasPassword] = useState<boolean | null>(null)
  const [password, setPassword] = useState("")
  const [del, setDel] = useState<"idle" | "busy" | "wrong" | "stale" | "error" | "done">("idle")
  const busy = del === "busy" || del === "done"

  async function download() {
    setDl("busy")
    try {
      const file = { app: "Mi semestre", exportado: new Date().toISOString(), cuenta: { nombre: userName, correo: userEmail }, datos: await getPlannerData(), amigos: await refreshSocial().catch(() => null), actividad: await allActivity().catch(() => null) }
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }))
      Object.assign(document.createElement("a"), { href: url, download: `mi-semestre-mis-datos-${new Date().toLocaleDateString("en-CA")}.json` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setDl("idle")
    } catch { setDl("error") }
  }

  function openDelete() {
    setPassword(""); setDel("idle"); setHasPassword(null); setOpen(true)
    // ¿Entró con correo y contraseña? Entonces se le pide para confirmar
    authClient.listAccounts().then(({ data }) => setHasPassword(!!data?.some((a) => a.providerId === "credential")), () => setHasPassword(false))
  }

  async function remove(e: React.FormEvent) {
    e.preventDefault()
    setDel("busy")
    try {
      const { error } = await authClient.deleteUser(hasPassword ? { password } : {})
      if (error) { setDel(error.code === "INVALID_PASSWORD" ? "wrong" : error.code === "SESSION_EXPIRED" ? "stale" : "error"); return }
    } catch { setDel("error"); return }
    setDel("done")
    forgetLocalCopy(userEmail) // nada de la cuenta se queda en este dispositivo
    await clearOfflineCache()
    setTimeout(() => window.location.replace("/"), 1500)
  }

  return (
    <>
      <Group>
        <SwitchRow className={rowPad} title="Registro de actividad" note="Anota cuándo completas eventos, agregas notas y estudias en Enfoque. Va con un código anónimo, sin títulos, materias ni valores."
          checked={settings.activity === "on"} onChange={(on) => set("activity", on ? "on" : "off")} />
        <Row inline title="Descargar mis datos" note={dl === "error" ? <span role="alert" className="text-destructive">No se pudo descargar. Revisa tu conexión e intenta de nuevo.</span> : "Un archivo con todo lo que guardaste en tu cuenta."}>
          <Button type="button" variant="outline" size="sm" onClick={download} disabled={dl === "busy"}>
            {dl === "busy" && <Loader2 aria-hidden className="animate-spin" />}{dl === "busy" ? "Preparando…" : "Descargar"}
          </Button>
        </Row>
        <Row inline title="Volver a los ajustes de fábrica" note={onReset ? "Tus materias, notas y eventos no se tocan." : "No has cambiado ninguno."}>
          {onReset && <Button type="button" variant="outline" size="sm" onClick={onReset}>Restablecer</Button>}
        </Row>
      </Group>
      {/* lo que no tiene vuelta atrás, aparte de lo demás */}
      <Group>
        <Row inline title="Eliminar cuenta" note="Borra para siempre tu cuenta y todos tus datos.">
          <Button type="button" variant="destructive" size="sm" onClick={openDelete}>Eliminar</Button>
        </Row>
      </Group>

      <Dialog open={open} onOpenChange={(o) => { if (!busy) setOpen(o) }}>
        <DialogContent className="sm:max-w-md" showCloseButton={!busy}>
          {del === "done" ? (
            <DialogHeader>
              <DialogTitle>Tu cuenta fue eliminada</DialogTitle>
              <DialogDescription>Borramos tu cuenta y todos tus datos. Gracias por usar Mi semestre.</DialogDescription>
            </DialogHeader>
          ) : (
            <form onSubmit={remove} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>¿Eliminar tu cuenta?</DialogTitle>
                <DialogDescription>Se borran para siempre tu cuenta y todo lo que guardaste: materias, horario, notas, faltas, eventos y profesores. No se puede deshacer.</DialogDescription>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                ¿Quieres una copia antes?{" "}
                <button type="button" onClick={download} disabled={dl === "busy"} className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-2">
                  {dl === "busy" ? "Preparando…" : "Descargar mis datos"}
                </button>
              </p>
              {del === "stale" ? (
                <p role="alert" className="rounded-lg bg-muted p-3 text-sm">Por seguridad, para eliminarla tienes que haber entrado hace menos de un día. Vuelve a iniciar sesión y repite este paso desde Ajustes.</p>
              ) : hasPassword && (
                <div className="grid gap-1.5">
                  <Label htmlFor="del-pass">Escribe tu contraseña para confirmar</Label>
                  <Input id="del-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); if (del === "wrong") setDel("idle") }}
                    aria-invalid={del === "wrong"} aria-describedby={del === "wrong" ? "del-err" : undefined} />
                  {del === "wrong" && <p id="del-err" role="alert" className="text-sm text-destructive">Contraseña incorrecta.</p>}
                </div>
              )}
              {del === "error" && <p role="alert" className="text-sm text-destructive">No se pudo eliminar. Revisa tu conexión e intenta de nuevo.</p>}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={busy} className="h-11 rounded-xl">Cancelar</Button>
                {del === "stale" ? (
                  <Button type="button" onClick={onRelogin} className="h-11 rounded-xl">Volver a iniciar sesión</Button>
                ) : (
                  <Button type="submit" variant="destructive" disabled={busy || hasPassword === null || (hasPassword && !password)} className="h-11 rounded-xl">
                    {del === "busy" && <Loader2 aria-hidden className="size-4 animate-spin" />}{del === "busy" ? "Eliminando…" : "Eliminar mi cuenta"}
                  </Button>
                )}
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

type Props = {
  userName: string
  userEmail: string
  userImage: string
  avisos: Avisos
  hiddenCount: number
  onShowHidden: () => void
  onPromedio: () => void
  /** El mismo selector de semestre del menú */
  semester: React.ReactNode
  semesterId: string
  activeSemester?: Semester
  /** Abre «¿Cuándo tienes clases?» */
  onFechas: () => void
}

export function SettingsTab({ userName, userEmail, userImage, avisos, hiddenCount, onShowHidden, onPromedio, semester, semesterId, activeSemester: sem, onFechas }: Props) {
  const toast = useToast()
  const [imgFailed, setImgFailed] = useState(false)
  const { settings, set, reset } = useSettings()
  const [param, select, back] = useParam("ajuste")
  const pc = useWide(1024)
  const [leaving, setLeaving] = useState(false)
  const [conWidgets, setConWidgets] = useState(widgetsConectados)
  const android = enAndroid()
  const [calOpen, setCalOpen] = useState(false)
  const initial = (userName || userEmail || "?").trim().charAt(0).toUpperCase()
  const changed = (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).some((k) => k !== "customColors" && settings[k] !== DEFAULT_SETTINGS[k])
  const t = (m: number) => minutesToLabel(m, settings.timeFormat)

  async function logout() {
    setLeaving(true)
    try {
      await desconectar().catch(() => {}) // los widgets de este celular no siguen mostrando tu cuenta
      await fetch("/api/logout", { method: "POST", cache: "no-store" })
    } finally {
      await clearOfflineCache()
      // recarga completa: descarta la caché del router y cualquier estado en memoria
      window.location.replace("/sign-in")
    }
  }

  // se deshace poniendo cada uno como estaba: así también vuelve a subir a la cuenta
  function restore() {
    const prev = settings
    reset()
    toast("Ajustes de fábrica restablecidos.", () => { for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) set(k, prev[k]) })
  }

  const sections: Section[] = [
    {
      id: "apariencia", title: "Apariencia", Icon: Palette,
      now: `${{ system: "Automático", light: "Claro", dark: "Oscuro" }[settings.theme]} · ${ACCENTS.find((a) => a.value === settings.accent)?.label ?? "Índigo"}`,
      body: (
        <Group>
          <div className={cn(rowPad, "space-y-3")}>
            <p className="font-medium">Tema</p>
            <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-3 @xl:max-w-md">
              {([["system", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]] as const).map(([v, label]) => {
                const on = settings.theme === v
                return (
                  <button key={v} type="button" role="radio" aria-checked={on} onClick={() => set("theme", v)} className={cn("flex flex-col items-center gap-2 rounded-xl text-sm", on ? "font-medium text-foreground" : "text-muted-foreground")}>
                    <span aria-hidden className={cn("relative block h-20 w-full overflow-hidden rounded-xl border transition-shadow", on && "border-brand ring-2 ring-brand")}>
                      <MiniApp dark={v === "dark"} />
                      {v === "system" && <span className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]"><MiniApp dark /></span>}
                    </span>
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
          <div className={cn(rowPad, "space-y-3")}>
            <div>
              <p className="font-medium">Color de la app</p>
              <p className="mt-0.5 text-sm text-muted-foreground">Pinta los botones, los fondos y tus widgets. Tus materias conservan el suyo.</p>
            </div>
            <div role="radiogroup" aria-label="Color de la app" className="grid grid-cols-4 gap-y-2 @xl:grid-cols-8">
              {ACCENTS.map((a) => {
                const on = settings.accent === a.value
                return (
                  // cada muestra se pinta con su propio color (data-accent cambia --brand dentro de ella)
                  <button key={a.value} type="button" role="radio" aria-checked={on} data-accent={a.value} onClick={() => set("accent", a.value)}
                    className={cn("group/color flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-lg text-xs transition-colors", on ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
                    <span aria-hidden className={cn("grid size-10 place-items-center rounded-full bg-brand text-brand-foreground", on && "ring-2 ring-foreground ring-offset-2 ring-offset-card")}>{on && <Check className="size-4.5 animate-pop" strokeWidth={3} />}</span>
                    {a.label}
                  </button>
                )
              })}
            </div>
          </div>
          <SwitchRow className={rowPad} title="Animaciones" note="Apágalas si te marean o si tu equipo va lento." checked={settings.motion === "full"} onChange={(on) => set("motion", on ? "full" : "reduced")} />
          <Row title="Al abrir la app">
            <Seg label="Pantalla de inicio" value={settings.startTab} onChange={(v) => set("startTab", v)} options={[{ value: "hoy", label: "Hoy" }, { value: "horario", label: "Horario" }, { value: "notas", label: "Notas" }]} />
          </Row>
        </Group>
      ),
    },
    {
      id: "horario", title: "Horario", Icon: CalendarDays, now: `${settings.timeFormat === "24h" ? "24 horas" : "12 horas"} · ${settings.semana === "7" ? "Los 7 días" : `Desde el ${settings.weekStart === "mon" ? "lunes" : "domingo"}`}`,
      body: (
        <Group>
          <Row title="Formato de hora" note={`Así se ven: ${[7 * 60, 14 * 60 + 30, 21 * 60].map(t).join(" · ")}`}>
            <Seg label="Formato de hora" value={settings.timeFormat} onChange={(v) => set("timeFormat", v)} options={[{ value: "24h", label: "24 h" }, { value: "12h", label: "12 h" }]} />
          </Row>
          <div className="sm:hidden">
            <Row title="Al abrir Horario, ver" note="Solo en el celular. Dentro de Horario puedes cambiar cuando quieras.">
              <Seg label="Al abrir Horario, ver" value={settings.scheduleView} onChange={(v) => set("scheduleView", v)} options={[{ value: "dia", label: "Día" }, { value: "semana", label: "Semana" }]} />
            </Row>
          </div>
          <Row title="La semana empieza en">
            <Seg label="Inicio de semana" value={settings.weekStart} onChange={(v) => set("weekStart", v)} options={[{ value: "mon", label: "Lunes" }, { value: "sun", label: "Domingo" }]} />
          </Row>
          <Row title="Días en la semana" note={settings.semana === "7"
            ? "Siempre de lunes a domingo, aunque el fin de semana esté vacío."
            : "De lunes a viernes. El sábado y el domingo salen cuando tienen clases o algo de tu agenda en la semana."}>
            <Seg label="Días en la semana" value={settings.semana} onChange={(v) => set("semana", v)} options={[{ value: "auto", label: "Según clases" }, { value: "7", label: "Los 7 días" }]} />
          </Row>
          <SwitchRow className={rowPad} title="Agenda en la semana" note="Lo que anotes sale entre tus clases en la vista Semana. Lo de una materia va en su clase."
            checked={settings.agendaSemana === "si"} onChange={(on) => set("agendaSemana", on ? "si" : "no")} />
          <Row title="Altura de las filas" note={{
            compact: "Compacta: ves casi todo el día sin desplazarte; las clases cortas muestran solo el nombre.",
            normal: "Normal: el nombre, la hora y el salón de cada clase.",
            roomy: "Amplia: todo se lee holgado; ves menos horas a la vez.",
          }[settings.rowHeight] + " Solo en este dispositivo."}>
            <Seg label="Altura de las filas" value={settings.rowHeight} onChange={(v) => set("rowHeight", v)} options={[{ value: "compact", label: "Compacta" }, { value: "normal", label: "Normal" }, { value: "roomy", label: "Amplia" }]} />
          </Row>
        </Group>
      ),
    },
    {
      id: "agenda", title: "Semestre, notas y agenda", Icon: ListChecks, now: `Promedio ${settings.average === "creditos" ? "por créditos" : "con todas igual"}`,
      body: (
        <Group>
          <Row inline title="Semestre" note="Cada uno guarda aparte sus materias, notas, agenda y faltas.">{semester}</Row>
          <Row inline title="Fechas de clases" note={textoFechas(sem) ? `Del ${diaMes(sem!.desde!)} al ${diaMes(sem!.hasta!)}. Fuera de esas fechas estás de vacaciones.` : "Sin fechas: tus clases salen todas las semanas."}>
            <Button type="button" variant="outline" size="sm" onClick={onFechas}>{textoFechas(sem) ? "Cambiar" : "Poner"}</Button>
          </Row>
          <Row title="En vacaciones, Horario muestra" note={settings.vacaciones === "agenda" ? "Lo que anotaste en la agenda y tus planes, día por día. Las clases del semestre quedan a un toque." : "Tus clases del semestre, como siempre. Lo anotado sigue en Agenda."}>
            <Seg label="Qué muestra Horario en vacaciones" value={settings.vacaciones} onChange={(v) => set("vacaciones", v)} options={[{ value: "agenda", label: "Tu agenda" }, { value: "horario", label: "Tus clases" }]} />
          </Row>
          <Row title="¿Qué se marca como hecho al pasar su hora?" note={{
            auto: "Todos, al pasar su hora. Si algo no lo hiciste, lo desmarcas.",
            eventos: "Al pasar su hora, menos las tareas y entregas: esas las marcas tú.",
            manual: "Ninguno: tú marcas cada evento cuando lo hagas.",
          }[settings.eventDone]}>
            <Seg label="Qué eventos se marcan solos" value={settings.eventDone} onChange={(v) => set("eventDone", v)} options={[{ value: "auto", label: "Todo" }, { value: "eventos", label: "Solo exámenes" }, { value: "manual", label: "Nada" }]} />
          </Row>
          <Row inline title={`Tu promedio: ${settings.average === "creditos" ? "por créditos" : "todas pesan igual"}`} note={settings.average === "creditos" ? "Cada materia pesa según sus créditos; sin créditos cuenta como 1. Aquí eliges cuáles cuentan." : "Todas las materias pesan lo mismo. Aquí eliges cuáles cuentan y sus créditos."}>
            <Button type="button" variant="outline" size="sm" onClick={onPromedio}>Elegir</Button>
          </Row>
          <Row inline title="Materias ocultas" note={hiddenCount ? `${hiddenCount} en Notas, Agenda o Faltas` : "Ninguna. Puedes ocultarlas al final de Notas, Faltas o Agenda, o desde la ficha de cada materia."}>
            {hiddenCount > 0 && <Button type="button" variant="outline" size="sm" onClick={onShowHidden}>Mostrar todas</Button>}
          </Row>
        </Group>
      ),
    },
    {
      id: "avisos", title: "Avisos", Icon: Bell, now: { on: "Activados", off: "Desactivados", bloqueado: "Bloqueados en el navegador", instalar: "Falta agregar la app al inicio", no: "No disponibles aquí" }[avisos.state],
      body: (
        <Group>
          {avisos.state === "on" || avisos.state === "off" ? (
            <SwitchRow className={rowPad} title="Planes nuevos y solicitudes de amistad" note="Te llegan a este dispositivo aunque la app esté cerrada."
              checked={avisos.state === "on"} disabled={avisos.busy} onChange={(on) => void avisos.toggle(on).then((e) => e && toast(e))} />
          ) : (
            <Row title="Planes nuevos y solicitudes de amistad" note={{
              no: "Este navegador no puede recibir avisos. Prueba con Chrome, Edge o Safari al día.",
              instalar: "En iPhone, primero agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.",
              bloqueado: "Están bloqueados. Permite las notificaciones de este sitio en los ajustes del navegador y vuelve aquí.",
            }[avisos.state]} />
          )}
        </Group>
      ),
    },
    ...(enAndroid() ? [{
      id: "widgets", title: calendarioNativo() ? "Widgets y calendario" : "Widgets", Icon: LayoutGrid, now: conWidgets ? "Activados" : "Sin activar",
      body: (
        <Group>
          <Row inline title="Widgets en tu pantalla de inicio" note={conWidgets ? "Elige cuáles agregar. Se actualizan solos." : "Tu próxima clase, entregas, notas y faltas sin abrir la app."}>
            <Button type="button" variant="outline" size="sm" onClick={() => { if (conWidgets) verWidgets(); else conectar().then(() => setConWidgets(true), () => toast("No se pudo conectar. Revisa tu internet e intenta de nuevo.")) }}>{conWidgets ? "Ver widgets" : "Activar"}</Button>
          </Row>
          {calendarioNativo() && (
            <Row inline title="Calendario del celular" note="Tus clases y pendientes en tu calendario de siempre. Se actualizan solos.">
              <Button type="button" variant="outline" size="sm" onClick={() => setCalOpen(true)}>Abrir</Button>
            </Row>
          )}
          {calOpen && <CalendarioDialog semester={semesterId} fechas={sem?.desde && sem.hasta ? { desde: sem.desde, hasta: sem.hasta } : undefined} onClose={() => { setCalOpen(false); setConWidgets(widgetsConectados()) }} />}
          {conWidgets && (
            <Row inline title="Dejar de mostrar mis datos" note="Los widgets y el calendario de este celular dejan de actualizarse.">
              <Button type="button" variant="outline" size="sm" onClick={() => desconectar().then(() => setConWidgets(false), () => toast("No se pudo desactivar. Revisa tu internet e intenta de nuevo."))}>Desactivar</Button>
            </Row>
          )}
        </Group>
      ),
    }] : []),
    {
      id: "datos", title: "Privacidad y datos", Icon: ShieldCheck, now: "Descargar, restablecer o eliminar",
      body: <DataGroup userName={userName} userEmail={userEmail} onRelogin={logout} onReset={changed ? restore : undefined} />,
    },
    ...(pc ? [{ id: "mas", title: "Más", Icon: Ellipsis, now: "Invítame un café y otras apps", body: <div className={cardList}><InvitameCafe /><OtherApps /></div> }] : []),
  ]

  // PC: secciones a la izquierda y siempre una abierta. Celular y tablet: primero la lista; al tocar, entra la sección
  const current = sections.find((s) => s.id === param) ?? (pc ? sections[0] : undefined)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (pc !== false || !param) return
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true }) // lector de pantalla y teclado siguen a la pantalla nueva
  }, [param, pc])
  if (pc === null) return null

  return (
    <div className="lg:grid lg:grid-cols-[18rem_minmax(0,42rem)] lg:items-start lg:gap-10">
      {(pc || !current) && (
        <div className="space-y-5 max-lg:mx-auto max-lg:max-w-xl max-lg:animate-fade-in lg:sticky lg:top-6 lg:max-h-[calc(100dvh-3rem)] lg:space-y-4 lg:overflow-y-auto lg:pb-2">
          <div className="flex items-center gap-3.5 px-1 py-1 lg:gap-3">
            {userImage && !imgFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={userImage} alt="" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} className="size-14 shrink-0 rounded-full object-cover lg:size-11" />
            ) : (
              <span aria-hidden className="brand-fill grid size-14 shrink-0 place-items-center rounded-full text-xl font-semibold lg:size-11 lg:text-lg">{initial}</span>
            )}
            <div className="min-w-0">
              <p className="break-words text-lg font-semibold leading-tight lg:text-base">{userName || "Tu cuenta"}</p>
              {/* correo largo: salta en la @ y en los puntos, no a mitad de palabra (solo parte una palabra si no cabe sola) */}
              <p className="break-words text-sm text-muted-foreground">{userEmail ? userEmail.split(/(?=[@.])/).map((part, i) => <span key={i}>{i > 0 && <wbr />}{part}</span>) : "Sin correo"}</p>
            </div>
          </div>

          <ActualizarApp />

          <nav aria-label="Secciones de Ajustes" className="space-y-5 lg:space-y-4">
            {/* interfaz, reglas académicas, avisos y privacidad; la app y los widgets aparte, no junto al café */}
            {[{ title: "Personalizar", ids: ["apariencia", "horario"] }, { title: "Reglas académicas", ids: ["agenda"] }, { title: "Avisos y privacidad", ids: ["avisos", "datos"] },
              ...(android ? [{ title: "Apps y widgets", ids: ["widgets"] }] : [])].map((g) => (
            <section key={g.ids[0]}>
            {g.title && <h3 className={groupTitle}>{g.title}</h3>}
            <ul className={navList}>
              {sections.filter((s) => g.ids.includes(s.id)).map(({ id, title, Icon, now }) => {
                const on = pc && current?.id === id
                return (
                  <li key={id}>
                    <button type="button" onClick={() => select(id, pc === true)} aria-current={on ? "true" : undefined}
                      className={cn("lift flex min-h-15 w-full items-center gap-3 px-4 py-2.5 text-left lg:min-h-10 lg:rounded-lg lg:px-2.5 lg:py-1.5", on && "bg-brand/10 hover:bg-brand/10")}>
                      <IconTile Icon={Icon} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block font-medium", on && "text-brand")}>{title}</span>
                        <span className="block text-xs text-muted-foreground lg:hidden">{now}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground lg:hidden" />
                    </button>
                  </li>
                )
              })}
            </ul>
            </section>
            ))}
            {/* Fuera de la app: la app de Android (misma cuenta, sincronizada) */}
            {!android && (
              <section className={SIN_APK}>
                <h3 className={groupTitle}>Apps y widgets</h3>
                <ul className={navList}><li><DescargarApp /></li></ul>
              </section>
            )}
            {/* Computador: «Más» se abre a la derecha como las demás secciones */}
            {pc && (
              <ul className={navList}>
                {sections.filter((x) => x.id === "mas").map(({ id, title, Icon }) => (
                  <li key={id}>
                    <button type="button" onClick={() => select(id, true)} aria-current={current?.id === id ? "true" : undefined}
                      className={cn("lift flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left", current?.id === id && "bg-brand/10 hover:bg-brand/10")}>
                      <IconTile Icon={Icon} /><span className={cn("font-medium", current?.id === id && "text-brand")}>{title}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </nav>

          <section className="lg:hidden">
            <h3 className="mb-2 px-1 font-semibold">Más</h3>
            <div className={cardList}>
              <InvitameCafe />
              <OtherApps />
            </div>
          </section>

          <Button type="button" variant="outline" onClick={logout} disabled={leaving} className="h-11 w-full lg:h-10">
            {leaving ? <Loader2 aria-hidden className="animate-spin" /> : <LogOut aria-hidden />}{leaving ? "Saliendo…" : "Cerrar sesión"}
          </Button>
          <p className="flex justify-center gap-2 text-sm text-muted-foreground lg:-mt-2">
            <a href="/terminos.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2 underline underline-offset-4">Términos</a>
            <a href="/privacidad.html" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center px-2 underline underline-offset-4">Privacidad</a>
          </p>
        </div>
      )}

      {current && (
        <section key={current.id} aria-labelledby="h-ajuste" className="min-w-0 space-y-4 max-lg:mx-auto max-lg:max-w-xl max-lg:animate-push lg:animate-fade-in">
          <header className="flex min-h-11 items-center gap-1 lg:min-h-16">
            <Button type="button" variant="ghost" size="icon" onClick={back} aria-label="Volver a Ajustes" className="-ml-2 lg:hidden"><ArrowLeft className="size-5" /></Button>
            <h2 ref={heading} id="h-ajuste" tabIndex={-1} className="text-lg font-semibold tracking-tight lg:px-1">{current.title}</h2>
          </header>
          {current.body}
        </section>
      )}
    </div>
  )
}

/** La app en miniatura, para elegir el tema viéndolo. Colores fijos: muestra un tema aunque esté puesto el otro. */
const MiniApp = ({ dark }: { dark?: boolean }) => (
  <span className={cn("absolute inset-0 flex flex-col gap-1.5 p-2.5", dark ? "bg-[#0b0b0e]" : "bg-[#f3f3f6]")}>
    <span className={cn("h-2 w-1/2 rounded-full", dark ? "bg-white/70" : "bg-black/70")} />
    <span className={cn("flex flex-1 flex-col justify-center gap-1.5 rounded-md px-2", dark ? "bg-[#1c1c21]" : "bg-white")}>
      <span className="h-1.5 w-4/5 rounded-full bg-brand" /><span className={cn("h-1.5 w-3/5 rounded-full", dark ? "bg-white/25" : "bg-black/20")} />
    </span>
  </span>
)

type Section = { id: string; title: string; Icon: LucideIcon; /** Cómo está ahora, para saberlo sin entrar */ now: string; body: React.ReactNode }
const cardList = "surface divide-y overflow-hidden rounded-xl border bg-card"
// menú de Ajustes: en el celular, tarjetas con su descripción; en el computador, una lista compacta sin tarjeta
const navList = cn(cardList, "lg:space-y-0.5 lg:divide-y-0 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:shadow-none")
const groupTitle = "mb-2 px-1 font-semibold lg:mb-1 lg:px-2.5 lg:text-xs lg:font-medium lg:text-muted-foreground"
