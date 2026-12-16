"use client"

import { useState } from "react"
import { Plus, Users } from "lucide-react"
import { DAYS, DAY_SHORT, hourLabel, minutesToLabel, subjectVars, type ColorSwatch } from "@/lib/horario-data"
import { addDays, dateOf, freeSpans, placeDay, weekdayOf, FREE_FROM, FREE_TO, type Block, type Occurrence, type Person, type Plan } from "@/lib/social"
import { durText, planTagText, PersonAvatar, PlanTag } from "@/components/amigos-parts"
import { useSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"

export type Row = { person: Person; label: string; color: ColorSwatch; blocks: Block[] }

const PAD = 12

/**
 * Los horarios de varias personas, uno encima del otro: cada quien en su carril y con su color. Donde coinciden en una
 * clase, el bloque es uno solo. Donde nadie tiene nada, un espacio punteado que se toca para agendar algo.
 * Con un solo día (celular) los carriles llevan nombre; con la semana (PC), la leyenda de colores va arriba.
 */
export function CompararHorarios({ rows, days, monday, plans, now, px, onFree, onPlan, onDay }: {
  rows: Row[]
  days: number[]
  /** Lunes de la semana que se muestra */
  monday: string
  plans: Occurrence[]
  now: { date: string; day: number; min: number } | null
  /** Alto de una hora */
  px: number
  onFree: (date: string, start: number, end: number) => void
  onPlan: (plan: Plan) => void
  /** PC: tocar el nombre de un día lo abre solo, más ancho */
  onDay?: (day: number) => void
}) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [picked, setPicked] = useState<string | null>(null)
  const single = days.length === 1
  const n = rows.length
  const all = rows.map((r) => r.blocks)

  const shown = [...all.flat().filter((b) => days.includes(b.day)), ...plans.map((o) => o.plan)]
  const from = Math.floor(Math.min(FREE_FROM, ...shown.map((b) => b.start)) / 60) * 60
  const to = Math.ceil(Math.max(FREE_TO, ...shown.map((b) => b.end)) / 60) * 60
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from / 60 + i)
  const top = (m: number) => ((m - from) / 60) * px + PAD
  const height = top(to) + PAD
  // el texto del bloque solo si su carril es ancho; si no, queda el color y el detalle sale al tocarlo
  const roomy = single ? n <= 4 : n <= 2
  const names = (list: string[]) => list.join(", ").replace(/, ([^,]*)$/, " y $1")

  return (
    <div className="surface rounded-xl border bg-card">
      {single ? (
        <div className="sticky top-[var(--appbar-h)] z-20 flex rounded-t-xl border-b bg-card py-2 lg:static">
          <div className="w-12 shrink-0 lg:w-16" />
          {rows.map((r) => (
            <div key={r.person.id} className="flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5">
              <PersonAvatar person={r.person} color={r.color} className="size-8" />
              <span className="max-w-full truncate text-xs font-medium">{r.label}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex border-b py-1.5">
          <div className="w-16 shrink-0" />
          {days.map((d) => {
            const today = now?.date === addDays(monday, d)
            return (
              <button key={d} type="button" onClick={() => onDay?.(d)} title={`Ver solo el ${DAYS[d].toLowerCase()}`}
                className="mx-0.5 flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg transition-colors hover:bg-muted">
                <span className={cn("font-semibold", !today && "text-muted-foreground")}>{DAY_SHORT[d]}{today && <span className="sr-only"> (hoy)</span>}</span>
                <span className={cn("num grid size-7 place-items-center rounded-full font-semibold", today && "bg-brand text-brand-foreground")}>{dateOf(addDays(monday, d)).getDate()}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="flex overflow-hidden" style={{ height }}>
        <div className={cn("relative shrink-0", single ? "w-12 lg:w-16" : "w-16")}>
          {hours.map((h) => (
            <span key={h} className="num absolute right-2 text-xs text-muted-foreground" style={{ top: top(h * 60) - 9 }}>
              {single ? <><span className="lg:hidden">{settings.timeFormat === "12h" ? h % 12 || 12 : h}</span><span className="max-lg:hidden">{hourLabel(h, settings.timeFormat)}</span></> : hourLabel(h, settings.timeFormat)}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const date = addDays(monday, d)
          const placed = placeDay(all, d)
          const dayPlans = plans.filter((o) => weekdayOf(o.date) === d).map((o) => o.plan)
          const free = n < 2 ? [] : freeSpans([...all.flat().filter((b) => b.day === d), ...dayPlans])
          const isToday = now?.date === date
          return (
            <div key={d} className="relative min-w-0 flex-1 border-l border-border/70">
              {isToday && !single && <div aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/[0.04]" />}
              {hours.map((h) => <div key={h} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: top(h * 60) }} />)}

              {free.map((s) => (
                <button key={s.start} type="button" onClick={() => onFree(date, s.start, s.end)}
                  aria-label={`${DAYS[d]}, libres de ${label(s.start)} a ${label(s.end)}. Agendar algo`} title={`Libres de ${label(s.start)} a ${label(s.end)}: agendar algo`}
                  className="group absolute inset-x-1 grid place-items-center overflow-hidden rounded-md border border-dashed border-brand/45 bg-brand/[0.04] text-xs font-medium text-brand transition-colors hover:bg-brand/[0.12] active:bg-brand/[0.16]"
                  style={{ top: top(s.start) + 1, height: ((s.end - s.start) / 60) * px - 3 }}>
                  <span className="flex items-center gap-1 whitespace-nowrap px-0.5">
                    <Plus aria-hidden className={cn("size-3.5 shrink-0", !single && "max-[85rem]:hidden")} />
                    {single ? `Libres ${label(s.start)} – ${label(s.end)}` : `Libres ${durText(s.end - s.start)}`}
                  </span>
                </button>
              ))}

              {placed.map(({ block: b, lane, span, who: inIt, together }) => {
                const h = Math.max(((b.end - b.start) / 60) * px - 3, 20)
                const who = inIt.map((i) => rows[i].label)
                const detail = [names(who), b.name ?? "Ocupado", `${label(b.start)}–${label(b.end)}`, b.room].filter(Boolean).join(" · ")
                const key = `${d}-${lane}-${b.start}`
                const text = roomy || span > 1
                return (
                  <button key={key} type="button" title={detail} aria-label={`${detail}${together ? ". Clase en común" : ""}`}
                    onClick={() => setPicked((p) => (p === detail ? null : detail))}
                    className={cn("absolute overflow-hidden rounded-md border py-1 text-left text-xs leading-tight transition-[filter] hover:z-10 hover:brightness-95 dark:hover:brightness-110",
                      single || span > 1 ? "px-1.5" : "px-1",
                      // la clase en común va en tinta: es lo único que no es el color de una sola persona
                      together ? "border-foreground bg-foreground text-background" : "subject-fill",
                      picked === detail && "ring-2 ring-brand ring-offset-1 ring-offset-card")}
                    style={{ ...(together ? {} : subjectVars(rows[lane].color)), top: top(b.start) + 1, height: h, left: `calc(${(lane / n) * 100}% + 2px)`, width: `calc(${(span / n) * 100}% - 4px)` }}>
                    {text ? (
                      <>
                        <span className="hyphens-auto font-semibold [overflow-wrap:anywhere]" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((h - 8) / 16) - (single && h > 56 ? 1 : 0)), overflow: "hidden" }}>
                          {together && <Users aria-hidden className="mr-1 inline size-3 -translate-y-px" />}{b.name ?? "Ocupado"}
                        </span>
                        {/* quiénes: el color de cada persona, si no son todos los que se ven */}
                        {together && n > 2 && h > 40 && <span aria-hidden className="my-0.5 flex gap-1">{inIt.map((i) => <span key={i} className="size-2 rounded-full" style={{ background: rows[i].color.bg }} />)}</span>}
                        {single && h > 56 && (n < 3 || span > 1) && <span className="block truncate tabular-nums opacity-80">{label(b.start)}–{label(b.end)}</span>}
                      </>
                    ) : together && <Users aria-hidden className="mx-auto size-3" />}
                  </button>
                )
              })}

              {dayPlans.map((p) => {
                const h = Math.max(((p.end - p.start) / 60) * px - 3, 22)
                return (
                  <button key={p.id} type="button" onClick={() => onPlan(p)} aria-label={`Plan: ${p.title}, ${DAYS[d]} de ${label(p.start)} a ${label(p.end)}, ${planTagText(p)}`} title={`${p.title} · ${label(p.start)}–${label(p.end)} · ${planTagText(p)}`}
                    className="absolute inset-x-1 z-[5] overflow-hidden rounded-md bg-brand px-2 py-1 text-left text-xs leading-tight text-brand-foreground transition-[filter] hover:brightness-110"
                    style={{ top: top(p.start) + 1, height: h }}>
                    <span className={cn("font-semibold", h >= 56 ? "line-clamp-2" : "block truncate")}>{p.title}</span>
                    {h >= 40 && <PlanTag plan={p} short={!single} className="mt-0.5 [&_svg]:size-3" />}
                  </button>
                )
              })}

              {isToday && now && now.min >= from && now.min <= to && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-now" style={{ top: top(now.min) }} />
              )}
            </div>
          )
        })}
      </div>

      {/* Pista y detalle en el mismo sitio: lo que no cabe en un bloque se lee aquí al tocarlo */}
      <p role="status" className="min-h-11 border-t px-4 py-2.5 text-sm text-muted-foreground">
        {picked ?? "Toca un espacio libre para agendar algo."}
      </p>
    </div>
  )
}
