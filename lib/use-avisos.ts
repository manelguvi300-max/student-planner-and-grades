"use client"

import { useCallback, useEffect, useState } from "react"
import { enAndroid, pedirPermisoAvisos } from "@/lib/android"
import { pushKey, removeAvisos, saveAvisos } from "@/app/actions/avisos"

/** no: este navegador no puede · instalar: iPhone, primero en la pantalla de inicio · bloqueado: se negó el permiso */
export type AvisosState = "no" | "instalar" | "bloqueado" | "off" | "on"
export type Avisos = ReturnType<typeof useAvisos>

// quién los activó aquí: al volver a entrar esa persona se reanudan solos; si entra otra, no
const KEY = "planner.avisos"
const owner = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const setOwner = (id: string | null) => { try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY) } catch {} }

function read(me: string | undefined): AvisosState {
  if (process.env.NODE_ENV !== "production" || !me || !("serviceWorker" in navigator)) return "no" // en desarrollo no hay service worker
  if (!("PushManager" in window) || !("Notification" in window)) return /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "instalar" : "no"
  if (Notification.permission === "denied" && !enAndroid()) return "bloqueado" // la app sí puede llevar a permitirlos
  return Notification.permission === "granted" && owner() === me ? "on" : "off"
}

async function subscribe() {
  const [reg, applicationServerKey] = await Promise.all([navigator.serviceWorker.ready, pushKey()])
  const options = { userVisibleOnly: true, applicationServerKey }
  const sub = await reg.pushManager.subscribe(options).catch(async (e) => {
    const old = await reg.pushManager.getSubscription() // hecha con otra llave: se cambia
    if (!old) throw e
    await old.unsubscribe()
    return reg.pushManager.subscribe(options)
  })
  if (!(await saveAvisos(sub.toJSON()))) throw new Error("suscripción rechazada")
}

/** Avisos en este dispositivo, con la app cerrada. El permiso se pide solo cuando la persona los activa. */
export function useAvisos(me: string | undefined) {
  const [state, setState] = useState<AvisosState>("no")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const sync = () => {
      const now = read(me)
      setState(now)
      if (now === "on") subscribe().catch(() => {}) // el navegador cambia la dirección de vez en cuando: se deja al día
    }
    sync()
    // el permiso puede cambiar con la app abierta (en Android lo da la app, y Chrome se entera un momento después)
    let status: PermissionStatus | undefined, off = false
    navigator.permissions?.query({ name: "notifications" }).then((s) => { if (!off) { status = s; s.addEventListener("change", sync) } }, () => {})
    return () => { off = true; status?.removeEventListener("change", sync) }
  }, [me])

  /** Devuelve el texto del error, null si salió bien o "" si sigue en la app de Android, que vuelve con `fromApp`. */
  const toggle = useCallback(async (on: boolean, fromApp = false): Promise<string | null> => {
    setBusy(true)
    try {
      if (on) {
        // en la app siempre decide ella: lo que Chrome recuerda puede ser de antes (al borrar los datos de la app, por ejemplo)
        if (enAndroid() && !fromApp) { pedirPermisoAvisos(); return "" }
        if (fromApp) setOwner(me ?? null) // ya dijo que sí: si Chrome tarda en enterarse, se activan solos (arriba)
        let answer = await Notification.requestPermission()
        for (let i = 0; fromApp && answer !== "granted" && i < 24; i++) { await new Promise((r) => setTimeout(r, 500)); answer = Notification.permission === "granted" ? "granted" : await Notification.requestPermission() }
        if (answer !== "granted") return fromApp ? "Permiso listo. Los avisos se activarán solos la próxima vez que abras la app." : Notification.permission === "denied" ? "Los avisos quedaron bloqueados. Puedes permitirlos en los ajustes del navegador." : "Para avisarte hace falta que des permiso."
        await subscribe()
        setOwner(me ?? null)
      } else {
        const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
        setOwner(null)
        if (sub) { await sub.unsubscribe(); await removeAvisos(sub.endpoint) }
      }
      return null
    } catch { return navigator.onLine ? "Tu navegador no dejó activar los avisos. Inténtalo de nuevo en un momento." : "No hay conexión. Conéctate a internet e inténtalo de nuevo." }
    finally { setState(read(me)); setBusy(false) }
  }, [me])
  return { state, busy, toggle }
}
