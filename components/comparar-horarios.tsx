"use client"

import { useState } from "react"
import { Plus, Users } from "lucide-react"
import { DAYS, DAY_SHORT, hourLabel, minutesToLabel, subjectVars, type ColorSwatch } from "@/lib/horario-data"
import { addDays, dateOf, freeSpans, placeDay, weekdayOf, FREE_FROM, FREE_TO, type Block, type Occurrence, type Person, type Placed, type Plan } from "@/lib/social"
import { AvatarStack, durText, planTagText, PersonAvatar, PlanTag } from "@/components/amigos-parts"
import { useSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"

export type Row = { person: Person; label: string; color: ColorSwatch; blocks: Block[] }
type Common = {
  rows: Row[]
  /** Lunes de la semana que se muestra */
  monday: string
  plans: Occurrence[]
  now: { date: string; day: number; min: number } | null
  onFree: (date: string, start: number, end: number) => void
  onPlan: (plan: Plan) => void
}

const PAD = 12
const names = (list: string[]) => list.join(", ").replace(/, ([^,]*)$/, " y $1")
const clamp = (lines: number): React.CSSProperties => ({ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, lines), overflow: "hidden" })
/** La clase en común va en tinta: es lo único que no es el color de una sola persona. Los planes, en índigo, como en Horario. */
const fill = (p: Placed) => (p.plan ? "border-brand bg-brand text-brand-foreground" : p.who.length > 1 ? "border-foreground bg-foreground text-background" : "subject-fill")
const fillVars = (p: Placed, rows: Row[]) => (p.block && p.who.length < 2 ? subjectVars(rows[p.who[0]].color) : undefined)
/** Sin AM/PM, donde la hora de al lado ya lo dice */
const bare = (t: string) => t.replace(/ [AP]M$/, "")
/** «8:00–10:00 AM»: si los dos son AM (o PM), se dice una vez */
const range = (a: string, b: string, sep = "–") => `${a.slice(-2) === b.slice(-2) ? bare(a) : a}${sep}${b}`
/** Horas que muestra la cuadrícula: de 7 a 20, o más si alguien tiene algo antes o después */
function axis(shown: { start: number; end: number }[]) {
  const from = Math.floor(Math.min(FREE_FROM, ...shown.map((b) => b.start)) / 60) * 60
  const to = Math.ceil(Math.max(FREE_TO, ...shown.map((b) => b.end)) / 60) * 60
  return { from, to, hours: Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from / 60 + i) }
}
const isFree = (rows: Row[], day: number, plans: Plan[]) => (rows.length < 2 ? [] : freeSpans([...rows.flatMap((r) => r.blocks).filter((b) => b.day === day), ...plans]))

/**
 * PC: los horarios de varias personas sobre la misma semana, con los bloques de siempre (todo el ancho del día). Solo lo
 * que se cruza va lado a lado; al tocarlo se abre completo. Donde nadie tiene nada, un espacio que se toca para agendar.
 */
export function CompararHorarios({ rows, days, monday, plans, now, px, onFree, onPlan, onDay }: Common & {
  days: number[]
  /** Alto de una hora */
  px: number
  /** Tocar el nombre de un día lo abre solo, más ancho */
  onDay: (day: number) => void
}) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [picked, setPicked] = useState<string | null>(null)
  const single = days.length === 1
  const all = rows.map((r) => r.blocks)

  const { from, to, hours } = axis([...all.flat().filter((b) => days.includes(b.day)), ...plans.filter((o) => days.includes(weekdayOf(o.date))).map((o) => o.plan)])
  const top = (m: number) => ((m - from) / 60) * px + PAD

  return (
    <div className="surface rounded-xl border bg-card">
      {!single && (
        <div className="flex border-b py-1.5">
          <div className="w-16 shrink-0" />
          {days.map((d) => {
            const today = now?.date === addDays(monday, d)
            return (
              <button key={d} type="button" onClick={() => onDay(d)} title={`Ver solo el ${DAYS[d].toLowerCase()}`}
                className="mx-0.5 flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg transition-colors hover:bg-muted">
                <span className={cn("font-semibold", !today && "text-muted-foreground")}>{DAY_SHORT[d]}{today && <span className="sr-only"> (hoy)</span>}</span>
                <span className={cn("num grid size-7 place-items-center rounded-full font-semibold", today && "bg-brand text-brand-foreground")}>{dateOf(addDays(monday, d)).getDate()}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="flex overflow-hidden" style={{ height: top(to) + PAD }}>
        <div className="relative w-16 shrink-0">
          {hours.map((h) => <span key={h} className="num absolute right-2 text-xs text-muted-foreground" style={{ top: top(h * 60) - 9 }}>{hourLabel(h, settings.timeFormat)}</span>)}
        </div>
        {days.map((d) => {
          const date = addDays(monday, d)
          const dayPlans = plans.filter((o) => weekdayOf(o.date) === d).map((o) => o.plan)
          const isToday = now?.date === date
          return (
            <div key={d} className="relative min-w-0 flex-1 border-l border-border/70">
              {isToday && !single && <div aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/[0.04]" />}
              {hours.map((h) => <div key={h} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: top(h * 60) }} />)}

              {isFree(rows, d, dayPlans).map((s) => (
                <button key={s.start} type="button" onClick={() => onFree(date, s.start, s.end)}
                  aria-label={`${DAYS[d]}, libres de ${label(s.start)} a ${label(s.end)}. Agendar algo`} title={`Libres de ${label(s.start)} a ${label(s.end)}: agendar algo`}
                  className="absolute inset-x-1 grid place-items-center overflow-hidden rounded-md border border-dashed border-brand/45 bg-brand/[0.04] text-xs font-medium text-brand transition-colors hover:bg-brand/[0.12] active:bg-brand/[0.16]"
                  style={{ top: top(s.start) + 1, height: ((s.end - s.start) / 60) * px - 3 }}>
                  <span className="flex items-center gap-1 whitespace-nowrap px-0.5">
                    <Plus aria-hidden className={cn("size-3.5 shrink-0", !single && "max-[85rem]:hidden")} />
                    {single ? `Libres ${label(s.start)} – ${label(s.end)}` : `Libres ${durText(s.end - s.start)}`}
                  </span>
                </button>
              ))}

              {placeDay(all, d, dayPlans).map((p) => {
                const { block: b, plan } = p
                const key = plan?.id ?? `${d}-${p.who[0]}-${p.start}`
                const open = picked === key // se abre completo, encima de lo que tenga al lado
                const narrow = p.cols > 1 && !open && !single
                const h = Math.max(((p.end - p.start) / 60) * px - 3, 20)
                const together = p.who.length > 1
                const who = names(p.who.map((i) => rows[i].label))
                const name = plan?.title ?? b?.name ?? "Ocupado"
                const time = single ? range(label(p.start), label(p.end)) : `${bare(label(p.start))}–${bare(label(p.end))}` // en la semana, AM o PM ya lo dice el eje
                const lines = Math.floor((h - 8) / 16)
                const sliver = narrow && p.cols > 2 && p.span < 2 // tan angosto que el nombre se lee de lado
                return (
                  <button key={key} type="button" aria-expanded={plan ? undefined : open}
                    title={[name, time, who || null, plan ? planTagText(plan) : b?.room].filter(Boolean).join(" · ")}
                    aria-label={[plan ? `Plan: ${name}` : name, who && (together ? `en común: ${who}` : who), `${DAYS[d]} de ${label(p.start)} a ${label(p.end)}`, plan ? planTagText(plan) : b?.room].filter(Boolean).join(", ")}
                    onClick={() => (plan ? onPlan(plan) : setPicked(open ? null : key))}
                    onBlur={() => setPicked((x) => (x === key ? null : x))}
                    className={cn("absolute overflow-hidden rounded-md border text-left text-xs leading-tight transition-[filter] hyphens-auto [overflow-wrap:anywhere] hover:brightness-95 dark:hover:brightness-110",
                      sliver ? "grid place-items-center" : narrow ? "px-1.5 py-1" : "px-2 py-1.5", open ? "float z-20" : "hover:z-10", fill(p))}
                    style={{
                      ...fillVars(p, rows), top: top(p.start) + 1, ...(open ? { minHeight: h } : { height: h }),
                      left: open ? 4 : `calc(${p.col} * (100% - 8px) / ${p.cols} + 4px)`, width: open ? "calc(100% - 8px)" : `calc(${p.span} * (100% - 8px) / ${p.cols} - ${p.col + p.span < p.cols ? 2 : 0}px)`,
                    }}>
                    {sliver ? <span className="max-h-full truncate py-1 font-semibold [writing-mode:vertical-rl]">{name}</span> : <>
                    <span className="font-semibold" style={open ? { display: "block" } : clamp(narrow ? lines - (lines > 2 ? 1 : 0) : h < 70 ? 1 : 2)}>
                      {together && <Users aria-hidden className="mr-1 inline size-3 -translate-y-px" />}{name}
                    </span>
                    {narrow ? lines > 2 && !plan && <span className="block truncate opacity-80">{who}</span>
                      : (open || h >= 44) && <span className="mt-0.5 block truncate tabular-nums opacity-80">{time}</span>}
                    {who && !narrow && (open || h >= (single ? 52 : 82)) && <span className="block truncate opacity-80">{who}</span>}
                    {plan && !narrow && h >= 60 && <PlanTag plan={plan} short={!single} className="mt-0.5 [&_svg]:size-3" />}
                    {b?.room && !narrow && (open || h >= 90) && <span className={cn("block opacity-80", !open && "truncate")}>{b.room}</span>}
                    </>}
                  </button>
                )
              })}

              {isToday && now && now.min >= from && now.min <= to && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 z-30 h-0.5 bg-now" style={{ top: top(now.min) }} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const HOUR = 56 // celular: alto de una hora. Una clase de 1 h alcanza a mostrar nombre y hora
/**
 * Celular: un día sobre una cuadrícula de una hora por fila, siempre la misma haya pocas o muchas clases. Cada clase es una
 * tarjeta a escala con la cara de quien la tiene; lo que se cruza va lado a lado y, al tocarlo, se abre completo.
 */
export function CompararDia({ rows, day, monday, plans, onFree, onPlan }: Omit<Common, "now"> & { day: number }) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [picked, setPicked] = useState<string | null>(null)
  const dayPlans = plans.filter((o) => weekdayOf(o.date) === day).map((o) => o.plan)
  const placed = placeDay(rows.map((r) => r.blocks), day, dayPlans)
  const { from, to, hours } = axis(placed)
  const top = (m: number) => ((m - from) / 60) * HOUR + PAD
  const people = Object.fromEntries(rows.map((r) => [r.person.id, r.color]))

  return (
    <div className="relative" style={{ height: top(to) + PAD }}>
      {hours.map((h) => (
        <div key={h} aria-hidden className="absolute inset-x-0 flex h-4 -translate-y-1/2 items-center" style={{ top: top(h * 60) }}>
          <span className="num w-12 shrink-0 text-xs text-muted-foreground">{hourLabel(h, settings.timeFormat)}</span>
          <span className="flex-1 border-t border-border" />
        </div>
      ))}
      <div className="absolute inset-y-0 left-12 right-0">
        {/* libre: apenas un tinte, para que la cuadrícula se siga viendo */}
        {isFree(rows, day, dayPlans).map((s) => (
          <button key={s.start} type="button" onClick={() => onFree(addDays(monday, day), s.start, s.end)} aria-label={`Libres de ${label(s.start)} a ${label(s.end)}. Agendar algo`}
            className="absolute inset-x-0 flex items-start justify-between gap-2 rounded-xl bg-brand/[0.05] px-3 pt-3 text-left text-sm leading-tight text-brand transition-colors active:bg-brand/[0.14]"
            style={{ top: top(s.start) + 2, height: ((s.end - s.start) / 60) * HOUR - 3 }}>
            <span className="min-w-0 truncate font-medium">{s.end - s.start >= FREE_TO - FREE_FROM ? "Libres todo el día" : `${durText(s.end - s.start)} libres`}</span>
            <span className="flex shrink-0 items-center gap-1 font-medium"><Plus aria-hidden className="size-4" />Agendar</span>
          </button>
        ))}

        {placed.map((p) => {
          const { block: b, plan } = p
          const key = plan?.id ?? `${p.who[0]}-${p.start}`
          const who = p.who.map((i) => rows[i])
          const open = picked === key, narrow = p.cols > 1 && !open
          const h = Math.max(((p.end - p.start) / 60) * HOUR - 3, 22)
          const name = plan?.title ?? b?.name ?? "Ocupado"
          const whoText = names(who.map((r) => r.label))
          const time = narrow ? `${bare(label(p.start))} – ${bare(label(p.end))}` : range(label(p.start), label(p.end), " – ")
          const about = [plan ? planTagText(plan) : whoText, b?.room ?? plan?.place].filter(Boolean).join(" · ")
          // qué cabe, de lo más importante a lo menos: nombre, hora, cara y quién/dónde
          const pad = h < 45 ? 2 : h < 80 ? 6 : 8
          const face = open || (narrow ? p.cols < 3 && h > 80 : h > 45)
          const showTime = open || h > 45, showAbout = open || (!narrow && h > 80)
          const lines = Math.max(1, Math.floor((h - 2 - pad * 2 - (showTime ? (narrow && face ? 22 : 18) : 0) - (showAbout ? 18 : 0)) / 20))
          return (
            <button key={key} type="button" aria-expanded={plan ? undefined : open} onClick={() => (plan ? onPlan(plan) : setPicked(open ? null : key))}
              aria-label={[plan ? `Plan: ${name}` : name, whoText && (who.length > 1 ? `en común: ${whoText}` : whoText), `de ${label(p.start)} a ${label(p.end)}`, plan ? planTagText(plan) : b?.room].filter(Boolean).join(", ")}
              className={cn("absolute flex overflow-hidden rounded-xl border text-left transition-[filter] active:brightness-95", fill(p),
                narrow ? "items-start hyphens-auto px-2 [overflow-wrap:anywhere]" : "items-start gap-2.5 px-2.5", open && "float z-10 animate-fade-in")}
              style={{
                ...fillVars(p, rows), top: top(p.start) + 2, ...(open ? { minHeight: h, paddingBlock: 8 } : { height: h, paddingBlock: pad }),
                left: open ? 0 : `${(p.col / p.cols) * 100}%`, width: open ? "100%" : `calc(${(p.span / p.cols) * 100}% - ${p.col + p.span < p.cols ? 3 : 0}px)`,
              }}>
              {face && !narrow && (plan ? <Users aria-hidden className="m-2 size-5 shrink-0" />
                : who.length > 1 ? <AvatarStack people={who.map((r) => r.person)} colors={people} />
                : <PersonAvatar person={who[0].person} color={who[0].color} className="size-9 bg-card! text-foreground!" />)}
              <span className="min-w-0 max-w-full flex-1">
                <span className={cn(h < 45 && !open ? "text-xs" : "text-sm", "font-semibold leading-tight")} style={open ? { display: "block" } : clamp(lines)}>{name}</span>
                {showTime && (
                  <span className="mt-0.5 flex items-center gap-1 text-xs leading-tight tabular-nums">
                    {narrow && face && who.length === 1 && <PersonAvatar person={who[0].person} color={who[0].color} className="size-5 border bg-card! text-[0.5rem] text-foreground!" />}
                    <span className="min-w-0 truncate opacity-80">{narrow && p.cols > 2 ? whoText : time}</span>
                  </span>
                )}
                {showAbout && <span className={cn("mt-0.5 block text-xs leading-tight opacity-80", !open && "truncate")}>{about}</span>}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
