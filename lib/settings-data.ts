// Los ajustes de la app, sin React: también los usa el servidor (lib/widget-datos.ts)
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
  /** Con qué vista abre el Horario en el celular */
  scheduleView: "dia" | "semana"
  startTab: TabKey
  /** Eventos de la agenda que cuentan como hechos al pasar su hora (salvo que los desmarques): "auto" = todos;
   *  "eventos" = exámenes, reuniones y demás, pero no tareas ni entregas; "manual" = solo al marcarlos */
  eventDone: "auto" | "eventos" | "manual"
  /** Fuera de las fechas de clases, qué muestra Horario: la agenda de la semana o el horario del semestre igual */
  vacaciones: "agenda" | "horario"
  /** En semestre, lo de la agenda también sale en la vista Semana de Horario (en vacaciones sale siempre) */
  agendaSemana: "si" | "no"
  /** Días de la vista Semana: "auto" = lunes a viernes, y el fin de semana si tiene algo; "7" = siempre los siete */
  semana: "auto" | "7"
  /** Si ya se preguntó (cuenta nueva) o se avisó (cuenta de antes) lo de los días de la semana: una sola vez por cuenta */
  semanaPreguntada: "no" | "si"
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
  scheduleView: "dia",
  startTab: "hoy",
  eventDone: "eventos",
  vacaciones: "agenda",
  agendaSemana: "si",
  semana: "auto",
  semanaPreguntada: "no",
  accent: "indigo",
  average: "creditos",
  activity: "off",
  customColors: [],
}

export const HEX = /^#[0-9a-f]{6}$/i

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
