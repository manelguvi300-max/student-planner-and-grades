import type { ComponentType } from "react"
import { cn } from "@/lib/utils"

export type Opt<T extends string> = { value: T; label: string; icon?: ComponentType<{ className?: string }> }

/** Selector segmentado: en el celular ocupa todo el ancho, con opciones iguales y fáciles de acertar. */
export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Opt<T>[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid shrink-0 auto-cols-fr grid-flow-col gap-0.5 rounded-lg bg-muted p-1 tight:grid-flow-row">
      {options.map((o) => {
        const on = o.value === value
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn("flex h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors pointer-coarse:h-11", on ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground")}>
            {o.icon && <o.icon aria-hidden className="size-4" />}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
