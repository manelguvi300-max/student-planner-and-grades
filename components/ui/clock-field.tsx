"use client"

import { useState } from "react"
import { Clock, X } from "lucide-react"
import { minutesToTime, timeToMinutes } from "@/lib/horario-data"
import { cn } from "@/lib/utils"

/**
 * Hora con el reloj del sistema. En táctil se lee como en el resto de la app (24 h o AM/PM según Ajustes) y tocarla abre
 * el reloj del teléfono; en PC se escribe directamente o se abre con su icono, en el formato del navegador.
 * Por defecto va dentro de una fila de FieldGroup y toda la fila es tocable; con `boxed` trae su propio borde.
 */
export function ClockField({ id, value, onChange, label, disabled, empty, boxed, className, ...aria }: {
  id?: string
  /** Minutos desde medianoche; null = sin hora */
  value: number | null
  onChange: (min: number) => void
  label: (min: number) => string
  /** Solo muestra la hora (p. ej. el fin cuando sale de la duración) */
  disabled?: boolean
  /** La hora es opcional: qué dice cuando no hay y cómo quitarla */
  empty?: { text: string; onClear: () => void }
  boxed?: boolean
  className?: string
  "aria-label"?: string
}) {
  const none = value === null
  // a medio escribir (p. ej. el 0 de «01:20») el navegador da "": se respeta hasta salir del campo, o borraría lo escrito
  const [typing, setTyping] = useState(false)
  const field = <>
    <span aria-hidden className={cn("hidden truncate text-base tabular-nums pointer-coarse:block", boxed ? "pr-6" : "text-right", none ? "text-muted-foreground" : "font-semibold")}>
      {none ? empty?.text ?? "—" : label(value)}
    </span>
    {/* PC sin hora: solo «Sin hora» (el campo vacío del navegador, «--:-- -----», parecía un error); al enfocarlo aparece para escribir */}
    <input id={id} {...aria} type="time" required={!empty} disabled={disabled} value={none || typing ? "" : minutesToTime(value)} onBlur={() => setTyping(false)}
      onChange={(e) => { setTyping(!e.target.value); if (e.target.value) onChange(timeToMinutes(e.target.value)); else empty?.onClear() }}
      className={cn("peer block cursor-pointer bg-transparent text-base tabular-nums outline-none focus-visible:shadow-none disabled:cursor-default disabled:opacity-100 disabled:[&::-webkit-calendar-picker-indicator]:hidden pointer-coarse:absolute pointer-coarse:inset-0 pointer-coarse:z-10 pointer-coarse:h-full pointer-coarse:w-full pointer-coarse:opacity-0 pointer-coarse:disabled:opacity-0",
        boxed ? "h-full w-full min-w-0" : "h-12", none ? "text-muted-foreground" : "font-semibold text-foreground",
        none && empty && !typing && "pointer-fine:w-0 pointer-fine:opacity-0 pointer-fine:focus:w-auto pointer-fine:focus:opacity-100")} />
    {none && empty && !typing && <span aria-hidden className="text-muted-foreground peer-focus:hidden pointer-coarse:hidden">{empty.text}</span>}
  </>
  if (boxed) return (
    <span className={cn("relative flex h-10 min-w-0 items-center rounded-lg border px-3 transition-colors pointer-coarse:h-11", disabled ? "border-transparent px-0" : "border-input bg-card focus-within:border-ring", className)}>
      {field}
      {!disabled && <Clock aria-hidden className="pointer-events-none absolute right-3 hidden size-4 text-muted-foreground pointer-coarse:block" />}
    </span>
  )
  return (
    <span className="flex items-center justify-end gap-2">
      {field}
      {empty && !none && (
        <button type="button" onClick={empty.onClear} aria-label="Quitar la hora" title="Quitar la hora" className="relative z-20 -mr-2 grid size-9 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-11"><X aria-hidden className="size-4" /></button>
      )}
    </span>
  )
}
