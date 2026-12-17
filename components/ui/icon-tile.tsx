import type { LucideIcon } from "lucide-react"

/** Icono de una fila de Ajustes, sobre un cuadrito del color de énfasis. */
export const IconTile = ({ Icon }: { Icon: LucideIcon }) => (
  <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand"><Icon className="size-5" /></span>
)
