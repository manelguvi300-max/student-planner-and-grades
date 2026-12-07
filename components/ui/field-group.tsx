import { cn } from "@/lib/utils"

/** Campos agrupados en una sola tarjeta, una fila por dato, separadas por una línea (como Contactos o Calendario del teléfono). */
export function FieldGroup({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("divide-y overflow-hidden rounded-xl border bg-card", className)}>{children}</div>
}

/**
 * Una fila: icono, nombre corto (opcional) y el control. Al escribir en ella, la fila se marca con una raya índigo.
 * Los campos de adentro van sin borde: usa BARE.
 */
export function FieldRow({ icon, label, htmlFor, children, className }: {
  icon: React.ReactNode
  label?: string
  htmlFor?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn(
      "relative flex min-h-12 items-center gap-3 px-3 transition-colors focus-within:bg-muted/50 pointer-coarse:min-h-13",
      "before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:bg-brand before:opacity-0 before:transition-opacity focus-within:before:opacity-100",
      className,
    )}>
      <span aria-hidden className="grid w-5 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">{icon}</span>
      {label && <label htmlFor={htmlFor} className="w-16 shrink-0 text-muted-foreground">{label}</label>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

/** Clases para un campo sin borde dentro de una fila */
export const BARE = "h-12 w-full rounded-none border-0 bg-transparent px-0 shadow-none outline-none focus-visible:shadow-none aria-invalid:ring-0 dark:bg-transparent pointer-coarse:h-13"
