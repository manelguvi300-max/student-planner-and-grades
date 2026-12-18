"use client"

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ArrowRight, BookOpen, CalendarDays, Check, ClipboardList, FileUp, Flame, LayoutGrid, Timer, Users, type LucideIcon } from "lucide-react"
import { LogoMark } from "@/app/components/logo-mark"
import { COLORS_PALETTE, subjectVars } from "@/lib/horario-data"
import { useThemeColor } from "@/lib/use-theme-color"
import { useWide } from "@/lib/use-wide"
import { cn } from "@/lib/utils"

/* Bienvenida de la app de Android, antes del primer inicio de sesión. Cinco pantallas, una por día de la semana y cada una
   del color de una materia. app/layout.tsx decide antes de pintar si se muestra (data-intro en <html>). */

export const INTRO_KEY = "ms.intro" // ya la vio en este celular

const tint = (i: number) => subjectVars(COLORS_PALETTE[i])
const card = "rounded-2xl border border-foreground/10 bg-card text-card-foreground shadow-(--float-shadow)"
/** Pieza del dibujo: al deslizar se mueve a su propio ritmo (--d, en px) y queda en su sitio al centrarse la pantalla */
const pieza = (d: number, style?: CSSProperties) => ({ className: "intro-pieza", style: { "--d": `${d}px`, ...style } as CSSProperties })

// [día, fila, alto, color, nombre]
const BLOQUES: [number, number, number, number, string][] = [
  [0, 0, 2, 0, "Lógica"], [0, 4, 2, 5, "Redes"], [1, 1, 2, 1, "Física"], [1, 4, 1, 4, "Inglés"],
  [2, 0, 2, 5, "Redes"], [2, 3, 2, 6, "Dibujo"], [3, 1, 2, 0, "Lógica"], [3, 4, 2, 1, "Física"], [4, 0, 1, 4, "Inglés"], [4, 2, 2, 6, "Dibujo"],
]

function Horario() {
  return (
    <div className="relative pb-10">
      <div {...pieza(30)}>
        <div className={cn(card, "overflow-hidden")}>
          <div className="grid grid-cols-5 border-b py-2 text-center text-xs font-semibold text-muted-foreground">{["Lun", "Mar", "Mié", "Jue", "Vie"].map((d) => <span key={d}>{d}</span>)}</div>
          <div className="grid h-56 grid-cols-5 grid-rows-6 gap-1 p-1.5">
            {BLOQUES.map(([d, f, h, c, n], i) => (
              <span key={i} className="subject-fill animate-scale-in truncate rounded-md border px-1 pt-0.5 text-[12px] font-semibold" style={{ ...tint(c), gridColumn: d + 1, gridRow: `${f + 1} / span ${h}`, animationDelay: `${250 + i * 70}ms` }}>{n}</span>
            ))}
          </div>
        </div>
      </div>
      <div {...pieza(90)} className="intro-pieza absolute bottom-0 left-3 tight:hidden"><p className={cn(card, "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold")}><FileUp className="size-4 text-brand" />PDF o foto</p></div>
      <div {...pieza(140)} className="intro-pieza absolute bottom-0 right-3"><p className={cn(card, "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold")}><Check className="size-4 text-success" />Sin cruces</p></div>
    </div>
  )
}

function Notas() {
  return (
    <div className="space-y-3">
      <div {...pieza(30)}>
        <div className={cn(card, "p-4")}>
          <p className="flex items-center gap-2 text-lg font-semibold"><span className="size-3 rounded-full border" style={{ background: COLORS_PALETTE[0].bg, borderColor: COLORS_PALETTE[0].border }} />Cálculo II</p>
          {[["Parcial 1", "30 %", "3,0"], ["Parcial 2", "30 %", "2,6"]].map(([n, p, v]) => (
            <p key={n} className="mt-3 flex items-baseline gap-2 border-t pt-3"><span className="flex-1 font-medium">{n}</span><span className="num text-xs text-muted-foreground">{p}</span><span className="num w-10 text-right font-semibold">{v}</span></p>
          ))}
        </div>
      </div>
      <div {...pieza(100)}>
        <div className={cn(card, "flex items-center gap-4 p-4")}>
          <span className="num text-5xl font-semibold text-brand">3,3</span>
          <p className="leading-snug"><span className="font-semibold">en el final</span><span className="block text-muted-foreground">y pasas con 3,0</span></p>
        </div>
      </div>
    </div>
  )
}

function Agenda() {
  return (
    <div className="space-y-3">
      {([["18", "Parcial de Física", "Mañana", 1, true], ["21", "Entrega de Redes", "En 4 días", 5, false]] as const).map(([d, n, t, c, hot], i) => (
        <div key={n} {...pieza(30 + i * 45)}>
          <div className={cn(card, "flex items-center gap-3 p-3")}>
            <span className="subject-fill grid size-13 shrink-0 place-items-center rounded-xl border text-center leading-none" style={tint(c)}><span><span className="num block text-lg font-semibold">{d}</span><span className="mt-0.5 block text-xs">nov</span></span></span>
            <p className="min-w-0 flex-1"><span className="block truncate font-semibold">{n}</span><span className={cn("text-xs", hot ? "font-semibold text-warning" : "text-muted-foreground")}>{t}</span></p>
          </div>
        </div>
      ))}
      <div {...pieza(130)}>
        <div className={cn(card, "p-4")}>
          <p className="flex items-baseline justify-between gap-2"><span className="font-semibold">Faltas en Inglés</span><span className="text-xs text-muted-foreground"><span className="num">2</span> de <span className="num">5</span></span></p>
          <p className="mt-3 grid grid-cols-5 gap-1.5">{[0, 1, 2, 3, 4].map((i) => <span key={i} className={cn("h-3 rounded-sm border", i < 2 ? "subject-fill" : "bg-muted")} style={i < 2 ? tint(4) : undefined} />)}</p>
        </div>
      </div>
    </div>
  )
}

/** Anillo que se llena: `p` de 0 a 1 */
const Anillo = ({ p, className, grosor = 7 }: { p: number; className?: string; grosor?: number }) => (
  <svg viewBox="0 0 100 100" className={cn("absolute inset-0 size-full -rotate-90", className)}>
    <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth={grosor} opacity="0.18" />
    <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth={grosor} strokeLinecap="round" pathLength={1} strokeDasharray={`${p} 1`} />
  </svg>
)

function Estudio() {
  return (
    <div className="space-y-4">
      <div {...pieza(30)}>
        <div className={cn(card, "relative mx-auto grid size-44 place-items-center rounded-full")}>
          <span className="absolute inset-3 text-brand"><Anillo p={0.68} /></span>
          <p className="text-center"><span className="num block text-3xl font-semibold">24:10</span><span className="text-xs text-muted-foreground">Cálculo II</span></p>
        </div>
      </div>
      <div {...pieza(110)}>
        <p className={cn(card, "mx-auto flex w-fit items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold")}><Flame aria-hidden className="size-4 text-warning" /><span className="num">5</span> días seguidos</p>
      </div>
    </div>
  )
}

function Amigos() {
  const persona = (l: string, c: number) => <span key={l} className="grid size-10 place-items-center rounded-full border-2 border-card font-semibold text-[oklch(0.19_0_0)]" style={{ background: COLORS_PALETTE[c].bg }}>{l}</span>
  return (
    <div className="space-y-3">
      <div {...pieza(30)}>
        <div className={cn(card, "p-3.5")}>
          <p className="text-xs font-semibold text-muted-foreground">Jueves</p>
          {([["Tú", [[0, 2, 0], [4, 2, 5]]], ["Ana", [[1, 2, 2], [4, 1, 6]]]] as const).map(([n, bl]) => (
            <div key={n} className="mt-2 flex items-center gap-2">
              <span className="w-8 shrink-0 text-xs font-semibold">{n}</span>
              <span className="relative h-6 flex-1">{bl.map(([a, h, c]) => <span key={a} className="subject-fill absolute inset-y-0 rounded-md border" style={{ ...tint(c), left: `${a * 14}%`, width: `${h * 14 - 2}%` }} />)}<span className="absolute inset-y-0 left-[42%] w-[14%] rounded-md border border-dashed border-brand bg-brand/10" /></span>
            </div>
          ))}
        </div>
      </div>
      <div {...pieza(80)}>
        <div className={cn(card, "flex items-center gap-3 p-3.5")}>
          <span className="flex -space-x-2">{persona("A", 2)}{persona("L", 7)}</span>
          <p className="min-w-0"><span className="block font-semibold">Ana y Leo están libres</span><span className="text-xs text-muted-foreground">Igual que tú, de <span className="num">12:00</span> a <span className="num">14:00</span></span></p>
        </div>
      </div>
      <div {...pieza(130)}>
        <p className={cn(card, "flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold")}><Check className="size-4 text-success" />Almuerzo juntos · <span className="num">12:30</span></p>
      </div>
    </div>
  )
}

function Widgets() {
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-3">
      <div className="space-y-3">
        <div {...pieza(30)}>
          <div className="relative grid aspect-square place-items-center rounded-3xl border-2 text-[oklch(0.19_0_0)] shadow-(--float-shadow)" style={{ background: COLORS_PALETTE[1].bg, borderColor: COLORS_PALETTE[1].border }}>
            <span className="absolute inset-2.5" style={{ color: COLORS_PALETTE[1].border }}><Anillo p={0.7} /></span>
            <span className="num text-lg font-semibold">35:00</span>
          </div>
        </div>
        <div {...pieza(60)}><LogoMark className="mx-auto size-16" /><p className="mt-1.5 text-center text-xs font-medium">Mi semestre</p></div>
      </div>
      <div {...pieza(110)}>
        <div className={cn(card, "h-full rounded-3xl p-3")}>
          <p className="flex items-center gap-2"><span className="num text-3xl font-semibold text-brand">17</span><span className="text-xs leading-tight"><span className="block font-semibold">Jueves</span><span className="text-muted-foreground">3 clases</span></span></p>
          <div className="mt-2 space-y-1.5">
            {([["10:00", "Física", 1], ["14:00", "Redes", 5], ["18:00", "Dibujo", 6]] as const).map(([h, n, c]) => (
              <p key={h} className="subject-fill flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs" style={tint(c)}><span className="num font-semibold">{h}</span><span className="truncate font-medium">{n}</span></p>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** El dibujo ocupa justo el espacio que deja el texto, con cualquier pantalla y tamaño de letra. */
function Encaja({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = caja.current!, d = c.firstElementChild as HTMLElement
    const ro = new ResizeObserver(() => { if (c.clientHeight) d.style.scale = String(Math.min(1.4, c.clientHeight / d.offsetHeight, c.clientWidth / d.offsetWidth)) })
    ro.observe(c); ro.observe(d)
    return () => ro.disconnect()
  }, [])
  return <div ref={caja} aria-hidden className="relative my-3 min-h-24 flex-1 short:my-2"><div className="intro-dibujo absolute left-1/2 top-1/2 w-80 -translate-x-1/2 -translate-y-1/2">{children}</div></div>
}

const PANTALLAS: { dia: string; color: number; title: string; text: string; Icon: LucideIcon; how: ReactNode; Dibujo: () => ReactNode }[] = [
  { dia: "L", color: 0, title: "Importa tu semestre en un momento", text: "Sube tu horario ya inscrito o la oferta de materias: sirve el PDF oficial, un pantallazo o una foto nítida. Con la oferta, eliges la combinación sin cruces.", Icon: CalendarDays, how: <>Está en <b>Horario</b>, en «Armar horario».</>, Dibujo: Horario },
  { dia: "M", color: 1, title: "Sabe qué nota necesitas", text: "Tu promedio al día, qué nota necesitas en lo que falta y qué materias están en riesgo.", Icon: BookOpen, how: <>Está en <b>Materias</b>, en Notas.</>, Dibujo: Notas },
  { dia: "X", color: 2, title: "Que nada se te pase", text: "Parciales, entregas y faltas, con lo más cercano primero. Y el contacto y las asesorías de tus profesores.", Icon: ClipboardList, how: <>En <b>Agenda</b>, toca + para anotar algo.</>, Dibujo: Agenda },
  { dia: "J", color: 5, title: "Tu semestre con tus amigos", text: "Agrégalos con un código, compara sus horarios con el tuyo, mira quién está libre ahora y armen planes en sus horas libres.", Icon: Users, how: <>Está en <b>Amigos</b>, arriba a la derecha.</>, Dibujo: Amigos },
  { dia: "V", color: 6, title: "Estudia sin distracciones", text: "Un temporizador por materia con descansos, meta diaria y racha.", Icon: Timer, how: <>Está en <b>Enfoque</b>.</>, Dibujo: Estudio },
  { dia: "S", color: 3, title: "Todo en tu pantalla de inicio", text: "Widgets con tu próxima clase, tu día, tus notas y tus amigos, y tu horario en el calendario del celular.", Icon: LayoutGrid, how: <>Al entrar, toca <b>Activar widgets</b>.</>, Dibujo: Widgets },
]

/** Las mismas pantallas como tarjetas que se deslizan, en la portada para celular (app/components/landing.tsx). */
export function Muestrario() {
  useThemeColor(useWide(1024) === false ? "#131318" : null) // la portada empieza con el fondo del logo
  return (
    <ul tabIndex={0} aria-label="Lo que puedes hacer" className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto overscroll-x-contain px-4 sm:scroll-px-8 sm:px-8">
      {PANTALLAS.map(({ dia, title, text, Dibujo }) => (
        <li key={dia} className="flex w-[min(86%,22rem)] shrink-0 snap-start flex-col">
          <div aria-hidden className="grid h-76 place-items-center overflow-hidden rounded-2xl bg-muted px-5"><div className="w-full [zoom:0.86]"><Dibujo /></div></div>
          <h3 className="mt-4 text-balance text-xl font-semibold leading-tight tracking-tight">{title}</h3>
          <p className="mt-1.5 text-pretty leading-snug text-muted-foreground">{text}</p>
        </li>
      ))}
    </ul>
  )
}

/** Las mismas pantallas en el computador (portada): texto y dibujo lado a lado, alternando el lado. */
export function Escaparate() {
  return (
    <ul className="space-y-20">
      {PANTALLAS.map(({ dia, title, text, Icon, Dibujo }, n) => (
        <li key={dia} className="grid items-center gap-16 lg:grid-cols-2">
          <div className={cn("max-w-md", n % 2 === 1 && "lg:order-last")}>
            <Icon aria-hidden className="size-6 text-brand" />
            <h3 className="mt-4 text-balance text-3xl font-semibold leading-tight tracking-tight">{title}</h3>
            <p className="mt-3 text-pretty text-lg leading-relaxed text-muted-foreground">{text}</p>
          </div>
          <div aria-hidden className="grid h-96 place-items-center overflow-hidden rounded-3xl bg-muted px-10"><div className="w-full max-w-sm"><Dibujo /></div></div>
        </li>
      ))}
    </ul>
  )
}

export function Bienvenida({ onDone, signedIn }: { /** «up»: crear cuenta; «in»: ya tiene */ onDone: (mode: "in" | "up") => void; /** ya tiene la sesión: al terminar entra a la app */ signedIn?: boolean }) {
  const track = useRef<HTMLDivElement>(null)
  const [i, setI] = useState(0)
  const [color, setColor] = useState<string | null>(null)
  const last = i === PANTALLAS.length - 1
  useEffect(() => {
    const t = track.current
    if (t?.offsetParent) setColor(getComputedStyle(t.children[i]).backgroundColor) // oculta (ya la vio): la barra de estado no se toca
  }, [i])
  useThemeColor(color)

  const go = (n: number) => track.current?.scrollTo({ left: n * track.current.clientWidth, behavior: document.documentElement.dataset.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })
  function done(mode: "in" | "up") {
    try { localStorage.setItem(INTRO_KEY, "1") } catch {}
    delete document.documentElement.dataset.intro
    onDone(mode)
  }

  return (
    <section aria-label="Bienvenida" className="relative hidden h-dvh overflow-hidden [[data-intro]_&]:block">
      <div ref={track} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain">
        {PANTALLAS.map(({ dia, color, title, text, Icon, how, Dibujo }, n) => (
          <article key={dia} aria-hidden={n !== i} className="subject-fill intro-pantalla h-full w-full shrink-0 snap-center snap-always pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-[calc(4rem+env(safe-area-inset-top))]" style={tint(color)}>
            {/* si la letra del teléfono es muy grande, se desplaza aquí dentro, sin pasar por detrás de los botones */}
            <div className="no-scrollbar h-full overflow-y-auto overflow-x-clip"><div className="mx-auto flex min-h-full max-w-md flex-col px-6">
              <Encaja><Dibujo /></Encaja>
              <h2 className="text-balance text-3xl tiny:text-2xl font-semibold leading-[1.12] tracking-tight">{title}</h2>
              <p className="mt-2.5 text-pretty short:mt-1.5 opacity-80">{text}</p>
              <p className="mt-4 flex items-start gap-3 border-t border-current/20 pt-4 short:mt-2.5 short:pt-2.5 text-sm leading-snug"><Icon aria-hidden className="mt-0.5 size-5 shrink-0" /><span>{how}</span></p>
            </div></div>
          </article>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 mx-auto flex max-w-md items-center justify-between px-6 pt-[calc(0.75rem+env(safe-area-inset-top))] text-(--subject-ink) *:pointer-events-auto">
        <span className="flex items-center gap-2.5 font-semibold"><LogoMark className="size-9" /><span className={cn(last && "max-[20rem]:hidden")}>Mi semestre</span></span>
        <button type="button" onClick={() => done("in")} className="-mr-2 h-11 rounded-lg px-2 font-medium">{last && !signedIn ? "Ya tengo cuenta" : "Saltar"}</button>
      </div>

      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-md items-center justify-between gap-3 px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] text-(--subject-ink)">
        <div role="group" aria-label="Pantallas" className="-ml-1.5 flex">
          {PANTALLAS.map((p, n) => (
            <button key={p.dia} type="button" onClick={() => go(n)} aria-label={`Pantalla ${n + 1} de ${PANTALLAS.length}: ${p.title}`} aria-current={n === i ? "step" : undefined} className="grid h-12 w-[clamp(26px,8vw,36px)] place-items-center max-[20rem]:w-7">
              <span className={cn("grid size-[32px] place-items-center rounded-full text-[14px] font-semibold transition-[background-color,color] duration-200", n === i ? "bg-primary text-primary-foreground" : "opacity-60")}>{p.dia}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => (last ? done("up") : go(i + 1))} className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 tight:px-3 font-semibold min-[23rem]:px-5 text-primary-foreground">{last ? (signedIn ? "Entrar" : "Empezar") : "Siguiente"}<ArrowRight aria-hidden className="size-4 max-[20rem]:hidden" /></button>
      </div>
    </section>
  )
}
