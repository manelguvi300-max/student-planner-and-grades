"use client"

import { useSyncExternalStore } from "react"

const stores = new Map<number, { subscribe: (f: () => void) => () => void; get: () => boolean }>()
function store(min: number) {
  let s = stores.get(min)
  if (!s) {
    let mq: MediaQueryList | undefined
    const query = () => (mq ??= matchMedia(`(min-width: ${min}px)`))
    stores.set(min, (s = {
      subscribe: (f) => { query().addEventListener("change", f); return () => query().removeEventListener("change", f) },
      get: () => query().matches,
    }))
  }
  return s
}

/** ¿Pantalla de `min` px o más ancha? (sm, 640, si no se dice otra cosa). Para vistas que tienen una versión de celular y
 *  otra de PC: así se arma solo la que se ve, y no el doble de elementos. En el servidor y al hidratar da null: ahí van
 *  las dos y el CSS muestra la que toca. */
export const useWide = (min = 640) => useSyncExternalStore(store(min).subscribe, store(min).get, () => null)
