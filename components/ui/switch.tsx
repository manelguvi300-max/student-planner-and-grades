import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** Sí o no: toda la fila se toca, no solo el interruptor. Por dentro es una casilla normal (teclado y lector de pantalla). */
export function SwitchRow({ title, note, checked, onChange, disabled, className }: {
  title: ReactNode; note?: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; className?: string
}) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-4 has-disabled:cursor-default has-disabled:opacity-60", className)}>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        {note && <span className="mt-0.5 block text-sm text-muted-foreground">{note}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("h-7 w-12 shrink-0 rounded-full p-0.5 transition-colors duration-200 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring", checked ? "bg-brand" : "bg-input")}>
        <span className={cn("block size-6 rounded-full bg-white transition-transform duration-200", checked && "translate-x-5")} />
      </span>
    </label>
  )
}
