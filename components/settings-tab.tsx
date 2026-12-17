"use client"

import { useState } from "react"
import { Check, LogOut, Monitor, Moon, Loader2, Sun } from "lucide-react"
import { ACCENTS, DEFAULT_SETTINGS, useSettings, type Settings } from "@/lib/settings"
import { minutesToLabel } from "@/lib/horario-data"
import { cn } from "@/lib/utils"
import { OtherApps } from "@/components/other-apps"
import { InvitameCafe } from "@/components/invitame-cafe"
import { clearOfflineCache } from "@/components/sw-register"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { authClient } from "@/lib/auth-client"
import { getPlannerData } from "@/app/actions/planner"
import { refreshSocial } from "@/app/actions/social"
import { forgetLocalCopy } from "@/lib/use-planner"
import type { Avisos } from "@/lib/use-avisos"
import { useToast } from "@/components/toast"

type Opt<T extends string> = { value: T; label: string; icon?: typeof Sun }

/** Selector segmentado compacto: la opción activa se rellena. */
function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Opt<T>[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            onClick={() => onChange(o.value)}
            className={cn(
              "flex h-9 items-center justify-center gap-1.5 rounded-[0.65rem] px-3 text-sm font-medium transition duration-200 active:scale-95 pointer-coarse:h-11",
              on ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {o.icon && <o.icon className="size-3.5" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

function Row({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 sm:px-5">
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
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

const rowBtn = "h-9 rounded-lg border px-3 text-sm font-medium transition hover:bg-accent active:scale-95 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-11"

/**
 * Tus datos (Ley 1581: acceso y supresión): descargar todo lo guardado en la cuenta y eliminarla para siempre.
 * Para eliminar: con contraseña se pide; con Google, Better Auth exige haber entrado hace menos de un día.
 */
function DataGroup({ userName, userEmail, onRelogin }: { userName: string; userEmail: string; onRelogin: () => void }) {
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
    <Group title="Tus datos" delay={195}>
      <Row title="Registro de actividad" note="Anota cuándo completas eventos, agregas notas y estudias en Enfoque. Se guarda con un código anónimo, sin títulos, materias ni valores.">
        <Seg label="Registro de actividad" value={settings.activity} onChange={(v) => set("activity", v)} options={[{ value: "on", label: "Sí" }, { value: "off", label: "No" }]} />
      </Row>
      <Row title="Descargar mis datos" note={dl === "error" ? undefined : "Un archivo con todo lo que guardaste en tu cuenta"}>
        <button type="button" onClick={download} disabled={dl === "busy"} className={cn(rowBtn, "inline-flex items-center gap-1.5")}>
          {dl === "busy" && <Loader2 aria-hidden className="size-4 animate-spin" />}{dl === "busy" ? "Preparando…" : "Descargar"}
        </button>
        {dl === "error" && <p role="alert" className="w-full text-sm text-destructive">No se pudo descargar. Revisa tu conexión e intenta de nuevo.</p>}
      </Row>
      <Row title="Eliminar cuenta" note="Borra para siempre tu cuenta y todos tus datos">
        <button type="button" onClick={openDelete} className={cn(rowBtn, "border-destructive/30 text-destructive hover:bg-destructive/10")}>Eliminar…</button>
      </Row>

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
    </Group>
  )
}

function Group({ title, delay, children }: { title: string; delay: number; children: React.ReactNode }) {
  return (
    <section className="animate-rise" style={{ animationDelay: `${delay}ms` }}>
      <h2 className="mb-2 px-1 text-sm font-semibold text-muted-foreground">{title}</h2>
      <div className="divide-y overflow-hidden rounded-xl border bg-card shadow-(--card-shadow)">{children}</div>
    </section>
  )
}

type Props = {
  userName: string
  userEmail: string
  userImage: string
  avisos: Avisos
  hiddenCount: number
  onShowHidden: () => void
}

export function SettingsTab({ userName, userEmail, userImage, avisos, hiddenCount, onShowHidden }: Props) {
  const toast = useToast()
  const [imgFailed, setImgFailed] = useState(false)
  const { settings, set, reset } = useSettings()
  const [leaving, setLeaving] = useState(false)
  const initial = (userName || userEmail || "?").trim().charAt(0).toUpperCase()
  const changed = (Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).some((k) => k !== "customColors" && settings[k] !== DEFAULT_SETTINGS[k])
  const t = (m: number) => minutesToLabel(m, settings.timeFormat)

  async function logout() {
    setLeaving(true)
    try {
      await fetch("/api/logout", { method: "POST", cache: "no-store" })
    } finally {
      await clearOfflineCache()
      // recarga completa: descarta la caché del router y cualquier estado en memoria
      window.location.replace("/sign-in")
    }
  }

  const account = (
    <>
      <button
        type="button"
        onClick={logout}
        disabled={leaving}
        className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-lg border lg:mt-5 font-medium transition hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] disabled:opacity-60"
      >
        {leaving ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
        {leaving ? "Saliendo…" : "Cerrar sesión"}
      </button>
      <p className="mt-3 text-center text-xs text-muted-foreground">
        <a href="/terminos.html" target="_blank" rel="noreferrer" className="underline">Términos</a> · <a href="/privacidad.html" target="_blank" rel="noreferrer" className="underline">Privacidad</a>
      </p>
      <OtherApps />
      <InvitameCafe />
    </>
  )

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-1 gap-6 lg:grid-cols-[17rem_1fr] lg:items-start">
      {/* Cuenta */}
      <section className="rounded-xl border bg-card p-4 lg:sticky lg:top-10 lg:p-5 lg:text-center">
        <div>
          <div className="flex items-center gap-3.5 lg:block">
          {userImage && !imgFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={userImage} alt="" referrerPolicy="no-referrer" onError={() => setImgFailed(true)} className="size-14 shrink-0 rounded-xl object-cover shadow-lg shadow-black/20 lg:mx-auto lg:size-16" />
          ) : (
            <span className="brand-fill grid size-14 shrink-0 place-items-center rounded-xl text-xl font-semibold lg:mx-auto lg:size-16 lg:text-2xl">{initial}</span>
          )}
          <div className="min-w-0 lg:mt-3">
            <p className="truncate font-semibold">{userName || "Tu cuenta"}</p>
            <p className="truncate text-xs text-muted-foreground [overflow-wrap:anywhere]">{userEmail || "Sin correo"}</p>
          </div>
          </div>
          {/* PC: cuenta en la columna lateral; en móvil va al final, como en las apps */}
          <div className="hidden lg:block">{account}</div>
        </div>
      </section>

      <div className="space-y-6">
        <Group title="Horario" delay={60}>
          <Row title="Formato de hora" note={`Así se ven: ${t(14 * 60 + 30)}`}>
            <Seg label="Formato de hora" value={settings.timeFormat} onChange={(v) => set("timeFormat", v)} options={[{ value: "24h", label: "24 h" }, { value: "12h", label: "12 h" }]} />
          </Row>
          <Row title="Altura de las filas">
            <Seg label="Altura de las filas" value={settings.rowHeight} onChange={(v) => set("rowHeight", v)} options={[{ value: "compact", label: "Compacta" }, { value: "normal", label: "Normal" }, { value: "roomy", label: "Amplia" }]} />
          </Row>
          <Row title="La semana empieza en">
            <Seg label="Inicio de semana" value={settings.weekStart} onChange={(v) => set("weekStart", v)} options={[{ value: "mon", label: "Lunes" }, { value: "sun", label: "Domingo" }]} />
          </Row>
        </Group>

        <Group title="Agenda" delay={90}>
          <Row title="Al pasar su hora, se marcan como hechos" note={{
            auto: "Todos los eventos. Si algo no lo hiciste, lo desmarcas.",
            eventos: "Exámenes, reuniones y demás. Las tareas y entregas las marcas tú al entregarlas.",
            manual: "Ninguno: tú marcas cada evento cuando lo hagas.",
          }[settings.eventDone]}>
            <Seg label="Qué eventos se marcan solos" value={settings.eventDone} onChange={(v) => set("eventDone", v)} options={[{ value: "auto", label: "Todos" }, { value: "eventos", label: "Exámenes" }, { value: "manual", label: "Ninguno" }]} />
          </Row>
        </Group>

        <Group title="Avisos en este dispositivo" delay={98}>
          <Row title="Planes nuevos y solicitudes de amistad" note={{
            no: "Este navegador no puede recibir avisos.",
            instalar: "En iPhone, primero agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.",
            bloqueado: "Están bloqueados. Permite las notificaciones de este sitio en los ajustes del navegador.",
            off: "Te llegan aunque la app esté cerrada.",
            on: "Te llegan aunque la app esté cerrada.",
          }[avisos.state]}>
            {(avisos.state === "on" || avisos.state === "off") && (
              <div className={cn(avisos.busy && "pointer-events-none opacity-60")} aria-busy={avisos.busy}>
                <Seg label="Avisos de planes y solicitudes" value={avisos.state} onChange={(v) => v !== avisos.state && void avisos.toggle(v === "on").then((e) => e && toast(e))} options={[{ value: "on", label: "Sí" }, { value: "off", label: "No" }]} />
              </div>
            )}
          </Row>
        </Group>

        <Group title="Notas" delay={105}>
          <Row title="Tu promedio" note={settings.average === "creditos"
            ? "Ponderado: cada materia pesa según sus créditos. Las que no tienen créditos cuentan como 1."
            : "Simple: todas las materias pesan igual, tengan los créditos que tengan."}>
            <Seg label="Cómo se calcula tu promedio" value={settings.average} onChange={(v) => set("average", v)} options={[{ value: "creditos", label: "Por créditos" }, { value: "simple", label: "Simple" }]} />
          </Row>
        </Group>

        <Group title="Apariencia" delay={120}>
          <Row title="Tema">
            <Seg
              label="Tema"
              value={settings.theme}
              onChange={(v) => set("theme", v)}
              options={[{ value: "system", label: "Auto", icon: Monitor }, { value: "light", label: "Claro", icon: Sun }, { value: "dark", label: "Oscuro", icon: Moon }]}
            />
          </Row>
          <Row title="Color de énfasis" note={`${ACCENTS.find((a) => a.value === settings.accent)?.label ?? "Índigo"} · botones elegidos, el día de hoy y Enfoque. Las materias no cambian.`}>
            <div role="radiogroup" aria-label="Color de énfasis" className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => {
                const on = settings.accent === a.value
                return (
                  // cada muestra se pinta con su propio color (data-accent cambia --brand dentro de ella)
                  <button key={a.value} type="button" role="radio" aria-checked={on} aria-label={a.label} title={a.label} data-accent={a.value}
                    onClick={() => set("accent", a.value)}
                    className={cn("grid size-11 place-items-center rounded-full bg-brand text-brand-foreground transition duration-200 active:scale-95",
                      on && "ring-2 ring-foreground ring-offset-2 ring-offset-card")}>
                    {on && <Check aria-hidden className="size-5 animate-pop" strokeWidth={3} />}
                  </button>
                )
              })}
            </div>
          </Row>
          <Row title="Animaciones">
            <Seg label="Animaciones" value={settings.motion} onChange={(v) => set("motion", v)} options={[{ value: "full", label: "Completas" }, { value: "reduced", label: "Reducidas" }]} />
          </Row>
          <Row title="Al abrir la app">
            <Seg
              label="Pantalla de inicio"
              value={settings.startTab}
              onChange={(v) => set("startTab", v)}
              options={[{ value: "hoy", label: "Hoy" }, { value: "horario", label: "Horario" }, { value: "notas", label: "Notas" }]}
            />
          </Row>
        </Group>

        <Group title="Otras opciones" delay={180}>
          <Row title="Materias ocultas" note={hiddenCount ? `${hiddenCount} en Notas, Agenda o Faltas` : "Ninguna"}>
            <button
              type="button"
              onClick={onShowHidden}
              disabled={!hiddenCount}
              className="h-9 rounded-lg border px-3 text-sm font-medium transition hover:bg-accent active:scale-95 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-11"
            >
              Mostrar todas
            </button>
          </Row>
          <Row title="Volver a los ajustes de fábrica" note="Tus materias, notas y eventos no se tocan">
            <button
              type="button"
              onClick={reset}
              disabled={!changed}
              className="h-9 rounded-lg border px-3 text-sm font-medium transition hover:bg-accent active:scale-95 disabled:pointer-events-none disabled:opacity-40 pointer-coarse:h-11"
            >
              Restablecer
            </button>
          </Row>
        </Group>

        <p className="px-1 text-center text-sm text-muted-foreground lg:text-left">Estos ajustes son de este dispositivo: en otro teléfono o computador puedes elegir otros.</p>

        <DataGroup userName={userName} userEmail={userEmail} onRelogin={logout} />

        <section className="rounded-xl border bg-card p-4 pt-0 lg:hidden">{account}</section>
      </div>
    </div>
  )
}
