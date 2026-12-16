"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getSchedules, refreshSocial, type Result } from "@/app/actions/social"
import { pendingCount, planWith, ymd, type Block, type Plan, type Social } from "@/lib/social"

/** Un plan que va en tu calendario, con el nombre del grupo o del amigo ya resuelto. */
export type PlanView = Plan & { who: string }
export type SocialApi = ReturnType<typeof useSocial>

const OFFLINE = "No hay conexión. Conéctate a internet e inténtalo de nuevo."
const FAILED = "No se pudo completar. Inténtalo de nuevo en un momento."
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Amigos, grupos y planes. Lo básico llega con la página (así los planes salen de una en Hoy, Horario y Agenda); los
 * horarios de los demás se piden al abrir Amigos. Al volver a la app se actualiza solo.
 */
export function useSocial(initial: Social | null) {
  const [social, setSocial] = useState(initial)
  const [schedules, setSchedules] = useState<Record<string, Block[]> | null>(null)
  const [failed, setFailed] = useState(initial === null)
  const [today, setToday] = useState("") // se calcula tras montar: el servidor puede estar en otro día
  const last = useRef(0)
  const wantSchedules = useRef(false)

  // si no cambió nada, el estado es el mismo objeto y la app no se vuelve a dibujar
  const put = useCallback((next: Social) => { setSocial((prev) => (same(prev, next) ? prev : next)); setFailed(false) }, [])

  const refresh = useCallback(async () => {
    last.current = Date.now()
    setToday(ymd(new Date()))
    try {
      const [next, sch] = await Promise.all([refreshSocial(), wantSchedules.current ? getSchedules() : null])
      put(next)
      if (sch) setSchedules((prev) => (same(prev, sch) ? prev : sch))
    } catch { setFailed(true) } // lo que ya se veía se queda en pantalla
  }, [put])

  /** Hace un cambio y deja la pantalla como quedó en el servidor. Devuelve el texto del error, o null si salió bien. */
  const run = useCallback(async (action: () => Promise<Result>): Promise<string | null> => {
    try {
      const r = await action()
      if ("error" in r) { void refresh(); return r.error }
      put(r.social)
      // un amigo o un grupo nuevo trae horarios que aún no tenemos
      if (wantSchedules.current) getSchedules().then((sch) => setSchedules((prev) => (same(prev, sch) ? prev : sch))).catch(() => {})
      return null
    } catch { return navigator.onLine ? FAILED : OFFLINE }
  }, [put, refresh])

  /** Amigos está abierto: se traen los horarios y, mientras siga a la vista, se actualiza cada minuto. */
  const watch = useCallback(() => {
    wantSchedules.current = true
    void refresh()
    const id = window.setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) void refresh() }, 60_000)
    return () => { wantSchedules.current = false; window.clearInterval(id) }
  }, [refresh])

  useEffect(() => {
    setToday(ymd(new Date()))
    last.current = Date.now()
    const back = () => { if (document.visibilityState === "visible" && navigator.onLine && Date.now() - last.current > 30_000) void refresh() }
    document.addEventListener("visibilitychange", back)
    return () => document.removeEventListener("visibilitychange", back)
  }, [refresh])

  // en tu calendario va todo menos lo que dijiste que no puedes
  const plans = useMemo<PlanView[]>(() => (social ? social.plans.filter((p) => p.answers[social.me] !== "no").map((p) => ({ ...p, who: planWith(p, social) })) : []), [social])
  const pending = social && today ? pendingCount(social, today) : 0

  return { social, schedules, failed, plans, pending, run, refresh, watch }
}
