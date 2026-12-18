"use client"

import { useSyncExternalStore } from "react"
import { ymd } from "@/lib/social"

/**
 * El reloj de toda la app: un solo «ahora» para la cabecera, Hoy, Horario, Agenda y Amigos. Avanza cada 30 s y se pone al
 * día al volver a la pestaña (en segundo plano el navegador frena los temporizadores: sin esto, una pestaña abierta desde
 * ayer decía «jueves» en la cabecera y «viernes» en Horario). null hasta montar: el servidor no sabe tu zona horaria.
 */
let current: Date | null = null
const subs = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined
const tick = () => { current = new Date(); subs.forEach((f) => f()) }
const onShow = () => { if (document.visibilityState === "visible") tick() }

function subscribe(f: () => void) {
  subs.add(f)
  if (subs.size === 1) {
    tick()
    timer = setInterval(tick, 30_000)
    document.addEventListener("visibilitychange", onShow)
    window.addEventListener("focus", tick)
  }
  return () => {
    subs.delete(f)
    if (subs.size) return
    clearInterval(timer)
    document.removeEventListener("visibilitychange", onShow)
    window.removeEventListener("focus", tick)
  }
}

export const useClock = () => useSyncExternalStore(subscribe, () => current, () => null)

/** Fecha (AAAA-MM-DD), día de la semana (0 = lunes) y minutos desde medianoche de un mismo instante */
export const clockParts = (d: Date) => ({ date: ymd(d), day: (d.getDay() + 6) % 7, min: d.getHours() * 60 + d.getMinutes() })
