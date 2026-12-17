"use client"

import { useState } from "react"
import { Check, Eye, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Seg } from "@/components/ui/seg"
import { SwitchRow } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { averageOf, countsInAverage, withCounts, type Grade, type Subject } from "@/lib/horario-data"
import { useSettings } from "@/lib/settings"
import { useSheetBack } from "@/lib/use-sheet-back"
import { cn, fmt } from "@/lib/utils"

/** Opciones que casi no se tocan: texto discreto con 44 px de área, al final de la vista. */
export const QUIET = "flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:text-foreground"

const MAX_CREDITS = 20
const cr = (n: number) => `${n} ${n === 1 ? "crédito" : "créditos"}`

export const ColorDot = ({ s, className }: { s: Subject; className?: string }) =>
  <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-full", className)} style={{ background: s.border }} />

/** Créditos con − y +: se guarda al tocar. Sin créditos muestra «–». */
export function Creditos({ name, value, onChange }: { name: string; value: number | undefined; onChange: (n: number | undefined) => void }) {
  const btn = "size-10 rounded-full pointer-coarse:size-11"
  return (
    <span className="flex shrink-0 items-center">
      <Button type="button" variant="ghost" size="icon" aria-label={`Menos créditos: ${name}`} disabled={!value} onClick={() => onChange(value && value > 1 ? value - 1 : undefined)} className={btn}><Minus className="size-4" /></Button>
      <span aria-live="polite" className="num min-w-6 text-center text-lg font-semibold"><span aria-hidden>{value ?? "–"}</span><span className="sr-only">{value ? cr(value) : "Sin créditos"}</span></span>
      <Button type="button" variant="ghost" size="icon" aria-label={`Más créditos: ${name}`} disabled={(value ?? 0) >= MAX_CREDITS} onClick={() => onChange((value ?? 0) + 1)} className={btn}><Plus className="size-4" /></Button>
    </span>
  )
}

/** Qué materias cuentan para el promedio y cuántos créditos tiene cada una, todas a la vez y con el promedio a la vista. */
export function PromedioSheet({ open, onClose, subjects, setSubjects, grades, hiddenNotas }: {
  open: boolean
  onClose: () => void
  subjects: Subject[]
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>
  grades: Record<string, Grade[]>
  hiddenNotas: string[]
}) {
  const { settings, set } = useSettings()
  useSheetBack(open, onClose)
  const byCredits = settings.average === "creditos"
  const { avg } = averageOf(subjects, grades, byCredits, hiddenNotas)
  const counted = subjects.filter((s) => countsInAverage(s, hiddenNotas))
  const total = counted.reduce((n, s) => n + (s.credits ?? 0), 0)
  const setCredits = (id: string, credits?: number) => setSubjects((prev) => prev.map((s) => (s.id === id ? { ...s, credits } : s)))

  const row = (s: Subject) => {
    const on = countsInAverage(s, hiddenNotas)
    return (
      <li key={s.id} className="flex min-h-14 items-center gap-1 pr-1.5">
        <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-3">
          <input type="checkbox" checked={on} onChange={() => setSubjects((prev) => prev.map((x) => (x.id === s.id ? withCounts(x, !on, hiddenNotas) : x)))} aria-label={`${s.name}: cuenta para tu promedio`} className="peer sr-only" />
          <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-md border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring", on ? "border-brand bg-brand text-brand-foreground" : "border-input")}>
            {on && <Check className="size-4" strokeWidth={3} />}
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("line-clamp-2 leading-snug font-medium break-words", !on && "text-muted-foreground")}><ColorDot s={s} className="mr-2" />{s.name}</span>
            {!on && <span className="block text-sm text-muted-foreground">No cuenta{hiddenNotas.includes(s.id) ? " · oculta en Notas" : ""}</span>}
          </span>
        </label>
        {on && <Creditos name={s.name} value={s.credits} onChange={(n) => setCredits(s.id, n)} />}
      </li>
    )
  }
  const group = (title: string, list: Subject[], head: boolean) => list.length > 0 && (
    <section className="space-y-2">
      {head && <h3 className="px-1 text-sm font-semibold text-muted-foreground">{title}</h3>}
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">{list.map(row)}</ul>
    </section>
  )
  const extras = subjects.filter((s) => s.extra)

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Créditos y promedio</DialogTitle>
          <DialogDescription>Marca lo que cuenta para tu promedio y ajusta sus créditos. Se guarda solo.</DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between gap-4 px-1">
          <div className="min-w-0">
            <p className="font-semibold">Tu promedio</p>
            <p className="text-sm text-muted-foreground">{counted.length === 1 ? "Cuenta 1" : `Cuentan ${counted.length}`}{total > 0 && ` · ${cr(total)}`}</p>
          </div>
          <p aria-live="polite" className="num text-3xl font-semibold">{avg === null ? "—" : fmt(avg, 2)}</p>
        </div>

        <div className="space-y-2">
          <Seg label="Cómo se calcula tu promedio" value={settings.average} onChange={(v) => set("average", v)} options={[{ value: "creditos", label: "Por créditos" }, { value: "simple", label: "Todas igual" }]} />
          <p className="px-1 text-sm text-muted-foreground">{byCredits ? "Las de más créditos pesan más. Sin créditos, pesa como 1." : "Los créditos quedan guardados, pero no cambian el promedio."}</p>
        </div>

        {group("Materias académicas", subjects.filter((s) => !s.extra), extras.length > 0)}
        {group("Actividades extracurriculares", extras, true)}

        <div className="sheet-actions flex justify-end"><Button type="button" onClick={onClose} className="max-sm:w-full">Listo</Button></div>
      </DialogContent>
    </Dialog>
  )
}

/** Al final de Notas, Faltas y Agenda: qué materias se ven ahí. Cada vista tiene las suyas. */
export function MateriasVisibles({ where, subjects, hidden, onToggle, note }: {
  where: "Notas" | "Faltas" | "Agenda"
  subjects: Subject[]
  hidden: string[]
  onToggle: (id: string) => void
  note: string
}) {
  const [open, setOpen] = useState(false)
  useSheetBack(open, () => setOpen(false))
  const off = subjects.filter((s) => hidden.includes(s.id))
  if (!subjects.length) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={cn(QUIET, "mx-auto")}>
        <Eye aria-hidden className="size-4 shrink-0" />
        <span>Mostrar u ocultar materias{off.length > 0 && <span className="font-medium text-foreground"> · {off.length} {off.length === 1 ? "oculta" : "ocultas"}</span>}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Qué se ve en {where}</DialogTitle>
            <DialogDescription>{note}</DialogDescription>
          </DialogHeader>
          <div className="divide-y overflow-hidden rounded-xl border bg-card">
            {subjects.map((s) => (
              <SwitchRow key={s.id} className="min-h-14 px-4 py-2" title={<><ColorDot s={s} className="mr-2" />{s.name}</>} checked={!hidden.includes(s.id)} onChange={() => onToggle(s.id)} />
            ))}
          </div>
          <div className="sheet-actions flex justify-end gap-2">
            {off.length > 1 && <Button type="button" variant="ghost" onClick={() => off.forEach((s) => onToggle(s.id))}>Mostrar todas</Button>}
            <Button type="button" onClick={() => setOpen(false)} className="max-sm:flex-1">Listo</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
