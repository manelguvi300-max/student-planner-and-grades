"use client"

import { ChevronDown } from "lucide-react"
import { cn } from "@/lib/utils"

/**
 * Hora con la lista nativa del sistema (cada 15 min), escrita igual que en el resto de la app (24 h o 12 h según
 * Ajustes). El campo de hora del navegador muestra «02:00 p. m.» aunque la app use 24 h; esta lista no.
 */
export function TimeSelect({ id, value, onChange, label, from = 5 * 60, to = 23 * 60 + 45, empty, className, bare, ...aria }: {
  id?: string
  value: number | null
  onChange: (min: number | null) => void
  label: (min: number) => string
  from?: number
  to?: number
  /** Texto de la opción vacía («Sin hora»); sin él, siempre hay una hora elegida */
  empty?: string
  className?: string
  /** Dentro de una fila de FieldGroup: sin borde, alineada a la derecha */
  bare?: boolean
  "aria-label"?: string
}) {
  const opts: number[] = []
  for (let m = from; m <= to; m += 15) opts.push(m)
  if (opts.at(-1) !== to) opts.push(to) // p. ej. 23:59, la hora típica de una entrega
  if (value !== null && !opts.includes(value)) opts.push(value) // una hora fuera de la lista (p. ej. 6:50) no se pierde
  opts.sort((a, b) => a - b)
  return (
    <span className={cn("relative block", className)}>
      <select id={id} {...aria} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
        className={bare
          ? "h-12 w-full cursor-pointer appearance-none bg-transparent pr-7 text-right text-base font-medium tabular-nums outline-none [text-align-last:right] focus-visible:shadow-none pointer-coarse:h-13"
          : "h-10 w-full appearance-none rounded-lg border border-input bg-card pr-9 pl-3 text-base tabular-nums outline-none transition-colors focus-visible:border-ring pointer-coarse:h-11"}>
        {empty !== undefined && <option value="">{empty}</option>}
        {opts.map((m) => <option key={m} value={m}>{label(m)}</option>)}
      </select>
      <ChevronDown aria-hidden className={cn("pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-muted-foreground", bare ? "right-0" : "right-3")} />
    </span>
  )
}
