import { useEffect, useState } from "react"

/**
 * Lo que está abierto dentro de una sección vive en la dirección (?con= en Amigos, ?ajuste= en Ajustes): así «Atrás» del
 * teléfono vuelve a la lista. Al cambiar de pestaña se borra (go en planner-view).
 */
export function useParam(name: string) {
  const read = () => new URLSearchParams(window.location.search).get(name)
  const [value, setValue] = useState<string | null>(read)
  useEffect(() => {
    const onPop = () => setValue(new URLSearchParams(window.location.search).get(name))
    window.addEventListener("popstate", onPop)
    return () => window.removeEventListener("popstate", onPop)
  }, [name])
  const select = (next: string | null, replace = false) => {
    const url = new URL(window.location.href)
    if (next) url.searchParams.set(name, next); else url.searchParams.delete(name)
    window.history[replace ? "replaceState" : "pushState"](replace ? window.history.state : { inner: true }, "", url)
    setValue(next)
  }
  // si se llegó desde la lista, «volver» es el mismo «Atrás» del teléfono; si se abrió con un enlace, se cambia la dirección
  const back = () => { if (window.history.state?.inner) window.history.back(); else select(null, true) }
  return [value, select, back] as const
}
