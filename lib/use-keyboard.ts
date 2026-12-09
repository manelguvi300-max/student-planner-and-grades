"use client"

import { useEffect, type FocusEvent } from "react"

/** Tipos de campo que no abren el teclado de texto (fecha, casillas, botones…) */
const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "range", "color", "date", "time", "datetime-local", "month", "week", "hidden", "image"])

/** ¿Escribir en este elemento abre el teclado en pantalla? */
export const isTextField = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement | HTMLElement =>
  el instanceof HTMLElement &&
  (el.isContentEditable || el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TEXT.has(el.type) && !el.readOnly))

/** Buscador en el celular: al tocarlo sube hasta quedar bajo la barra superior (como en Contactos) y los resultados
 *  usan la pantalla. El campo lleva `scroll-mt-[calc(var(--appbar-h)+0.75rem)]` para no quedar debajo de la barra. */
export const toTop = (e: FocusEvent<HTMLElement>) => {
  if (window.matchMedia("(max-width: 767px) and (pointer: coarse)").matches) e.currentTarget.scrollIntoView({ block: "start" })
}

/**
 * Teclado en pantalla. Android (con `interactive-widget=resizes-content`) achica la ventana y lo fijo abajo sube solo;
 * iPhone no: el teclado tapa la parte de abajo y solo se achica `visualViewport`. Con `visualViewport` se cubren los dos:
 * - `data-kb` en <html> mientras se escribe con el teclado abierto: la barra inferior y el botón + se esconden
 * - `--kb`: lo que el teclado tapa por debajo (iPhone; en Android queda en 0), para anclar las hojas encima
 * - `--vvh`: el alto visible, para que la hoja no pase de ahí
 * Se monta una vez (planner-view).
 */
export function useKeyboard() {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    let base = vv.height * vv.scale // alto visible sin teclado
    let lastW = vv.width
    let lastH = 0
    let raf = 0

    const update = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const field = document.activeElement
        const typing = isTextField(field)
        const h = vv.height * vv.scale // con zoom, el alto en px de pantalla
        if (vv.width !== lastW) { lastW = vv.width; base = h } // giró la pantalla
        if (!typing) base = h
        const open = typing && base - h > 120
        root.toggleAttribute("data-kb", open)
        if (open) {
          root.style.setProperty("--kb", `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`)
          root.style.setProperty("--vvh", `${Math.round(vv.height)}px`)
          // al abrirse o cambiar de alto, el campo queda a la vista (sobre el teclado y la barra de «Guardar»)
          if (Math.abs(h - lastH) > 1) (field as HTMLElement).scrollIntoView({ block: "nearest" })
        } else {
          root.style.removeProperty("--kb")
          root.style.removeProperty("--vvh")
        }
        lastH = open ? h : 0
      })
    }

    vv.addEventListener("resize", update)
    vv.addEventListener("scroll", update)
    document.addEventListener("focusin", update)
    document.addEventListener("focusout", update)
    return () => {
      cancelAnimationFrame(raf)
      vv.removeEventListener("resize", update)
      vv.removeEventListener("scroll", update)
      document.removeEventListener("focusin", update)
      document.removeEventListener("focusout", update)
      root.removeAttribute("data-kb")
      root.style.removeProperty("--kb")
      root.style.removeProperty("--vvh")
    }
  }, [])
}
