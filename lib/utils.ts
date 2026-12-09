import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Dominio público (canonical, sitemap, robots). Si cambia, actualizar también next.config.mjs y los .html de public/.
export const SITE_URL = 'https://misemestre.vercel.app'

/** Un formateador por formato, creado una vez: toLocaleString arma uno nuevo en cada llamada y, con cientos de cifras
 *  y fechas por vista, eso se notaba al cambiar de pestaña. El resultado es el mismo. */
const intl = new Map<string, Intl.NumberFormat | Intl.DateTimeFormat>()
export function numFmt(locale: string, opts: Intl.NumberFormatOptions) {
  const k = 'n' + locale + JSON.stringify(opts)
  let f = intl.get(k) as Intl.NumberFormat | undefined
  if (!f) intl.set(k, (f = new Intl.NumberFormat(locale, opts)))
  return f
}
export function dateFmt(locale: string, opts: Intl.DateTimeFormatOptions) {
  const k = 'd' + locale + JSON.stringify(opts)
  let f = intl.get(k) as Intl.DateTimeFormat | undefined
  if (!f) intl.set(k, (f = new Intl.DateTimeFormat(locale, opts)))
  return f
}

/** Cifra con coma decimal, como se escribe en Colombia: fmt(3.456) → "3,5"; fmt(12, 0) → "12". */
export const fmt = (n: number, decimals = 1) =>
  numFmt('es-CO', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n)

/** Fecha corta, igual en toda la app: "lun 3 nov". */
export const fmtDate = (d: Date) =>
  (isNaN(+d) ? 'Invalid Date' : dateFmt('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }).format(d)).replace(/[.,]/g, '').replace(/ de /g, ' ')

/** En el celular nada pone el foco solo en una caja de texto: abriría el teclado sin que la persona lo pida, y es ella
 *  quien la toca. Celular es pantalla táctil o el diseño de celular (hasta 639 px, donde los diálogos son hojas), sea
 *  cual sea el puntero: así también en una ventana angosta o en un equipo que no se anuncia como táctil. */
export const autoFocusText = () => typeof window !== 'undefined' && !window.matchMedia('(pointer: coarse), (max-width: 639px)').matches

/** ¿Pidió menos movimiento el sistema o el ajuste de la app? (para animaciones hechas con JS) */
export const reducedMotion = () =>
  typeof window !== 'undefined' &&
  (document.documentElement.dataset.motion === 'reduced' || window.matchMedia('(prefers-reduced-motion: reduce)').matches)

/**
 * Lleva al elemento pedido en la dirección (?ver=<id>): lo desplaza al centro, le pone el foco y lo resalta un momento.
 * Cada vista marca sus elementos con data-ver="<id>" (y tabIndex={-1} si no son enfocables); si hay dos (móvil y PC), se usa el visible.
 */
export function revealFromUrl() {
  const url = new URL(window.location.href)
  const id = url.searchParams.get('ver')
  if (!id) return
  url.searchParams.delete('ver')
  window.history.replaceState(null, '', url)
  reveal(id)
}

/** Lleva al elemento con data-ver="<id>" (el visible), le pone el foco y lo resalta un momento. */
export function reveal(id: string) {
  window.setTimeout(() => {
    const el = [...document.querySelectorAll<HTMLElement>(`[data-ver="${CSS.escape(id)}"]`)].find((e) => e.getClientRects().length > 0)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
    el.focus({ preventScroll: true })
    el.setAttribute('data-reveal', '')
    window.setTimeout(() => el.removeAttribute('data-reveal'), 2400)
  }, 120)
}
