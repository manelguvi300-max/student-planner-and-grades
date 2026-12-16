"use client"

import { useEffect, useState } from "react"
import { CalendarDays, Repeat, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { COLORS_PALETTE, initials, subjectVars, type ClassSession, type ColorSwatch, type Subject } from "@/lib/horario-data"
import { mondayOf, personColors, ymd, type Block, type Person, type Plan } from "@/lib/social"
import { cn } from "@/lib/utils"

/* Piezas que comparten Amigos, los planes y los códigos */

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name
export const colorsOf = (ids: string[]) => personColors<ColorSwatch>(ids, COLORS_PALETTE)
export const durText = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`)

/** Tus clases como ratos ocupados, para ponerlas al lado de las de los demás. */
export const myBlocks = (subjects: Subject[], classes: ClassSession[]): Block[] => classes.flatMap((c) => {
  const s = subjects.find((x) => x.id === c.subjectId)
  return s ? [{ day: c.day, start: c.startTime, end: c.endTime, name: s.name, room: c.room || undefined, group: c.group || undefined }] : []
})

/** Foto o iniciales, con el color con que esa persona sale en la comparación. */
export function PersonAvatar({ person, color, className }: { person: Person; color: ColorSwatch; className?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <span aria-hidden className={cn("subject-fill grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border-2 text-xs font-bold", className)} style={subjectVars(color)}>
      {person.image && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={person.image} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
        : initials(person.name)}
    </span>
  )
}

/** Dos caras en diagonal, en el mismo espacio que una: así se reconoce un grupo en la lista. */
export function AvatarStack({ people, colors }: { people: Person[]; colors: Record<string, ColorSwatch> }) {
  return (
    <span aria-hidden className="relative size-10 shrink-0">
      {people.slice(0, 2).map((p, i) => <PersonAvatar key={p.id} person={p} color={colors[p.id]} className={cn("absolute size-7 text-[0.625rem]", i ? "bottom-0 right-0 outline-2 outline-card" : "left-0 top-0")} />)}
    </span>
  )
}

/** «Cada semana» o «Solo esta semana»: icono y texto, para que se sepa de una si el plan se repite. */
export function PlanTag({ plan, short, className }: { plan: Pick<Plan, "weekly" | "date">; /** dentro de un bloque angosto de la semana */ short?: boolean; className?: string }) {
  const Icon = plan.weekly ? Repeat : CalendarDays
  return <span className={cn("inline-flex max-w-full items-center gap-1", className)}><Icon aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{short ? (plan.weekly ? "Semanal" : "Una vez") : planTagText(plan)}</span></span>
}
export const planTagText = (plan: Pick<Plan, "weekly" | "date">) =>
  plan.weekly ? "Cada semana" : mondayOf(plan.date) === mondayOf(ymd(new Date())) ? "Solo esta semana" : "Solo ese día"

/** Fecha y minutos de ahora, cada 30 s. null hasta montar (el servidor no sabe tu zona horaria). */
export function useNow() {
  const [now, setNow] = useState<{ date: string; day: number; min: number } | null>(null)
  useEffect(() => {
    const tick = () => { const d = new Date(); setNow({ date: ymd(d), day: (d.getDay() + 6) % 7, min: d.getHours() * 60 + d.getMinutes() }) }
    tick()
    const id = setInterval(tick, 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

export type Action = { Icon: LucideIcon; title: string; sub?: string; run: () => void; danger?: boolean; /** Pregunta antes de hacerlo */ confirm?: string }
/** Lista de acciones dentro de una hoja, como la de exportar el horario. Las que no se pueden deshacer preguntan ahí mismo. */
export function ActionList({ actions, busy }: { actions: Action[]; busy?: boolean }) {
  const [asking, setAsking] = useState<string | null>(null)
  return (
    <div className="divide-y overflow-hidden rounded-lg border">
      {actions.map(({ Icon, title, sub, run, danger, confirm }) => asking === title ? (
        <div key={title} role="alert" className="animate-fade-in space-y-3 bg-muted/50 p-4">
          <p>{confirm}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setAsking(null)}>Cancelar</Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={run}>{title}</Button>
          </div>
        </div>
      ) : (
        <button key={title} type="button" disabled={busy} onClick={() => (confirm ? setAsking(title) : run())}
          className={cn("flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 active:bg-muted disabled:opacity-60", danger && "text-destructive")}>
          <Icon aria-hidden className={cn("size-5 shrink-0", !danger && "text-muted-foreground")} />
          <span className="min-w-0">
            <span className="block font-medium">{title}</span>
            {sub && <span className="block text-muted-foreground">{sub}</span>}
          </span>
        </button>
      ))}
    </div>
  )
}
