import { useEffect } from "react"
import { useSettings } from "@/lib/settings"

/** Pinta la barra de estado del celular con `color` mientras la pantalla está abierta; al salir vuelve la del tema. */
export function useThemeColor(color: string | null) {
  const { settings, loaded } = useSettings()
  useEffect(() => {
    if (!color) return
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
    let before: string[] = []
    // en el cuadro siguiente: al cargar, lib/settings.tsx pone primero la del tema
    const id = requestAnimationFrame(() => { before = metas.map((m) => m.content); metas.forEach((m) => { m.content = color }) })
    return () => { cancelAnimationFrame(id); before.forEach((c, i) => { metas[i].content = c }) }
  }, [color, loaded, settings.theme])
}
