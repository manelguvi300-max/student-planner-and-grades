"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"
import type { ColorSwatch } from "@/lib/horario-data"

export type TabKey = "hoy" | "horario" | "notas" | "examenes" | "faltas"

/** Color de énfasis: botones elegidos, el día de hoy, Enfoque… (no toca los colores de las materias). Ver globals.css */
export type Accent = "indigo" | "blue" | "teal" | "green" | "orange" | "red" | "pink" | "violet"
export const ACCENTS: { value: Accent; label: string }[] = [
  { value: "indigo", label: "Índigo" }, { value: "blue", label: "Azul" }, { value: "teal", label: "Turquesa" }, { value: "green", label: "Verde" },
  { value: "orange", label: "Naranja" }, { value: "red", label: "Rojo" }, { value: "pink", label: "Rosa" }, { value: "violet", label: "Morado" },
]

export type Settings = {
  timeFormat: "24h" | "12h"
  theme: "system" | "light" | "dark"
  motion: "full" | "reduced"
  rowHeight: "compact" | "normal" | "roomy"
  weekStart: "mon" | "sun"
  startTab: TabKey
  /** Eventos de la agenda que cuentan como hechos al pasar su hora (salvo que los desmarques): "auto" = todos;
   *  "eventos" = exámenes, reuniones y demás, pero no tareas ni entregas; "manual" = solo al marcarlos */
  eventDone: "auto" | "eventos" | "manual"
  accent: Accent
  /** Promedio del semestre: "creditos" = cada materia pesa según sus créditos (sin créditos cuenta como 1); "simple" = todas igual */
  average: "creditos" | "simple"
  /** Registro de actividad de estudio en el LRS (lib/actividad.ts). Apagado hasta que la persona lo active. */
  activity: "off" | "on"
  /** Colores propios para las materias, además de la paleta */
  customColors: ColorSwatch[]
}

export const DEFAULT_SETTINGS: Settings = {
  timeFormat: "24h",
  theme: "system",
  motion: "full",
  rowHeight: "normal",
  weekStart: "mon",
  startTab: "hoy",
  eventDone: "eventos",
  accent: "indigo",
  average: "creditos",
  activity: "off",
  customColors: [],
}

/** Copia de los ajustes en este navegador. Los de verdad viven en la cuenta (subjectConfigs["__settings"]); esta copia
 *  sirve para pintar el tema antes de cargar (layout) y la reemplaza la de la cuenta al abrir la app (app/page.tsx). */
export const SETTINGS_KEY = "planner.settings"
// Antes los colores propios se guardaban aparte, solo en el navegador
const OLD_COLORS_KEY = "horario-custom-colors"
const HEX = /^#[0-9a-f]{6}$/i

/** Ajustes conocidos y bien formados (los guardados pueden venir de otra versión de la app). */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const s: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof r[k] === "string") s[k] = r[k]
  if (Array.isArray(r.customColors)) {
    s.customColors = (r.customColors as Partial<ColorSwatch>[])
      .filter((c) => HEX.test(c?.bg ?? "") && HEX.test(c?.border ?? ""))
      .map((c) => ({ bg: c.bg!, border: c.border! }))
  }
  return s as Settings
}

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

function applyToDocument(s: Settings) {
  const dark = s.theme === "dark" || (s.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
  document.documentElement.dataset.theme = dark ? "dark" : "light"
  document.documentElement.dataset.motion = s.motion
  document.documentElement.dataset.accent = s.accent
  // la barra de estado del teléfono sigue el tema de la app, no solo el del sistema
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = dark ? "#080808" : "#f2f2f2" })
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
