"use client"

import { useState } from "react"
import { CalendarDays } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldGroup, FieldRow } from "@/components/ui/field-group"
import { Fecha } from "@/components/calendario-dialog"
import { useSheetBack } from "@/lib/use-sheet-back"
import { enVacaciones, type Semester } from "@/lib/horario-data"
import { addDays, dateOf, ymd } from "@/lib/social"

/** «3 de febrero», para leer de corrido */
export const diaMes = (f: string) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long" }).format(dateOf(f))
/** «3 feb – 30 may» o null si el semestre no tiene fechas. */
export const textoFechas = (s?: Semester) => (s?.desde && s.hasta ? `${corta(s.desde)} – ${corta(s.hasta)}` : null)
const corta = (f: string) => new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" }).format(dateOf(f)).replace(".", "")

/** Cuándo empiezan y terminan las clases del semestre. Fuera de esas fechas son vacaciones. */
export function FechasSemestre({ semester, onSave, onClose }: { semester: Semester; onSave: (desde?: string, hasta?: string) => void; onClose: () => void }) {
  const hoy = ymd(new Date())
  const [desde, setDesde] = useState(semester.desde ?? `${hoy.slice(0, 8)}01`)
  const [hasta, setHasta] = useState(semester.hasta ?? addDays(semester.desde ?? hoy, 16 * 7 - 1))
  useSheetBack(true, onClose)
  const done = (d?: string, h?: string) => { onSave(d, h); onClose() }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent className="gap-4 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>¿Cuándo tienes clases?</DialogTitle>
          <DialogDescription>Entre estas fechas verás tus clases. Fuera de ellas estás de vacaciones: las clases se esconden y sigues usando la agenda para lo que quieras.</DialogDescription>
        </DialogHeader>
        <FieldGroup>
          <FieldRow icon={<CalendarDays />} label="Empiezan" htmlFor="sem-desde" className="cursor-pointer">
            <Fecha id="sem-desde" value={desde} onChange={(d) => { setDesde(d); if (hasta < d) setHasta(addDays(d, 16 * 7 - 1)) }} />
          </FieldRow>
          <FieldRow icon={<CalendarDays />} label="Terminan" htmlFor="sem-hasta" className="cursor-pointer">
            <Fecha id="sem-hasta" value={hasta} min={desde} onChange={setHasta} />
          </FieldRow>
        </FieldGroup>
        {/* lo que pasa hoy con estas fechas, antes de guardar */}
        <p className="-mt-1 text-sm text-muted-foreground" aria-live="polite">
          Con estas fechas, hoy {enVacaciones({ ...semester, desde, hasta }, hoy) ? "estás de vacaciones: tus clases no salen." : "estás en clases."}
        </p>
        <Button type="button" className="h-11 w-full" onClick={() => done(desde, hasta)}>Guardar fechas</Button>
        {semester.desde && (
          <Button type="button" variant="ghost" className="-mt-2 h-11 w-full text-muted-foreground" onClick={() => done()}>Quitar fechas (clases siempre)</Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
