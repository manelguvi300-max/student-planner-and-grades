"use client"

import { useState } from "react"
import { CalendarDays, Info, Loader2, Repeat, Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldGroup, FieldRow } from "@/components/ui/field-group"
import { useToast } from "@/components/toast"
import { useSheetBack } from "@/lib/use-sheet-back"
import { abrirCalendario, calendarioNativo } from "@/lib/android"
import { addDays, dateOf, ymd } from "@/lib/social"
import { weeksBetween } from "@/lib/ics"
import { fmtDate } from "@/lib/utils"

const MAX = 52
export type Rango = { desde: string; hasta: string }

/** Lo último que se eligió para ese semestre en este equipo (el calendario también es de cada equipo); si no, 16 semanas desde hoy. */
function guardado(key: string, semestre?: Rango): Rango {
  const hoy = ymd(new Date())
  try {
    const r = JSON.parse(localStorage.getItem(key) ?? "") as Rango
    if (/^\d{4}-\d\d-\d\d$/.test(r.desde) && /^\d{4}-\d\d-\d\d$/.test(r.hasta) && r.hasta >= hoy && r.desde <= r.hasta) return r
  } catch { /* aún no hay */ }
  if (semestre && semestre.hasta >= hoy) return semestre // las fechas de clases del semestre
  return { desde: hoy, hasta: addDays(hoy, 16 * 7 - 1) }
}

export function Fecha({ id, value, min, max, onChange }: { id: string; value: string; min?: string; max?: string; onChange: (v: string) => void }) {
  return <>
    <span className="block truncate text-right font-medium">{value === ymd(new Date()) ? "Hoy · " : ""}{fmtDate(dateOf(value))} {value.slice(0, 4)}</span>
    <input id={id} type="date" value={value} min={min} max={max} onChange={(e) => { const v = e.target.value; if (v && (!min || v >= min) && (!max || v <= max)) onChange(v) }}
      onClick={(e) => { try { e.currentTarget.showPicker() } catch { /* navegador sin showPicker: abre con el teclado */ } }}
      className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0" />
  </>
}

/**
 * Antes de llevar el horario al calendario: desde cuándo y hasta cuándo se repiten las clases. Las semanas y la fecha final son
 * lo mismo dicho de dos formas: al cambiar una, cambia la otra. En la app de Android sigue ella; en lo demás, `onFile` da el archivo.
 */
export function CalendarioDialog({ semester, fechas, onClose, onFile }: { semester: string; fechas?: Rango; onClose: () => void; onFile?: (r: Rango) => void }) {
  const toast = useToast(), key = `ms.calendario.${semester}`, native = calendarioNativo()
  const [r, setR] = useState(() => guardado(key, fechas))
  const [busy, setBusy] = useState(false)
  useSheetBack(true, onClose)
  const weeks = weeksBetween(r.desde, r.hasta)
  const setWeeks = (n: number) => setR({ ...r, hasta: addDays(r.desde, Math.min(MAX, Math.max(1, n)) * 7 - 1) })

  async function go() {
    try { localStorage.setItem(key, JSON.stringify(r)) } catch {}
    if (!native) { onClose(); onFile?.(r); return }
    setBusy(true)
    try { await abrirCalendario(r); onClose() } catch { setBusy(false); toast("No se pudo conectar. Revisa tu internet e intenta de nuevo.") }
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="gap-4 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Horario en tu calendario</DialogTitle>
          <DialogDescription>{native ? "Va en un calendario aparte, «Mi semestre», con tus pendientes. Si cambias algo aquí, allá se actualiza solo." : "Descarga un archivo y ábrelo: sirve para Google, Apple y Outlook."}</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <FieldRow icon={<CalendarDays />} label="Empieza" htmlFor="cal-desde" className="cursor-pointer">
            {/* al mover el inicio se conserva cuántas semanas dura */}
            <Fecha id="cal-desde" value={r.desde} onChange={(desde) => setR({ desde, hasta: addDays(desde, weeks * 7 - 1) })} />
          </FieldRow>
          <FieldRow icon={<Repeat />} label="Semanas">
            <span className="-mr-2 flex items-center justify-end">
              <Button type="button" variant="ghost" size="icon" aria-label="Una semana menos" disabled={weeks <= 1} onClick={() => setWeeks(weeks - 1)} className="size-11"><Minus className="size-4" /></Button>
              <output aria-live="polite" aria-label={`${weeks} ${weeks === 1 ? "semana" : "semanas"}`} className="min-w-10 text-center font-semibold tabular-nums">{weeks}</output>
              <Button type="button" variant="ghost" size="icon" aria-label="Una semana más" disabled={weeks >= MAX} onClick={() => setWeeks(weeks + 1)} className="size-11"><Plus className="size-4" /></Button>
            </span>
          </FieldRow>
          <FieldRow icon={<CalendarDays />} label="Termina" htmlFor="cal-hasta" className="cursor-pointer">
            <Fecha id="cal-hasta" value={r.hasta} min={r.desde} max={addDays(r.desde, MAX * 7 - 1)} onChange={(hasta) => setR({ ...r, hasta })} />
          </FieldRow>
        </FieldGroup>
        {/* Google Calendar pide permiso la primera vez que ve la cuenta «Mi semestre» que crea la app (Cuenta.java) */}
        {native && <p className="flex gap-2 text-sm text-muted-foreground"><Info aria-hidden className="mt-0.5 size-4 shrink-0" />Si Google Calendar te pide activar o dar permisos a la cuenta «Mi semestre», acéptalo: es la de la app y así se ven tus clases.</p>}
        <Button type="button" className="h-11 w-full" onClick={go} disabled={busy}>
          {busy && <Loader2 aria-hidden className="animate-spin" />}{native ? "Poner en mi calendario" : "Descargar archivo"}
        </Button>
      </DialogContent>
    </Dialog>
  )
}
