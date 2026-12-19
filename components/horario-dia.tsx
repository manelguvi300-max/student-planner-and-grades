"use client"

import type { ReactNode } from "react"
import { AlertTriangle, Check, ChevronRight, ClipboardList, MapPin, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PlanTag } from "@/components/amigos-parts"
import { DAYS, getSubject, subjectVars, type ClassSession, type Exam, type Subject } from "@/lib/horario-data"
import { lineaDelDia, minutosDe, resumenDelDia } from "@/lib/linea-dia"
import type { PlanView } from "@/lib/use-social"
import { cn } from "@/lib/utils"

export type PlanDelDia = { id: string; title: string; place?: string; startTime: number; endTime: number; plan: PlanView }

type Props = {
  day: number
  /** Número del día en el mes */
  date?: number
  /** Minutos desde medianoche, solo si el día que se ve es hoy */
  now: number | null
  classes: ClassSession[]
  plans: PlanDelDia[]
  /** Lo de la agenda que cae este día */
  events: Exam[]
  subjects: Subject[]
  kindName: (id: string) => string
  /** Color del tipo de evento (sin materia) */
  kindColor?: (id: string) => string
  clashes: Map<string, ClassSession[]>
  teacherOf: (c: ClassSession) => string | undefined
  timeLabel: (minutes: number) => string
  durText: (minutes: number) => string
  /** La primera clase que viene en otro día, para los días libres */
  next?: ClassSession
  onClass: (c: ClassSession) => void
  onPlan: (p: PlanView) => void
  onEvent: (e: Exam) => void
  onNew: () => void
  /** Texto del botón para agregar (en vacaciones se anota en la agenda, no una clase) */
  newLabel?: string
  /** Lo que se dice bajo el día en lugar del resumen de clases (en vacaciones: lo anotado) */
  resumen?: string
  onDay: (d: number) => void
}

/**
 * El día en el celular, como una línea de tiempo: la hora a la izquierda y cada clase en su bloque de color.
 * Lo que ya pasó se encoge, la clase de ahora crece (con su barra y lo que falta) y los ratos libres dicen cuánto duran.
 */
export function HorarioDia({ day, date, now, classes, plans, events, subjects, kindName, kindColor, clashes, teacherOf, timeLabel, durText, next, onClass, onPlan, onEvent, onNew, newLabel = "Agregar una clase este día", resumen, onDay }: Props) {
  const line = lineaDelDia(classes, plans, events, now)

  /** La hora en el margen: «10:00» y debajo «AM». */
  const at = (min: number | null, cls = "text-muted-foreground") => {
    const [h, ap] = min === null ? ["Sin", "hora"] : timeLabel(min).split(" ")
    return (
      <span className={cn("w-12 shrink-0 pt-3 text-right tight:w-auto tight:pt-0 tight:text-left", cls)}>
        <span className={cn("block text-sm leading-5 font-semibold", min !== null && "num")}>{h}</span>
        {ap && <span className="block text-xs">{ap}</span>}
      </span>
    )
  }
  const row = (key: string, margin: ReactNode, body: ReactNode) => (
    <li key={key} className="flex gap-3 tight:flex-col tight:gap-1">{margin}<div className="min-w-0 flex-1 space-y-1.5">{body}</div></li>
  )

  const eventCard = (e: Exam, over?: string) => {
    const s = getSubject(subjects, e.subjectId), title = e.title || s?.name || kindName(e.kind)
    const end = e.time && e.end && e.end > e.time ? `Hasta las ${timeLabel(minutosDe(e.end)!)}` : ""
    return (
      <button key={e.id} type="button" onClick={() => onEvent(e)} className="lift flex min-h-12 w-full items-center gap-2.5 rounded-lg border bg-card px-3 py-2 text-left">
        {/* el color de su materia o de su tipo, como en la semana */}
        {e.done ? <Check aria-hidden className="size-4 shrink-0 text-success" /> : <ClipboardList aria-hidden className="size-4 shrink-0" style={{ color: s?.border ?? kindColor?.(e.kind) ?? "var(--brand)" }} />}
        <span className="min-w-0 flex-1">
          <span className={cn("line-clamp-2 font-medium", e.done && "text-muted-foreground")}>{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{[e.done && "Hecho", end, kindName(e.kind), s && s.name !== title && s.name].filter(Boolean).join(" · ")}</span>
          {over && !e.done && <span className="mt-0.5 flex items-start gap-1.5 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />Se cruza con {getSubject(subjects, over)?.name ?? "una clase"}</span>}
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>
    )
  }

  function classBlock(c: ClassSession, extra: Exam[]) {
    const subject = getSubject(subjects, c.subjectId)
    if (!subject) return null
    const done = now !== null && c.endTime <= now, live = now !== null && !done && c.startTime <= now
    const crossed = (clashes.get(c.id) ?? []).filter((o) => o.startTime < c.startTime || (o.startTime === c.startTime && o.id < c.id))
    const pct = live ? Math.round(((now - c.startTime) / (c.endTime - c.startTime)) * 100) : 0
    const teacher = teacherOf(c)
    const body = done ? (
      <button type="button" data-ver={c.id} onClick={() => onClass(c)} className="lift flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-muted-foreground">
        <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: subject.border }} />
        <span className="line-clamp-2 min-w-0 flex-1 leading-snug">{subject.name}</span>
        <Check aria-hidden className="size-4 shrink-0" /><span className="sr-only">Terminó</span>
      </button>
    ) : (
      <button type="button" data-ver={c.id} onClick={() => onClass(c)}
        className={cn("subject-fill flex w-full flex-col rounded-xl border text-left transition-[filter,scale] hover:brightness-[0.98] dark:hover:brightness-110", live ? "p-4" : "px-3.5 py-3")}
        // las más largas ocupan un poco más: se nota de un vistazo cuál pesa en el día
        style={{ ...subjectVars(subject), minHeight: Math.min(128, 52 + (c.endTime - c.startTime) * 0.36) }}>
        {live && (
          <span className="mb-1 flex items-center gap-2 text-sm font-medium">
            <span aria-hidden className="size-2.5 animate-glow rounded-full" style={{ background: subject.border }} />Ahora
          </span>
        )}
        <span className={cn("line-clamp-3 font-semibold text-balance", live && "text-lg leading-tight")}>{subject.name}</span>
        {c.room && <span className={cn("mt-1 flex items-center gap-1.5 font-medium", live && "mt-1.5")}><MapPin aria-hidden className="size-4 shrink-0 opacity-70" />{c.room}</span>}
        {(!live || teacher) && <span className="mt-0.5 text-sm opacity-80">{[!live && `Hasta las ${timeLabel(c.endTime)}`, teacher].filter(Boolean).join(" · ")}</span>}
        {live && (
          <span className="mt-auto block pt-4">
            <span role="progressbar" aria-label="Avance de la clase" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="block h-2 overflow-hidden rounded-full bg-current/15">
              <span className="bar-fill block h-full rounded-full transition-[width] duration-1000" style={{ width: `${pct}%`, background: subject.border }} />
            </span>
            <span className="mt-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span>Termina en <b className="font-semibold">{durText(c.endTime - now!)}</b></span>
              <span className="num">{timeLabel(c.endTime)}</span>
            </span>
          </span>
        )}
        {crossed.length > 0 && (
          <span className="mt-1.5 flex items-start gap-1.5 text-sm font-medium"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />Se cruza con {crossed.map((o) => getSubject(subjects, o.subjectId)?.name ?? "otra clase").join(" y ")}</span>
        )}
      </button>
    )
    return row(c.id, at(c.startTime, done ? "text-muted-foreground" : "text-foreground"), <>{body}{extra.map((e) => eventCard(e))}</>)
  }

  const free = classes.length === 0
  const over = free || (now !== null && classes.every((c) => c.endTime <= now)) // día libre o ya terminado: interesa la próxima
  return (
    <section aria-labelledby="h-dia">
      <header className="mb-4">
        <h3 id="h-dia" className="text-2xl font-semibold tracking-tight">{now !== null ? "Hoy" : `${DAYS[day]} ${date ?? ""}`}</h3>
        <p className="tabular-nums text-muted-foreground" aria-live="polite">{resumen ?? resumenDelDia(classes, now, timeLabel)}</p>
      </header>

      {line.length > 0 && (
        <ol className="space-y-2">
          {line.map((it) => {
            switch (it.kind) {
              case "class": return classBlock(it.cls, it.events)
              case "event": return row(it.event.id, at(minutosDe(it.event.time)), eventCard(it.event, it.over))
              case "gap": return (
                // con «ahora» dentro, la línea roja de la hora actual, como en la vista Semana
                <li key={`g${it.at}`} className="flex min-h-8 items-center gap-3">
                  <span className={cn("num w-12 shrink-0 text-right text-sm tight:w-auto", it.now && "font-semibold text-now")}>{it.now ? timeLabel(now!).split(" ")[0] : ""}</span>
                  {it.now && <span className="sr-only">Ahora.</span>}
                  {it.now ? <span aria-hidden className="-mr-1 size-2.5 shrink-0 animate-glow rounded-full bg-now" /> : null}
                  <span className={cn("shrink-0 text-sm", it.now ? "font-medium" : "pl-3.5 text-muted-foreground")}>
                    {it.first ? `Empiezas en ${durText(it.min)}` : it.now ? `Libre, quedan ${durText(it.min)}` : `${durText(it.min)} ${it.min === 60 ? "libre" : "libres"}`}
                  </span>
                  <span aria-hidden className={cn("h-px flex-1", it.now ? "bg-now/50" : "bg-border")} />
                </li>
              )
              case "plan": {
                const p = plans.find((x) => x.id === it.id)!, past = now !== null && p.endTime <= now
                return row(p.id, at(p.startTime), (
                  <button type="button" onClick={() => onPlan(p.plan)} className={cn("flex w-full flex-col rounded-xl border border-brand/40 bg-brand/10 px-3.5 py-3 text-left", past && "opacity-70")}>
                    <span className="line-clamp-2 font-semibold">{p.title}</span>
                    <span className="text-sm text-muted-foreground">{[`Hasta las ${timeLabel(p.endTime)}`, `con ${p.plan.who}`, p.place].filter(Boolean).join(" · ")}</span>
                    <PlanTag plan={p.plan} className="mt-1 text-sm font-medium text-brand" />
                    {it.over && <span className="mt-1 flex items-start gap-1.5 text-sm font-medium text-warning"><AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />Se cruza con {getSubject(subjects, it.over)?.name ?? "una clase"}</span>}
                  </button>
                ))
              }
            }
          })}
        </ol>
      )}

      {over && (
        <div className={cn("flex flex-col gap-2", line.length > 0 && "mt-6")}>
          {next && (
            <button type="button" onClick={() => onDay(next.day)} className="surface lift flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left">
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: getSubject(subjects, next.subjectId)?.border }} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-muted-foreground">Tu próxima clase, el {DAYS[next.day].toLowerCase()} a las {timeLabel(next.startTime)}</span>
                <span className="line-clamp-2 font-medium">{getSubject(subjects, next.subjectId)?.name}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            </button>
          )}
          {free && newLabel && <Button variant="outline" onClick={onNew} className="h-11"><Plus className="mr-1.5 size-4" />{newLabel}</Button>}
        </div>
      )}
    </section>
  )
}
