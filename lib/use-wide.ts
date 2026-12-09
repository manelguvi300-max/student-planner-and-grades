"use client"

import { useSyncExternalStore } from "react"

let mq: MediaQueryList | undefined
const query = () => (mq ??= matchMedia("(min-width: 640px)"))
const subscribe = (f: () => void) => { query().addEventListener("change", f); return () => query().removeEventListener("change", f) }

/** ¿Pantalla sm (640 px) o más ancha? Para vistas que tienen una versión de celular y otra de PC: así se arma solo la
 *  que se ve, y no el doble de elementos. En el servidor y al hidratar da null: ahí van las dos y el CSS muestra la que toca. */
export const useWide = () => useSyncExternalStore(subscribe, () => query().matches, () => null)
