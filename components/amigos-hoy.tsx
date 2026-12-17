"use client"

import { hourLabel, minutesToLabel, subjectVars, type ColorSwatch } from "@/lib/horario-data"
import { FREE_FROM, FREE_TO, type Span } from "@/lib/social"
import { useSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"

export type Busy = Span & { name?: string; /** Plan con amigos: en el color de énfasis, como en Horario */ plan?: boolean }
export type DayRow = {
  id: string; avatar: React.ReactNode; name: string; text?: string; free?: boolean
  color: ColorSwatch
  /** null mientras cargan los horarios */
  busy: Busy[] | null
  onOpen?: () => void
}

/** Franja de horas que cubre a todos: con la misma para cada fila, los ratos libres se comparan de arriba abajo. */
export function franja(all: Span[]) {
  const from = Math.floor(Math.min(FREE_FROM, ...all.map((b) => b.start)) / 60) * 60, to = Math.ceil(Math.max(FREE_TO, ...all.map((b) => b.end)) / 60) * 60
  return { from, to, left: (m: number) => `${((m - from) / (to - from)) * 100}%` }
}

/** Celular: el día de una persona en una barra. Lo lleno es clase o plan; lo vacío, rato libre. */
export function BarraDia({ busy, color, nowMin, eje }: { busy: Busy[] | null; color: ColorSwatch; nowMin: number | null; eje: ReturnType<typeof franja> }) {
  if (!busy) return <span className="skeleton block h-2.5 rounded-full" />
  const now = nowMin !== null && nowMin >= eje.from && nowMin <= eje.to ? nowMin : null
  return (
    <span aria-hidden className="relative block h-2.5">
      <span className="absolute inset-0 overflow-hidden rounded-full bg-foreground/[0.08]">
        {busy.map((b, i) => <span key={i} className="absolute inset-y-0 border-x border-card" style={{ left: eje.left(b.start), width: `${((b.end - b.start) / (eje.to - eje.from)) * 100}%`, background: b.plan ? "var(--brand)" : color.border }} />)}
      </span>
      {now !== null && <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-now outline-2 outline-card" style={{ left: eje.left(now) }} />}
    </span>
  )
}

const cols = "grid grid-cols-[16rem_minmax(0,1fr)]"

/** El día de todos, una persona por fila y con las mismas horas: quién está en clase y a qué hora coinciden, de un vistazo. */
export function DiaDeTodos({ rows, nowMin }: { rows: DayRow[]; /** null si el día que se muestra no es hoy */ nowMin: number | null }) {
  const { settings } = useSettings()
  const { from, to, left } = franja(rows.flatMap((r) => r.busy ?? []))
  const hours = Array.from({ length: (to - from) / 60 - 1 }, (_, i) => from / 60 + i + 1).filter((h) => h % 2 === 0)
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const now = nowMin !== null && nowMin >= from && nowMin <= to ? nowMin : null

  return (
    <div className="surface overflow-hidden rounded-xl border bg-card">
      <div aria-hidden className={cn(cols, "h-9 border-b text-xs text-muted-foreground")}>
        <span />
        <div className="relative mr-4">
          {hours.map((h) => (now === null || Math.abs(h * 60 - now) > 85) && <span key={h} className="num absolute top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap" style={{ left: left(h * 60) }}>{hourLabel(h, settings.timeFormat)}</span>)}
          {now !== null && <span className="num absolute top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-md bg-now px-1 py-0.5 font-semibold text-background" style={{ left: left(now) }}>{label(now)}</span>}
        </div>
      </div>
      <ul className="divide-y">
        {rows.map((r) => {
          const inner = <>
            <span className="flex min-w-0 items-center gap-3 px-3">
              {r.avatar}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.name}</span>
                {r.text && <span className={cn("block truncate text-xs", r.free ? "font-medium text-success" : "text-muted-foreground")}>{r.text}</span>}
              </span>
            </span>
            <span className="relative mr-4 block self-stretch">
              {hours.map((h) => <span key={h} aria-hidden className="absolute inset-y-0 border-l border-dashed border-border/70" style={{ left: left(h * 60) }} />)}
              {now !== null && <span aria-hidden className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-now" style={{ left: left(now) }} />}
              {!r.busy ? <span className="skeleton absolute inset-x-0 inset-y-2.5 rounded-md" />
                : r.busy.map((b, i) => (
                  <span key={i} title={`${b.name ?? "Ocupado"}, ${label(b.start)} a ${label(b.end)}`}
                    className={cn("absolute inset-y-2.5 flex items-center overflow-hidden rounded-md border px-1.5 text-xs font-medium", b.plan ? "border-brand bg-brand text-brand-foreground" : "subject-fill")}
                    style={{ left: left(b.start), width: `calc(${((b.end - b.start) / (to - from)) * 100}% - 2px)`, ...(!b.plan ? subjectVars(r.color) : undefined) }}>
                    {b.end - b.start >= 60 && <span className="truncate">{b.name}</span>}
                  </span>
                ))}
            </span>
          </>
          return <li key={r.id}>{r.onOpen
            ? <button type="button" onClick={r.onOpen} className={cn(cols, "lift min-h-16 w-full items-center text-left")}>{inner}</button>
            : <div className={cn(cols, "min-h-16 items-center")}>{inner}</div>}</li>
        })}
      </ul>
    </div>
  )
}
