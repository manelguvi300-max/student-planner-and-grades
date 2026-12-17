import { ArrowUpRight, Wallet } from "lucide-react"

// Enlace discreto a otra app del mismo autor (cada app es independiente). Copia en cada app: si cambias la URL, cámbiala en todas.
export function OtherApps() {
  return (
    <a href={process.env.NODE_ENV === "development" ? "http://localhost:5173" : "https://mis-finanzas-mankx.vercel.app"} target="_blank" rel="noreferrer"
      className="lift flex min-h-15 items-center gap-3 px-4 py-2.5">
      <Wallet aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Mis Finanzas</span>
        <span className="block text-xs text-muted-foreground">Otra app del mismo autor</span>
      </span>
      <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </a>
  )
}
