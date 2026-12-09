"use client"

import { useEffect, useRef, useState } from "react"
import { fmt, reducedMotion } from "@/lib/utils"

/** Número que cuenta desde 0 al aparecer y hasta su nuevo valor cuando cambia (con movimiento reducido muestra el valor final de una vez). */
export function CountUp({ value, decimals = 0, className = "" }: { value: number; decimals?: number; className?: string }) {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (reducedMotion() || from.current === value) { setV(value); from.current = value; return }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700)
      setV(a + (value - a) * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
      else from.current = value
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <span className={`num ${className}`}>{fmt(v, decimals)}</span>
}
