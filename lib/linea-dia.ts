// El orden del día en el Horario del celular. Cálculo puro: lib/linea-dia.check.ts
import type { ClassSession, Exam } from "@/lib/horario-data"

const LIBRE = 30 // minutos: menos que eso es solo el cambio de salón
type Plan = { id: string; startTime: number; endTime: number }
export type EnLinea =
  | { kind: "class"; cls: ClassSession; /** lo de la agenda que es de esa materia y va en esa clase */ events: Exam[] }
  | { kind: "plan"; id: string; /** materia con la que se cruza */ over?: string }
  | { kind: "event"; event: Exam; /** materia de la clase con la que se cruza */ over?: string }
  /** Un rato libre. `now`: ahora mismo es ese rato, y `min` es lo que queda. `first`: antes de la primera clase */
  | { kind: "gap"; at: number; min: number; now: boolean; first: boolean }

export const minutosDe = (t?: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null)
/** Hasta cuándo va algo de la agenda con hora: su hora de fin o, sin ella, una hora después */
export const finDe = (e: Exam) => (e.end && e.time && e.end > e.time ? minutosDe(e.end)! : Math.min(minutosDe(e.time)! + 60, 24 * 60))

/** Dónde va algo de la agenda frente a las clases del día (las mismas reglas en Día y en Semana):
 *  `home`: la clase de su materia (sin hora, o a una hora que cae en ella): el parcial de Física va en Física.
 *  `cruce`: si no, la clase con la que choca su hora. */
export function claseDe(e: Exam, cls: ClassSession[]): { home?: ClassSession; cruce?: ClassSession } {
  const t = minutosDe(e.time)
  if (t === null) return { home: e.subjectId ? cls.find((c) => c.subjectId === e.subjectId) : undefined }
  const fin = finDe(e), hits = cls.filter((c) => c.startTime < fin && t < c.endTime)
  const home = e.subjectId ? hits.find((c) => c.subjectId === e.subjectId) : undefined
  return home ? { home } : { cruce: hits[0] }
}

/** `now`: minutos desde medianoche si el día es hoy; si no, null. */
export function lineaDelDia(classes: ClassSession[], plans: Plan[], events: Exam[], now: number | null): EnLinea[] {
  const cls = [...classes].sort((a, b) => a.startTime - b.startTime || a.endTime - b.endTime)
  // el parcial de Física a la hora de Física (o sin hora) va pegado a esa clase; lo demás, en su hora
  const home = new Map<string, string>(), over = new Map<string, string>()
  for (const e of events) {
    const { home: c, cruce } = claseDe(e, cls)
    if (c) home.set(e.id, c.id)
    else if (cruce) over.set(e.id, cruce.subjectId)
  }
  const busy = [
    ...cls.map((c) => ({ s: c.startTime, e: c.endTime, it: { kind: "class", cls: c, events: events.filter((e) => home.get(e.id) === c.id) } as EnLinea })),
    ...plans.map((p) => ({ s: p.startTime, e: p.endTime, it: { kind: "plan", id: p.id, over: cls.find((c) => c.startTime < p.endTime && p.startTime < c.endTime)?.subjectId } as EnLinea })),
  ].sort((a, b) => a.s - b.s)

  const out: { at: number; it: EnLinea }[] = []
  let end: number | null = null
  for (const b of busy) {
    if (end === null ? now !== null && now < b.s : b.s - end >= LIBRE || (now !== null && now >= end && now < b.s)) {
      const isNow = now !== null && now < b.s && (end === null || now >= end)
      out.push({ at: end ?? now!, it: { kind: "gap", at: end ?? now!, min: b.s - (isNow ? now! : end!), now: isNow, first: end === null } })
    }
    out.push({ at: b.s, it: b.it })
    end = Math.max(end ?? 0, b.e)
  }
  for (const e of events.filter((x) => !home.has(x.id)).sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"))) {
    const t = minutosDe(e.time) ?? 24 * 60
    const i = out.findIndex((o) => o.at > t)
    out.splice(i < 0 ? out.length : i, 0, { at: t, it: { kind: "event", event: e, over: over.get(e.id) } })
  }
  return out.map((o) => o.it)
}

/** Lo que se quiere saber del día en una frase: cuántas clases y a qué hora empiezas o sales. */
export function resumenDelDia(classes: ClassSession[], now: number | null, hora: (min: number) => string) {
  if (!classes.length) return "Sin clases"
  const n = classes.length, ini = Math.min(...classes.map((c) => c.startTime)), fin = Math.max(...classes.map((c) => c.endTime))
  const cuantas = `${n} ${n === 1 ? "clase" : "clases"}`
  if (now === null || now < ini) return `${cuantas}, de ${hora(ini)} a ${hora(fin)}`
  if (now >= fin) return n === 1 ? "Ya terminó tu clase" : `Ya terminaron tus ${cuantas}`
  const quedan = classes.filter((c) => c.endTime > now).length
  return `${quedan === 1 ? "Queda 1 clase" : `Quedan ${quedan} clases`}, sales a las ${hora(fin)}`
}
