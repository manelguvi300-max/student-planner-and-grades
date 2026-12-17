"use client"

import { hourLabel, minutesToLabel, subjectVars, type ColorSwatch } from "@/lib/horario-data"
import { FREE_FROM, FREE_TO, type Span } from "@/lib/social"
import { useSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"

export type Busy = Span & { name?: string; /** Plan con amigos: en el color de énfasis, como en Horario */ plan?: boolean }
export type DayRow = {
  id: string; avatar: React.ReactNode; name: string; text?: string; free?: boolean
  /** Sin color, un grupo: lo ocupado de todos a la vez */
  color?: ColorSwatch
  /** null mientras cargan los horarios */
  busy: Busy[] | null
  onOpen?: () => void
}

const cols = "grid grid-cols-[16rem_minmax(0,1fr)]"

/** El día de todos, una persona por fila y con las mismas horas: quién está en clase y a qué hora coinciden, de un vistazo. */
export function DiaDeTodos({ rows, nowMin }: { rows: DayRow[]; /** null si el día que se muestra no es hoy */ nowMin: number | null }) {
  const { settings } = useSettings()
  const all = rows.flatMap((r) => r.busy ?? [])
  const from = Math.floor(Math.min(FREE_FROM, ...all.map((b) => b.start)) / 60) * 60, to = Math.ceil(Math.max(FREE_TO, ...all.map((b) => b.end)) / 60) * 60
  const left = (m: number) => `${((m - from) / (to - from)) * 100}%`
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
                    className={cn("absolute inset-y-2.5 flex items-center overflow-hidden rounded-md border px-1.5 text-xs font-medium", b.plan ? "border-brand bg-brand text-brand-foreground" : r.color ? "subject-fill" : "border-input bg-muted text-muted-foreground")}
                    style={{ left: left(b.start), width: `calc(${((b.end - b.start) / (to - from)) * 100}% - 2px)`, ...(r.color && !b.plan ? subjectVars(r.color) : undefined) }}>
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
