import { unstable_isUnrecognizedActionError } from "next/navigation"

const KEY = "ms.recarga", TYPING = "input, textarea, select, [contenteditable=true]"

/**
 * ¿Falló porque se publicó una versión nueva con la app abierta? El servidor ya no reconoce las funciones de la vieja
 * (409) y nada se guardaría hasta recargar. Se recarga sola si no hay una ventana abierta ni se está escribiendo; si no,
 * en el siguiente intento. Lo que falte por subir queda en el dispositivo y se sube al abrir (lib/use-planner.ts).
 */
export function staleVersion(e: unknown): boolean {
  if (!unstable_isUnrecognizedActionError(e)) return false
  if (document.querySelector('[role="dialog"]') || document.activeElement?.matches(TYPING)) return true
  try {
    // como mucho una vez por minuto, por si al recargar siguiera llegando la versión vieja
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return true
    sessionStorage.setItem(KEY, String(Date.now()))
    window.location.reload()
  } catch {} // sin sessionStorage no se arriesga a recargar sin parar: queda el aviso de error
  return true
}
