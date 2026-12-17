"use client"

import { useLayoutEffect, useRef } from "react"
import { fmt, reducedMotion } from "@/lib/utils"

/**
 * Número que cuenta desde 0 al aparecer y hasta su nuevo valor cuando cambia (con movimiento reducido muestra el valor final de una vez).
 * Escribe directo en el texto, sin volver a dibujar el componente en cada cuadro: va a la velocidad de la pantalla sin cargar el equipo.
 */
export function CountUp({ value, decimals = 0, className = "" }: { value: number; decimals?: number; className?: string }) {
  const el = useRef<HTMLSpanElement>(null)
  const from = useRef(0)
  useLayoutEffect(() => {
    const text = el.current?.firstChild
    const a = from.current
    if (!text || reducedMotion() || a === value) { from.current = value; return }
    const show = (n: number) => { from.current = n; text.nodeValue = fmt(n, decimals) }
    let raf = 0, start = 0
    const tick = (t: number) => {
      start ||= t
      const p = Math.min(1, (t - start) / 400)
      show(p < 1 ? a + (value - a) * (1 - Math.pow(1 - p, 3)) : value)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    show(a)
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); text.nodeValue = fmt(value, decimals) }
  }, [value, decimals])
  return <span ref={el} className={`num ${className}`}>{fmt(value, decimals)}</span>
}
