"use client"

import { useEffect, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { AlertCircle, ArrowLeft, Loader2, Mail } from "lucide-react"
import { LogoMark } from "@/app/components/logo-mark"
import { TarjetaApp } from "@/components/app-android"
import { authClient } from "@/lib/auth-client"
import { cn } from "@/lib/utils"
import { useThemeColor } from "@/lib/use-theme-color"
import { useSheetBack } from "@/lib/use-sheet-back"
import { useWide } from "@/lib/use-wide"
import { COLORS_PALETTE, subjectVars } from "@/lib/horario-data"

const Bienvenida = dynamic(() => import("@/components/bienvenida").then((m) => m.Bienvenida))

/* Mismo formato que los accesos de Mi Espacio y Mis finanzas: vitrina temática a la izquierda (PC)
   y formulario a la derecha. El tema aquí es un horario semanal con su línea de "ahora". */

const START_H = 7
const END_H = 19
const SPAN = (END_H - START_H) * 60
const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie"]

// [día, inicio (h), fin (h), materia, salón]
const CLASSES: [number, number, number, string, string][] = [
  [0, 7, 9, "Cálculo II", "B-201"],
  [0, 14, 16, "Programación", "Lab 3"],
  [1, 9, 11, "Física", "C-101"],
  [1, 16, 18, "Inglés", "A-12"],
  [2, 7, 9, "Programación", "Lab 3"],
  [2, 11, 13, "Estadística", "B-105"],
  [3, 9, 11, "Cálculo II", "B-201"],
  [3, 14, 17, "Física", "Lab 1"],
  [4, 8, 10, "Estadística", "B-105"],
  [4, 12, 14, "Inglés", "A-12"],
]
const pct = (h: number) => (((h - START_H) * 60) / SPAN) * 100
// Mismos colores pastel que el horario de verdad
const TINT: Record<string, number> = { "Cálculo II": 0, "Programación": 2, "Física": 1, "Inglés": 4, "Estadística": 5 }

// Códigos de Better Auth → español, con el siguiente paso. Nunca se muestra un mensaje en inglés.
const ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "El correo o la contraseña no coinciden. Revísalos e inténtalo de nuevo.",
  USER_NOT_FOUND: "No hay una cuenta con ese correo. Revisa que esté bien escrito o crea una cuenta.",
  INVALID_PASSWORD: "La contraseña no coincide. Revísala e inténtalo de nuevo.",
  USER_ALREADY_EXISTS: "Ya existe una cuenta con ese correo.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Ya existe una cuenta con ese correo.",
  PASSWORD_TOO_SHORT: "La contraseña debe tener al menos 8 caracteres.",
  PASSWORD_TOO_LONG: "La contraseña es demasiado larga. Usa menos de 128 caracteres.",
  INVALID_EMAIL: "Ese correo no parece válido. Revisa que tenga @ y el dominio (ej.: nombre@gmail.com).",
  FAILED_TO_CREATE_USER: "No pudimos crear la cuenta. Inténtalo de nuevo en un momento.",
  TOO_MANY_REQUESTS: "Demasiados intentos seguidos. Espera un minuto e inténtalo de nuevo.",
}
const EXISTS = ["USER_ALREADY_EXISTS", "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"]
const message = (e: { code?: string; status?: number } | null) =>
  (e?.code && ERRORS[e.code]) ||
  (e?.status === 429 ? ERRORS.TOO_MANY_REQUESTS : "") ||
  (typeof navigator !== "undefined" && !navigator.onLine
    ? "No hay conexión a internet. Conéctate e inténtalo de nuevo."
    : "Algo salió mal. Inténtalo de nuevo en un momento.")

/** Línea de "ahora": hora real si cae dentro del horario; si no, una posición de ejemplo. */
function useNow() {
  const [now, setNow] = useState<{ top: number; label: string } | null>(null)
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      const mins = d.getHours() * 60 + d.getMinutes() - START_H * 60
      const inRange = mins >= 0 && mins <= SPAN
      const ref = inRange ? d : new Date(2000, 0, 1, 10, 30)
      setNow({
        top: ((inRange ? mins : 3.5 * 60) / SPAN) * 100,
        label: `${String(ref.getHours()).padStart(2, "0")}:${String(ref.getMinutes()).padStart(2, "0")}`,
      })
    }
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

/** Horario semanal de ejemplo, dentro de una tarjeta (vitrina de PC). */
export function Week() {
  const now = useNow()
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-[3rem_repeat(5,1fr)] border-b bg-muted/60 text-xs font-medium text-muted-foreground">
        <span />
        {DAYS.map((d) => <span key={d} className="border-l px-2 py-2.5">{d}</span>)}
      </div>
      <div className="py-3">
        <div className="relative grid h-[22rem] grid-cols-[3rem_repeat(5,1fr)] xl:h-[26rem]">
          <div className="relative">
            {Array.from({ length: END_H - START_H + 1 }, (_, i) => (
              <span key={i} className="num absolute right-2 -translate-y-1/2 text-xs text-muted-foreground" style={{ top: `${(i / (END_H - START_H)) * 100}%` }}>
                {String(START_H + i).padStart(2, "0")}
              </span>
            ))}
          </div>
          {DAYS.map((d, di) => (
            <div key={d} className="relative border-l">
              {CLASSES.filter((c) => c[0] === di).map(([, a, b, name, room], i) => (
                <div
                  key={name + a}
                  className="subject-fill absolute inset-x-1 animate-scale-in overflow-hidden rounded-md border px-2 py-1.5"
                  style={{ ...subjectVars(COLORS_PALETTE[TINT[name]]), top: `${pct(a)}%`, height: `${pct(b) - pct(a)}%`, animationDelay: `${200 + di * 60 + i * 40}ms` }}
                >
                  <p className="truncate text-xs font-semibold">{name}</p>
                  <p className="truncate text-xs opacity-75">{room}</p>
                </div>
              ))}
            </div>
          ))}
          <div className="pointer-events-none absolute inset-0">
            {Array.from({ length: END_H - START_H + 1 }, (_, i) => (
              <div key={i} className="absolute inset-x-0 border-t border-foreground/[0.05]" style={{ top: `${(i / (END_H - START_H)) * 100}%` }} />
            ))}
          </div>
          {now && (
            <div className="pointer-events-none absolute inset-x-0 flex items-center" style={{ top: `${now.top}%` }}>
              <span className="num rounded-md bg-now px-1.5 py-0.5 text-xs font-medium text-background">{now.label}</span>
              <span className="h-0.5 flex-1 bg-now" />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// Celular: [columna, fila, alto, materia, color]; la semana del logo, con nombres que caben en columnas angostas
const MINI: [number, number, number, string, number][] = [
  [0, 1, 2, "Lógica", 0], [0, 4, 2, "Redes", 5], [1, 2, 2, "Física", 1], [1, 5, 2, "Inglés", 4], [2, 1, 2, "Dibujo", 6],
  [2, 4, 3, "Redes", 5], [3, 1, 2, "Física", 1], [3, 4, 2, "Lógica", 0], [4, 2, 2, "Inglés", 4], [4, 5, 2, "Dibujo", 6],
]
const NOCHE = "#131318" // el fondo del logo

/** Portada del acceso en celular y tablet: tu semana en los colores del logo, con la hora de verdad. */
function Semana({ baja }: { /** Con el formulario abierto: se asoma solo la parte de abajo */ baja: boolean }) {
  const [hora, setHora] = useState("")
  useEffect(() => {
    const tick = () => setHora(new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", hour12: false }))
    tick()
    const id = setInterval(tick, 10_000)
    return () => clearInterval(id)
  }, [])
  return (
    <div aria-hidden className={cn("relative min-h-10 shrink overflow-hidden transition-[flex-basis] duration-300 ease-out-soft lg:hidden", baja ? "basis-28" : "basis-72")} style={{ background: NOCHE }}>
      <div className="absolute inset-x-0 bottom-0 h-[max(100%,10rem)]">
      <div className="mx-auto grid h-full max-w-2xl grid-cols-5 grid-rows-6 gap-1.5 px-2.5 pb-4 pt-[max(0.625rem,env(safe-area-inset-top))]">
        {MINI.map(([d, f, h, name, c], i) => (
          <span key={i} className="animate-scale-in truncate rounded-lg px-2 pt-1 text-[13px] max-[22rem]:px-1.5 font-semibold text-[oklch(0.19_0_0)]"
            style={{ background: COLORS_PALETTE[c].bg, gridColumn: d + 1, gridRow: `${f} / span ${h}`, animationDelay: `${80 + i * 45}ms` }}>{name}</span>
        ))}
      </div>
      {hora && (
        <div className="absolute inset-x-0 top-[41%] flex -translate-y-1/2 animate-fade-in items-center pl-2.5">
          <span className="num rounded-md bg-[oklch(0.53_0.2_27)] px-1.5 py-0.5 text-xs font-medium text-white">{hora}</span>
          <span className="h-0.5 flex-1 bg-[oklch(0.53_0.2_27)]" />
        </div>
      )}
      </div>
    </div>
  )
}

export function Brand() {
  return (
    <div className="flex items-center gap-3">
      <LogoMark />
      <div>
        <p className="font-semibold leading-tight">Mi semestre</p>
        <p className="text-xs text-muted-foreground">Tu agenda de la universidad</p>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z" />
    </svg>
  )
}

const field =
  "h-12 w-full rounded-lg border border-input bg-card px-3.5 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-brand"

const opcion = "flex h-12 w-full items-center justify-center gap-3 rounded-lg border border-input bg-card font-semibold transition-colors hover:bg-muted disabled:opacity-60"

export function SignInCard({ initialMode = "in", code, intro }: { initialMode?: "in" | "up"; code?: string; /** Puede tocarle la bienvenida (solo en la app de Android) */ intro?: boolean }) {
  const home = code ? `/?tab=amigos&codigo=${code}` : "/"
  const [mode, setMode] = useState<"in" | "up">(initialMode)
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState<"" | "email" | "google">("")
  const [error, setError] = useState<{ text: string; exists?: boolean } | null>(null)
  // En celular, primero se elige cómo entrar y el correo abre su propio paso: así cada uno cabe sin desplazar. En PC se ve todo junto.
  const [correo, setCorreo] = useState(false)
  useSheetBack(correo, () => setCorreo(false))
  const up = mode === "up"
  const [welcome, setWelcome] = useState(intro)
  useEffect(() => { if (document.documentElement.dataset.intro === undefined) setWelcome(false) }, [])
  const pc = useWide(1024)
  useThemeColor(pc === false && !welcome ? NOCHE : null)

  const switchMode = (next: "in" | "up") => { setMode(next); setError(null) }

  async function google() {
    setError(null)
    setBusy("google")
    try {
      const { error } = await authClient.signIn.social({ provider: "google", callbackURL: home })
      if (error) { setError({ text: message(error) }); setBusy("") }
    } catch {
      setError({ text: "No pudimos conectar con Google. Revisa tu conexión e inténtalo de nuevo." })
      setBusy("")
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy("email")
    try {
      const { error } = up
        ? await authClient.signUp.email({ email, password, name: name.trim() || email.split("@")[0] })
        : await authClient.signIn.email({ email, password })
      if (error) setError({ text: message(error), exists: !!error.code && EXISTS.includes(error.code) })
      else { window.location.replace(home); return } // recarga completa: el servidor ve la cookie nueva
    } catch {
      setError({ text: message(null) })
    }
    setBusy("")
  }

  const alerta = error && (
    <div role="alert" className="flex gap-2.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm">
      <AlertCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div>
        <p>{error.text}</p>
        {error.exists && (
          <button type="button" onClick={() => switchMode("in")} className="mt-1 font-semibold text-brand underline underline-offset-4">
            Entrar con ese correo
          </button>
        )}
      </div>
    </div>
  )

  return (
    <>
    {welcome && <Bienvenida onDone={(m) => { setWelcome(false); switchMode(m) }} />}
    <div className="flex h-dvh flex-col [[data-intro]_&]:hidden lg:grid lg:h-auto lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Vitrina (PC): un horario de ejemplo */}
      <section className="hidden flex-col justify-between gap-10 border-r bg-sidebar p-10 lg:flex xl:p-14">
        <Link href="/" className="w-fit rounded-lg" aria-label="Mi semestre: ir a la portada"><Brand /></Link>
        <div aria-hidden className="max-w-xl">
          <h2 className="text-4xl font-semibold leading-[1.1] tracking-tight xl:text-5xl">
            Todo tu semestre,<br /><span className="text-muted-foreground">en una sola cuadrícula.</span>
          </h2>
          <div className="mt-8"><Week /></div>
          <p className="mt-3 text-xs text-muted-foreground">Horario de ejemplo.</p>
        </div>
        <p className="text-xs text-muted-foreground">Horario · Agenda · Notas · Faltas · Enfoque</p>
      </section>

      <Semana baja={correo} />

      {/* Acceso */}
      <section className="flex justify-center px-5 pb-[max(1rem,env(safe-area-inset-bottom))] max-lg:relative max-lg:-mt-4 max-lg:shrink-0 max-lg:grow max-lg:rounded-t-3xl max-lg:bg-background sm:px-8 lg:items-center lg:py-10">
        <div className="w-full max-w-sm max-lg:flex max-lg:flex-col">
          <Link href="/" className={cn("-ml-1 -mt-9 mb-2 block w-fit rounded-[22.5%] border-4 border-background bg-background lg:hidden", correo && "hidden")} aria-label="Mi semestre: ir a la portada"><LogoMark className="block size-16" /></Link>
          <button type="button" onClick={() => setCorreo(false)} className={cn("-ml-2 mt-2 flex h-11 w-fit items-center gap-1.5 rounded-lg px-2 font-medium text-muted-foreground lg:hidden", !correo && "hidden")}><ArrowLeft aria-hidden className="size-5" />Volver</button>
          <h1 className={cn("text-3xl font-semibold leading-tight tracking-tight tiny:max-lg:text-2xl", correo && "max-lg:text-2xl")}>{up ? "Crea tu cuenta" : <><span className="lg:hidden">Entra a Mi semestre</span><span className="max-lg:hidden">Entra a tu cuenta</span></>}</h1>
          <p className={cn("mt-2 text-muted-foreground tiny:max-lg:hidden", correo && "max-lg:hidden")}>
            {code ? "Un amigo te compartió un código. Entra y lo abrimos por ti." : up ? "Gratis, y con tus datos en todos tus dispositivos." : "Para ver cómo va tu semana."}
          </p>

          <TarjetaApp className={cn("mt-5 short:mt-3 lg:hidden", correo && "hidden")} />

          <button
            type="button"
            onClick={google}
            disabled={!!busy}
            className={cn(opcion, "mt-5 short:max-lg:mt-3 lg:mt-7", correo && "max-lg:hidden")}
          >
            {busy === "google" ? <Loader2 className="size-5 animate-spin" /> : <GoogleIcon />}
            Continuar con Google
          </button>
          <button type="button" onClick={() => { setError(null); setCorreo(true) }} disabled={!!busy} className={cn(opcion, "mt-3 lg:hidden", correo && "hidden")}>
            <Mail aria-hidden className="size-5" />Continuar con tu correo
          </button>
          {!correo && <div className="mt-3 empty:hidden lg:hidden">{alerta}</div>}

          <div className="my-6 flex max-lg:hidden items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />o con tu correo<span className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={submit} className={cn("space-y-4 max-lg:mt-4 short:max-lg:space-y-3", !correo && "max-lg:hidden")}>
            {up && (
              <div>
                <label htmlFor="acc-name" className="mb-1.5 block text-sm font-medium">Nombre <span className="font-normal text-muted-foreground">(opcional)</span></label>
                <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
              </div>
            )}
            <div>
              <label htmlFor="acc-email" className="mb-1.5 block text-sm font-medium">Correo</label>
              <input id="acc-email" type="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="Ej.: nombre@gmail.com" autoComplete="email" className={field} />
            </div>
            <div>
              <label htmlFor="acc-pass" className="mb-1.5 block text-sm font-medium">Contraseña</label>
              <div className="relative">
                <input
                  id="acc-pass"
                  type={show ? "text" : "password"}
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={up ? "new-password" : "current-password"}
                  aria-describedby={up ? "acc-pass-hint" : undefined}
                  className={cn(field, "pr-24")}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={show}
                  className="absolute right-0.5 top-1/2 h-11 -translate-y-1/2 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {show ? "Ocultar" : "Mostrar"}
                </button>
              </div>
              {up && <p id="acc-pass-hint" className="mt-1.5 text-xs text-muted-foreground">Mínimo 8 caracteres.</p>}
            </div>

            {alerta}

            <button
              disabled={!!busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary font-semibold text-primary-foreground transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              {busy === "email" && <Loader2 className="size-4 animate-spin" />}
              {up ? "Crear cuenta" : "Entrar"}
            </button>
          </form>

          <p className="mt-6 text-center text-muted-foreground max-lg:mt-3 short:max-lg:mt-1">
            {up ? "¿Ya tienes cuenta?" : "¿Todavía no tienes cuenta?"}{" "}
            <button type="button" onClick={() => switchMode(up ? "in" : "up")} className="inline-flex h-11 items-center font-semibold text-brand underline-offset-4 hover:underline">
              {up ? "Entrar" : "Crear una gratis"}
            </button>
          </p>
          {/* en los dos modos: quien entra por primera vez con Google también crea su cuenta aquí */}
          <p className={cn("text-center text-xs text-muted-foreground max-lg:mt-auto max-lg:pt-2 lg:mt-2", correo && "max-lg:hidden")}>
            Al continuar aceptas los <a href="/terminos.html" className="underline underline-offset-2 hover:text-foreground">Términos</a> y
            la <a href="/privacidad.html" className="underline underline-offset-2 hover:text-foreground">Política de privacidad</a>.
          </p>
        </div>
      </section>
    </div>
    </>
  )
}
