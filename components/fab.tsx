"use client"

import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { Plus } from "lucide-react"

/** Móvil: botón flotante de "agregar" sobre la barra inferior. Va en un portal: las pestañas animan con transform y eso rompe `fixed`. */
export function Fab({ label, onClick, disabled }: { label: string; onClick: (/** qué se pidió desde el widget, p. ej. «tarea» */ nuevo?: string) => void; disabled?: boolean }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  // como en Gmail o Drive: al bajar por la lista se aparta para no tapar filas, y vuelve en cuanto se sube
  const [away, setAway] = useState(false)
  useEffect(() => {
    let last = -1 // se toma con el primer desplazamiento: leerla al montar obliga a calcular toda la página
    const onScroll = () => {
      const y = window.scrollY
      if (last < 0) last = y
      if (Math.abs(y - last) < 8) return
      setAway(y > last && y > 80)
      last = y
    }
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])
  // «Nueva tarea», «Nueva nota»… desde un widget de Android: ?nuevo=1 (o =tarea) abre lo mismo que este botón, una sola vez
  useEffect(() => {
    const url = new URL(window.location.href)
    const nuevo = url.searchParams.get("nuevo")
    if (disabled || !nuevo) return
    url.searchParams.delete("nuevo")
    window.history.replaceState(window.history.state, "", url)
    onClick(nuevo)
  }, []) // solo al abrir
  if (!mounted) return null
  return createPortal(
    // con su texto a la vista: un «+» solo no dice si crea una clase, una nota o una falta
    <button type="button" onClick={() => onClick()} disabled={disabled}
      className={`kb-hide fab float fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+1rem)] right-4 z-30 flex h-14 max-w-[calc(100vw-2rem)] animate-fade-in items-center gap-2 rounded-xl pl-4 pr-5 font-semibold bg-primary text-primary-foreground transition-[opacity,translate] duration-200 disabled:opacity-40 md:hidden ${away ? "pointer-events-none translate-y-6 opacity-0 focus-visible:pointer-events-auto focus-visible:translate-y-0 focus-visible:opacity-100" : ""}`}>
      <Plus aria-hidden className="size-6 shrink-0" />
      <span className="truncate">{label}</span>
    </button>,
    document.body
  )
}
