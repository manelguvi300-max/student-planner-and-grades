"use client"

import { IconTile } from "@/components/ui/icon-tile"
import { ArrowUpRight, ShoppingBag, Wallet } from "lucide-react"

const url = process.env.NODE_ENV === "development" ? "http://localhost:5173" : "https://mis-finanzas-mankx.vercel.app"
const OTHERS = [
  { name: "Mis Finanzas", what: "Otra app del mismo autor", href: url, Icon: Wallet },
  { name: "Ésman Parfum", what: "La tienda de perfumes del autor", href: "https://esmanparfum.vercel.app/catalogo?utm_source=mi-semestre", Icon: ShoppingBag },
]

// Enlaces discretos a lo demás del mismo autor: solo aquí, en Ajustes. «Sin publicidad» es una promesa: no van en ninguna otra vista.
export function OtherApps() {
  return OTHERS.map(({ name, what, href, Icon }) => (
    <a key={name} href={href} target="_blank" rel="noopener" className="lift flex min-h-15 items-center gap-3 px-4 py-2.5">
      <IconTile Icon={Icon} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{name}</span>
        <span className="block text-xs text-muted-foreground">{what}</span>
      </span>
      <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </a>
  ))
}
