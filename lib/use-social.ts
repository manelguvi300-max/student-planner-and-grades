"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getSchedules, refreshSocial, type Result } from "@/app/actions/social"
import { staleVersion } from "@/lib/nueva-version"
import { news, pendingCount, planWith, ymd, type Block, type Plan, type Social } from "@/lib/social"

/** Un plan que va en tu calendario, con el nombre del grupo o del amigo ya resuelto. */
export type PlanView = Plan & { who: string }
export type SocialApi = ReturnType<typeof useSocial>

const OFFLINE = "No hay conexión. Conéctate a internet e inténtalo de nuevo."
const FAILED = "No se pudo completar. Inténtalo de nuevo en un momento."
const UPDATED = "La app se actualizó. Cierra esta ventana para que se recargue e inténtalo de nuevo."
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Amigos, grupos y planes. Lo básico llega con la página (así los planes salen de una en Hoy, Horario y Agenda); los
 * horarios de los demás se piden al abrir Amigos. Con la app a la vista se actualiza sola: lo que te llega aparece sin
 * refrescar, y `onNews` recibe una frase para avisarlo.
 */
const EVERY = 30_000, EVERY_OPEN = 10_000 // con Amigos abierto, más seguido
const SCHEDULES_EVERY = 60_000
const IDLE = 5 * 60_000 // sin tocar la app en un rato (pestaña olvidada) deja de preguntar; al volver a tocarla, sigue

export function useSocial(initial: Social | null, onNews: (text: string) => void) {
  const [social, setSocial] = useState(initial)
  const [schedules, setSchedules] = useState<Record<string, Block[]> | null>(null)
  const [failed, setFailed] = useState(initial === null)
  const [today, setToday] = useState("") // se calcula tras montar: el servidor puede estar en otro día
  const last = useRef(0), lastSchedules = useRef(0)
  const wantSchedules = useRef(false)
  const latest = useRef(initial)
  const tell = useRef(onNews)
  useEffect(() => { tell.current = onNews })

  // si no cambió nada, el estado es el mismo objeto y la app no se vuelve a dibujar
  const put = useCallback((next: Social) => {
    setFailed(false)
    if (same(latest.current, next)) return false
    latest.current = next
    setSocial(next)
    return true
  }, [])
  const loadSchedules = useCallback(async () => {
    lastSchedules.current = Date.now()
    const sch = await getSchedules()
    setSchedules((prev) => (same(prev, sch) ? prev : sch))
  }, [])

  const refresh = useCallback(async () => {
    last.current = Date.now()
    const day = ymd(new Date())
    setToday(day)
    try {
      const prev = latest.current, next = await refreshSocial()
      const changed = put(next)
      const text = prev && changed ? news(prev, next, day) : null
      if (text) tell.current(text)
      // un amigo o un grupo nuevo trae horarios que aún no tenemos
      if (wantSchedules.current && (changed || Date.now() - lastSchedules.current > SCHEDULES_EVERY)) await loadSchedules()
    } catch (e) { staleVersion(e); setFailed(true) } // lo que ya se veía se queda en pantalla
  }, [put, loadSchedules])

  /** Hace un cambio y deja la pantalla como quedó en el servidor. Devuelve el texto del error, o null si salió bien. */
  const run = useCallback(async (action: () => Promise<Result>): Promise<string | null> => {
    try {
      const r = await action()
      if ("error" in r) { void refresh(); return r.error }
      put(r.social)
      if (wantSchedules.current) loadSchedules().catch(() => {})
      return null
    } catch (e) { return staleVersion(e) ? UPDATED : navigator.onLine ? FAILED : OFFLINE }
  }, [put, refresh, loadSchedules])

  /** Amigos está abierto: se traen también los horarios. */
  const watch = useCallback(() => {
    wantSchedules.current = true
    lastSchedules.current = 0
    void refresh()
    return () => { wantSchedules.current = false }
  }, [refresh])

  useEffect(() => {
    setToday(ymd(new Date()))
    last.current = Date.now()
    let touched = Date.now()
    // ponytail: pregunta cada tanto en vez de mantener una conexión abierta (Vercel no las sostiene); si un día pesa, SSE o push
    const check = (wait = wantSchedules.current ? EVERY_OPEN : EVERY) => {
      if (document.visibilityState === "visible" && navigator.onLine && Date.now() - touched < IDLE && Date.now() - last.current >= wait) void refresh()
    }
    const id = window.setInterval(check, 5_000)
    const used = () => { const idle = Date.now() - touched >= IDLE; touched = Date.now(); if (idle) check() }
    const back = () => { touched = Date.now(); check(5_000) }
    document.addEventListener("visibilitychange", back)
    window.addEventListener("online", back)
    window.addEventListener("pointerdown", used, { passive: true }); window.addEventListener("keydown", used)
    return () => {
      window.clearInterval(id)
      document.removeEventListener("visibilitychange", back)
      window.removeEventListener("online", back)
      window.removeEventListener("pointerdown", used); window.removeEventListener("keydown", used)
    }
  }, [refresh])

  // en tu calendario va todo menos lo que dijiste que no puedes
  const plans = useMemo<PlanView[]>(() => (social ? social.plans.filter((p) => p.answers[social.me] !== "no").map((p) => ({ ...p, who: planWith(p, social) })) : []), [social])
  const pending = social && today ? pendingCount(social, today) : 0

  return { social, schedules, failed, plans, pending, run, refresh, watch }
}
