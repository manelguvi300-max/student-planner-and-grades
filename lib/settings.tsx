"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ColorSwatch } from "@/lib/horario-data"
import { DEFAULT_SETTINGS, HEX, normalizeSettings, type Settings } from "@/lib/settings-data"
export * from "@/lib/settings-data"

/** Copia de los ajustes en este navegador. Los de verdad viven en la cuenta (subjectConfigs["__settings"]); esta copia
 *  sirve para pintar el tema antes de cargar (layout) y la reemplaza la de la cuenta al abrir la app (app/page.tsx). */
export const SETTINGS_KEY = "planner.settings"
// Antes los colores propios se guardaban aparte, solo en el navegador
const OLD_COLORS_KEY = "horario-custom-colors"

/** Píxeles por hora del horario según la densidad elegida. */
export const ROW_PX: Record<Settings["rowHeight"], number> = { compact: 30, normal: 38, roomy: 50 }

type Ctx = {
  settings: Settings
  /** true cuando ya se leyeron los ajustes guardados (evita aplicar valores por defecto antes de tiempo) */
  loaded: boolean
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void
  /** Vuelve a los de fábrica (los colores propios se quedan) */
  reset: () => void
  /** Pone los ajustes que llegan de la cuenta */
  replace: (next: Settings) => void
}

const SettingsContext = createContext<Ctx | null>(null)

/** El fondo de la página ya mezclado con el color de énfasis, en hexadecimal (la barra de estado no entiende color-mix). */
function fondoHex() {
  const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })
  if (!g) return null
  g.fillStyle = getComputedStyle(document.body).backgroundColor
  g.fillRect(0, 0, 1, 1)
  return "#" + [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join("")
}

function applyToDocument(s: Settings) {
  const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  document.documentElement.dataset.motion = s.motion
  document.documentElement.dataset.hours = s.timeFormat
  document.documentElement.dataset.accent = s.accent
  // la barra de estado del teléfono sigue el tema de la app, no solo el del sistema
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = fondoHex() ?? (dark ? "#080808" : "#f2f2f2") })
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [loaded, setLoaded] = useState(false)

  // La copia de este navegador se lee tras montar para no romper la hidratación.
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}")
      const old = localStorage.getItem(OLD_COLORS_KEY)
      if (old) {
        // colores propios guardados con la versión anterior: se suman a los ajustes (y con ellos, a la cuenta)
        const mine: ColorSwatch[] = Array.isArray(raw.customColors) ? raw.customColors : []
        const extra = (JSON.parse(old) as ColorSwatch[]).filter((c) => !mine.some((m) => m.bg?.toLowerCase() === c?.bg?.toLowerCase()))
        raw.customColors = [...mine, ...extra]
      }
      const next = normalizeSettings(raw)
      setSettings(next)
      if (old) { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); localStorage.removeItem(OLD_COLORS_KEY) }
    } catch {}
    setLoaded(true)
  }, [])

  useEffect(() => {
    applyToDocument(settings)
    if (settings.theme !== "system") return
    const mql = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => applyToDocument(settings)
    mql.addEventListener("change", onChange)
    return () => mql.removeEventListener("change", onChange)
  }, [settings])

  const save = useCallback((next: Settings) => {
    setSettings(next)
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)) } catch {}
  }, [])

  const value = useMemo<Ctx>(
    () => ({
      settings,
      loaded,
      set: (key, v) => save({ ...settings, [key]: v }),
      reset: () => save({ ...DEFAULT_SETTINGS, customColors: settings.customColors }),
      replace: save,
    }),
    [settings, loaded, save]
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error("useSettings debe usarse dentro de <SettingsProvider>")
  return ctx
}
