/* Lo que la app registra en el LRS (/api/xapi/statements), solo si se activó en Ajustes: eventos hechos, notas agregadas y
   sesiones de enfoque. Nunca títulos, materias ni el valor de las notas. Anotar es meter algo en una lista; el envío va
   aparte y junto, así que no frena ni vuelve a dibujar nada.
   ponytail: la lista vive en memoria; si se cierra la app sin internet, lo que faltaba por enviar se pierde. */
import { BUILTIN_KINDS } from "@/lib/horario-data"

const SITE = "https://misemestre.vercel.app/xapi", WAIT = 5_000
// null: aún no se leen los ajustes; se anota pero no se envía (al abrir puede haber terminado una sesión de enfoque)
let on: boolean | null = null, queue: object[] = [], timer: ReturnType<typeof setTimeout> | undefined

function flush() {
  clearTimeout(timer); timer = undefined
  if (!on) return
  const sent = queue.splice(0, 100)
  if (!sent.length) return
  const again = () => { queue = [...sent, ...queue].slice(-500) } // se reintenta con lo siguiente o al volver la red
  fetch("/api/xapi/statements", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", "X-Experience-API-Version": "1.0.3" }, body: JSON.stringify(sent) })
    .then((r) => { if (r.status >= 500) again(); else if (queue.length) timer ??= setTimeout(flush, WAIT) }, again)
}

if (typeof window !== "undefined") {
  window.addEventListener("online", flush)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush() })
}

/** Lo enciende y apaga el ajuste «Registro de actividad». Al apagarlo se descarta lo que no se haya enviado. */
export function setTracking(v: boolean) { on = v; if (!v) queue = []; else if (queue.length) timer ??= setTimeout(flush, WAIT) }

function track(verb: "completed" | "scored", type: string, id: string, result?: object) {
  if (on === false) return
  queue.push({
    id: crypto.randomUUID(), timestamp: new Date().toISOString(),
    verb: { id: `http://adlnet.gov/expapi/verbs/${verb}`, display: { es: verb === "completed" ? "completó" : "registró" } },
    object: { objectType: "Activity", id: `${SITE}/${type}/${encodeURIComponent(id)}`, definition: { type: `${SITE}/tipo/${type}` } },
    ...(result ? { result } : {}),
  })
  timer ??= setTimeout(flush, WAIT)
}

// las categorías propias van como «evento»: las inventa la persona
export const trackDone = (id: string, kind: string) => track("completed", BUILTIN_KINDS.some((k) => k.id === kind) ? kind : "evento", id, { completion: true })
export const trackGrade = (id: string) => track("scored", "nota", id)
export const trackStudy = (minutes: number) => track("completed", "estudio", crypto.randomUUID(), { completion: true, duration: `PT${minutes}M` })
