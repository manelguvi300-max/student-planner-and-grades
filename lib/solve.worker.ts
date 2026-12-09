/* Armar horario: las propuestas se calculan aquí, fuera del hilo de la pantalla. Con ofertas grandes (muchos grupos por
 * materia) el cálculo puede tardar segundos en un teléfono sencillo; así la app sigue respondiendo mientras tanto.
 * Lo usa components/armar-horario.tsx; si el navegador no tiene workers, el cálculo se hace allá mismo. */
import { solve, type PCourse, type PlanPrefs } from "./schedule-planner"

self.onmessage = (e: MessageEvent<{ id: number; courses: PCourse[]; prefs: PlanPrefs; pins: Record<string, string> }>) => {
  const { id, courses, prefs, pins } = e.data
  self.postMessage({ id, result: solve(courses, prefs, pins) })
}
