"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"

/** Anillo de progreso. El color sale de `className` (ej. "text-emerald-500"); se anima al montar. */
export function Ring({ value, size = 64, stroke = 6, className, children }: { value: number; size?: number; stroke?: number; className?: string; children?: React.ReactNode }) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setMounted(true)); return () => cancelAnimationFrame(id) }, [])
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  // avanza a saltos de ~3 px de arco: el reloj de Enfoque cambia cada medio segundo y, sin esto, la transición
  // de 1 s nunca termina y el anillo se vuelve a pintar en cada cuadro (gasta batería en celulares sencillos)
  const steps = Math.max(24, Math.round(c / 3))
  const v = mounted ? Math.round(Math.max(0, Math.min(1, value)) * steps) / steps : 0
  // con la letra grande del teléfono el anillo crece con ella, para que la cifra de adentro siga cabiendo
  const box = `max(${size}px, ${(size / 16) * 0.8}rem)`
  return (
    // span (no div) para poder ir dentro de botones
    <span className="relative grid shrink-0 place-items-center" style={{ width: box, height: box }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-foreground/10" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          className={cn("text-foreground transition-[stroke-dashoffset] duration-1000 ease-out", className)}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </span>
  )
}
