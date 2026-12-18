"use client"

import { useState } from "react"
import { Plus, Users } from "lucide-react"
import { DAYS, DAY_SHORT, hourLabel, minutesToLabel, shortName, subjectVars, type ColorSwatch } from "@/lib/horario-data"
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
/** La clase en común lleva los colores de quienes la comparten, cortados en diagonal. Los planes, en el de énfasis, como en Horario. */
const fill = (p: Placed) => (p.plan ? "border-brand bg-brand text-brand-foreground" : p.who.length > 1 ? "shared-fill" : "subject-fill")
function fillVars(p: Placed, rows: Row[]): React.CSSProperties | undefined {
  if (!p.block) return
  if (p.who.length < 2) return subjectVars(rows[p.who[0]].color)
  const n = p.who.length // cortes secos, no un degradado: una franja por persona
  return { "--shared": p.who.map((x, i) => `color-mix(in oklab, color-mix(in oklab, ${rows[x].color.bg} var(--pastel), ${rows[x].color.border}) var(--tono), var(--card)) ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(", ") } as React.CSSProperties
}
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
export function CompararHorarios({ rows, days, only, monday, plans, now, px, onFree, onPlan, onDay, compact = false }: Common & {
  days: number[]
  /** Un solo día, a todo el ancho; los demás quedan arriba para pasar de uno a otro */
  only: number | null
  /** Alto de una hora */
  px: number
  /** Tocar el nombre de un día lo muestra solo */
  onDay: (day: number) => void
  /** Celular: la semana entera en el ancho de la pantalla (eje angosto, sin AM/PM, letra chica) */
  compact?: boolean
}) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [picked, setPicked] = useState<string | null>(null)
  const single = only !== null
  const shown = single ? [only] : days
  const all = rows.map((r) => r.blocks)

  const { from, to, hours } = axis([...all.flat().filter((b) => shown.includes(b.day)), ...plans.filter((o) => shown.includes(weekdayOf(o.date))).map((o) => o.plan)])
  const top = (m: number) => ((m - from) / 60) * px + PAD

  const nowMin = now && now.min >= from && now.min <= to && shown.some((d) => addDays(monday, d) === now.date) ? now.min : null

  return (
    <div>
      <div className={cn("flex py-1.5", compact ? "border-b" : "border-y")}>
        <div className={cn("shrink-0", compact ? "w-7" : "w-16")} />
        {days.map((d) => {
          const today = now?.date === addDays(monday, d)
          return (
            <button key={d} type="button" onClick={() => onDay(d)} title={`Ver solo el ${DAYS[d].toLowerCase()}`} aria-pressed={single ? d === only : undefined}
              className={cn("mx-0.5 flex min-h-10 min-w-0 flex-1 items-center justify-center rounded-lg transition-colors hover:bg-muted pointer-coarse:min-h-11", compact ? "flex-col gap-0.5 py-1 text-xs" : "gap-2", d === only && "bg-muted")}>
              <span className={cn("font-semibold", !today && d !== only && "text-muted-foreground")}>{DAY_SHORT[d]}{today && <span className="sr-only"> (hoy)</span>}</span>
              <span className={cn("num grid size-7 place-items-center rounded-full font-semibold", today && "bg-brand text-brand-foreground")}>{dateOf(addDays(monday, d)).getDate()}</span>
            </button>
          )
        })}
      </div>

      <div key={only ?? "semana"} className="flex animate-fade-in overflow-hidden rounded-b-xl" style={{ height: top(to) + PAD }}>
        <div className={cn("relative shrink-0", compact ? "w-7" : "w-16")}>
          {/* la hora que queda debajo de la etiqueta de ahora no se escribe */}
          {hours.map((h) => (nowMin === null || Math.abs(top(h * 60) - top(nowMin)) > 18) && <span key={h} className={cn("num absolute text-xs text-muted-foreground", compact ? "right-1" : "right-2")} style={{ top: top(h * 60) - 9 }}>{compact ? bare(hourLabel(h, settings.timeFormat)).replace(/:00$/, "") : hourLabel(h, settings.timeFormat)}</span>)}
          {nowMin !== null && (
            <span className={cn("num absolute -translate-y-1/2 rounded-md bg-now py-0.5 font-semibold text-background", compact ? "right-0 px-0.5 text-[11px]" : "right-1 px-1 text-xs")} style={{ top: top(nowMin) }}><span className="sr-only">Ahora: </span>{compact ? bare(label(nowMin)).replace(/:\d\d$/, "") : bare(label(nowMin))}</span>
          )}
        </div>
        {shown.map((d) => {
          const date = addDays(monday, d)
          const dayPlans = plans.filter((o) => weekdayOf(o.date) === d).map((o) => o.plan)
          const isToday = now?.date === date
          return (
            <div key={d} className="@container relative min-w-0 flex-1 border-l border-border/70">
              {isToday && !single && <div aria-hidden className="pointer-events-none absolute inset-0 bg-foreground/[0.04]" />}
              {hours.map((h) => <div key={h} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border/60" style={{ top: top(h * 60) }} />)}

              {isFree(rows, d, dayPlans).map((s) => (
                <button key={s.start} type="button" onClick={() => onFree(date, s.start, s.end)}
                  aria-label={`${DAYS[d]}, libres de ${label(s.start)} a ${label(s.end)}. Agendar algo`} title={`Libres de ${label(s.start)} a ${label(s.end)}: agendar algo`}
                  className={cn("group/free absolute grid place-items-center overflow-hidden rounded-md bg-brand/[0.06] text-xs font-medium text-brand transition-colors hover:bg-brand/[0.14] focus-visible:bg-brand/[0.14] active:bg-brand/[0.18]", compact ? "inset-x-1 place-items-start justify-center bg-brand/[0.07] pt-1 text-[11px]" : "inset-x-1")}
                  style={{ top: top(s.start) + (compact ? 3 : 1), height: ((s.end - s.start) / 60) * px - (compact ? 7 : 3) }}>
                  {/* en reposo dice cuánto hay; al acercarse, qué pasa si lo tocas */}
                  <span className="whitespace-nowrap px-0.5 group-hover/free:hidden group-focus-visible/free:hidden">{single ? `${durText(s.end - s.start)} libres, ${range(label(s.start), label(s.end), " – ")}` : compact ? (s.end - s.start >= 60 ? durText(s.end - s.start) : "") : `${durText(s.end - s.start)} libres`}</span>
                  <span className="hidden items-center gap-1 whitespace-nowrap px-0.5 group-hover/free:flex group-focus-visible/free:flex"><Plus aria-hidden className="size-3.5 shrink-0" />Agendar</span>
                </button>
              ))}

              {/* la hora de ahora pasa por detrás de las clases: nunca tacha un nombre */}
              {isToday && nowMin !== null && (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 h-0.5 bg-now" style={{ top: top(nowMin) }} />
              )}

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
                const lines = Math.floor((h - 10) / 16.25)
                const sliver = narrow && p.cols > 2 && p.span < 2 // tan angosto que el nombre se lee de lado
                return (
                  <button key={key} type="button" aria-expanded={plan ? undefined : open}
                    title={[name, time, who || null, plan ? planTagText(plan) : b?.room].filter(Boolean).join(" · ")}
                    aria-label={[plan ? `Plan: ${name}` : name, who && (together ? `en común: ${who}` : who), `${DAYS[d]} de ${label(p.start)} a ${label(p.end)}`, plan ? planTagText(plan) : b?.room].filter(Boolean).join(", ")}
                    onClick={() => (plan ? onPlan(plan) : compact ? onDay(d) : setPicked(open ? null : key))}
                    onBlur={() => setPicked((x) => (x === key ? null : x))}
                    className={cn("absolute overflow-hidden rounded-md border text-left leading-tight", compact ? "text-[11px]" : "text-xs", " transition-[filter] hyphens-auto [overflow-wrap:anywhere] hover:brightness-95 dark:hover:brightness-110",
                      compact && !open ? "px-1 py-1" : sliver ? "grid place-items-center" : narrow ? "px-1.5 py-1" : h < 30 ? "px-2" : "px-2 py-1.5", open ? "float z-20" : "hover:z-10", fill(p))}
                    style={{
                      ...fillVars(p, rows), top: top(p.start) + 1, ...(open ? { minHeight: h } : { height: h }),
                      left: open ? 4 : `calc(${p.col} * (100% - 8px) / ${p.cols} + 4px)`, width: open ? "calc(100% - 8px)" : `calc(${p.span} * (100% - 8px) / ${p.cols} - ${p.col + p.span < p.cols ? 2 : 0}px)`,
                    }}>
                    {/* celular: solo el nombre; si va al lado de otra, solo el color. Tocarla abre ese día en detalle */}
                    {compact && !open ? (narrow ? null : <span className="block font-semibold hyphens-none [overflow-wrap:anywhere]" style={clamp(Math.max(1, Math.floor((h - 6) / 13)))}>{together && <Users aria-hidden className="mr-0.5 inline size-3 -translate-y-px" />}{shortName(name, 6)}</span>)
                    : sliver ? <span className="max-h-full truncate py-1 font-semibold [writing-mode:vertical-rl]">{name}</span> : <>
                    <span className="font-semibold" style={open ? { display: "block" } : clamp(narrow ? lines - (lines > 2 ? 1 : 0) : h < (plan ? 88 : 70) ? 1 : 2)}>
                      {together && <Users aria-hidden className="mr-1 inline size-3 -translate-y-px" />}{name}
                    </span>
                    {narrow ? lines > 2 && !plan && <span className="block truncate opacity-80">{who}</span>
                      : (open || h >= 44) && (
                        <span className="mt-0.5 flex items-center gap-1.5 tabular-nums">
                          {/* de quién es, sin depender solo del color; el nombre completo sale donde cabe */}
                          {!plan && (open || h >= 56) && <span className="flex shrink-0 -space-x-1.5">{p.who.slice(0, 3).map((i) => <PersonAvatar key={i} person={rows[i].person} color={rows[i].color} className="size-5 border bg-card! text-[0.5rem] text-foreground!" />)}</span>}
                          {/* columna angosta: «10–12» entero antes que «10:00–1…» cortado */}
                          <span className={cn("min-w-0 truncate opacity-80", !single && "hidden", !together && "@[8.25rem]:inline")}>{time}</span>
                          {!single && <span className={cn("min-w-0 truncate opacity-80", !together && "@[8.25rem]:hidden")}>{time.replace(/:00/g, "")}</span>}
                        </span>
                      )}
                    {who && !narrow && (open || h >= (single ? 60 : 88)) && <span className="block truncate opacity-80">{who}</span>}
                    {plan && !narrow && h >= 60 && <PlanTag plan={plan} short={!single} className="mt-0.5 [&_svg]:size-3" />}
                    {b?.room && !narrow && (open || h >= 90) && <span className={cn("block opacity-80", !open && "truncate")}>{b.room}</span>}
                    </>}
                  </button>
                )
              })}

            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Celular: el día en orden, como en tu Horario. Lo que se busca aquí es cuándo coinciden, así que los ratos libres llevan el
 * color de énfasis y se agendan de un toque; cada clase va en el color de quien la tiene, entera, y lo que ya pasó se encoge.
 */
export function CompararDia({ rows, day, monday, plans, now, onFree, onPlan }: Common & { day: number }) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const date = addDays(monday, day), past = !!now && date < now.date
  const min = now?.date === date ? now.min : past ? 24 * 60 : null // minutos de ahora; un día pasado ya terminó entero
  const dayPlans = plans.filter((o) => o.date === date).map((o) => o.plan)
  const colors = Object.fromEntries(rows.map((r) => [r.person.id, r.color]))
  const free = isFree(rows, day, dayPlans).flatMap((s) => (min === null || s.start >= min ? [{ ...s, live: false }] : s.end - min >= 15 ? [{ start: min, end: s.end, live: true }] : []))
  const line = [...placeDay(rows.map((r) => r.blocks), day, dayPlans), ...free].sort((a, b) => a.start - b.start)

  /** La hora en el margen; si empieza a la par que lo anterior, no se repite. */
  const at = (i: number, cls?: string) => {
    const [h, ap] = label(line[i].start).split(" "), same = i > 0 && line[i - 1].start === line[i].start
    return (
      <span className={cn("w-12 shrink-0 pt-2.5 text-right tight:w-auto tight:pt-0 tight:text-left", cls)}>
        {!same && <><span className="num block text-sm font-semibold leading-5">{h}</span>{ap && <span className="block text-xs">{ap}</span>}</>}
      </span>
    )
  }

  return <>
    {!past && !free.length && <p className="mb-3 rounded-xl bg-muted px-4 py-3 text-sm">{line.length || min === null ? "No coinciden libres este día. Prueba con otro." : "Hoy ya no coinciden libres. Prueba con otro día."}</p>}
    <ol className="space-y-2">
      {line.map((p, i) => {
        if ("live" in p) return (
          <li key={`l${p.start}`} className="flex gap-3 tight:flex-col tight:gap-1">
            {at(i, p.live ? "text-now" : "text-brand")}
            <button type="button" onClick={() => onFree(date, p.start, p.end)} aria-label={`Libres de ${label(p.start)} a ${label(p.end)}. Agendar algo`}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl bg-brand/10 px-3.5 py-2.5 text-left transition-colors active:bg-brand/20">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-brand">{!p.live && p.end - p.start >= FREE_TO - FREE_FROM ? "Libres todo el día" : p.live ? `Libres ahora, ${durText(p.end - p.start)} más` : `${durText(p.end - p.start)} ${p.end - p.start === 60 ? "libre" : "libres"}`}</span>
                <span className="block text-sm text-muted-foreground">Hasta las {label(p.end)}</span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-brand"><Plus aria-hidden className="size-4" />Agendar</span>
            </button>
          </li>
        )
        const { block: b, plan } = p, who = p.who.map((x) => rows[x]), together = who.length > 1
        const done = min !== null && p.end <= min, live = min !== null && !done && p.start <= min
        const name = plan?.title ?? b?.name ?? "Ocupado", whoText = names(who.map((r) => r.label))
        const key = plan?.id ?? `${p.who[0]}-${p.start}`
        if (done) return (
          <li key={key} className="flex gap-3 text-muted-foreground tight:flex-col tight:gap-1">
            {at(i)}
            <p className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-3">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: plan ? "var(--brand)" : who[0].color.border }} />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              <span className="max-w-[45%] shrink-0 truncate text-sm">{plan ? "Plan" : whoText}</span>
            </p>
          </li>
        )
        const Box = plan ? "button" : "div"
        return (
          <li key={key} className="flex gap-3 tight:flex-col tight:gap-1">
            {at(i, "text-foreground")}
            <Box {...(plan && { type: "button", onClick: () => onPlan(plan) })}
              className={cn("flex min-w-0 flex-1 items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left", plan ? "border-brand/40 bg-brand/10" : fill(p))}
              style={{ ...fillVars(p, rows), minHeight: Math.min(104, 44 + (p.end - p.start) * 0.3) }}>
              {plan ? <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground"><Users className="size-4" /></span>
                : together ? <AvatarStack people={who.map((r) => r.person)} colors={colors} />
                : <PersonAvatar person={who[0].person} color={who[0].color} className="size-9 bg-card! text-foreground!" />}
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-semibold leading-snug">{name}</span>
                <span className="mt-0.5 block text-sm leading-snug opacity-85">{[plan ? planTagText(plan) : together ? `${whoText}, en común` : whoText, b?.room ?? plan?.place].filter(Boolean).join(" · ")}</span>
                <span className="block text-sm leading-snug opacity-85">{live ? "Ahora, hasta" : "Hasta"} las {label(p.end)}</span>
              </span>
            </Box>
          </li>
        )
      })}
    </ol>
  </>
}
