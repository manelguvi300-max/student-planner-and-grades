"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DAY_SHORT } from "@/lib/horario-data"
import type { Settings } from "@/lib/settings-data"

const OPCIONES: { value: Settings["semana"]; title: string; note: string; days: number }[] = [
  { value: "auto", title: "Según tus clases", note: "De lunes a viernes. El sábado y el domingo salen cuando tienen clases o algo de tu agenda.", days: 5 },
  { value: "7", title: "Los 7 días", note: "Siempre de lunes a domingo, aunque el fin de semana esté vacío.", days: 7 },
]

/** La primera vez que se entra con una cuenta nueva: cuántos días se ven en la semana del horario. */
export function PreguntaSemana({ open, onPick }: { open: boolean; onPick: (v: Settings["semana"] | null) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onPick(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>¿Cómo quieres ver tu semana?</DialogTitle>
          <DialogDescription>Lo puedes cambiar cuando quieras en Ajustes, en Horario.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {OPCIONES.map((o) => (
            <button key={o.value} type="button" onClick={() => onPick(o.value)}
              className="lift rounded-xl border p-3.5 text-left transition-colors hover:bg-muted active:bg-muted">
              <span className="flex gap-1" aria-hidden>
                {DAY_SHORT.map((d, i) => (
                  <span key={d} className={i < o.days ? "flex-1 rounded-md bg-muted py-1 text-center text-xs font-semibold text-muted-foreground" : "flex-1"}>{i < o.days ? d : ""}</span>
                ))}
              </span>
              <span className="mt-2.5 block font-semibold">{o.title}</span>
              <span className="mt-0.5 block text-sm text-pretty text-muted-foreground">{o.note}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
