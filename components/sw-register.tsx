"use client"

import { useEffect } from "react"
import { clearSyncedLocalCopies } from "@/lib/use-planner"
import { SETTINGS_KEY } from "@/lib/settings"

/** Registra el service worker (solo en producción) para que la app abra aunque no haya internet. */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  }, [])
  return null
}

/** Borra las copias guardadas (al cerrar sesión: en un dispositivo compartido no debe quedar nada del usuario anterior).
 *  Las copias con cambios que aún no se subieron se conservan para no perderlos. */
export async function clearOfflineCache() {
  clearSyncedLocalCopies()
  try { localStorage.removeItem(SETTINGS_KEY) } catch {} // son de la cuenta: vuelven al entrar
  try { await (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe() } catch {} // sin sesión, aquí no llegan avisos
  try {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.startsWith("ms-pages")).map((k) => caches.delete(k)))
  } catch {}
}
