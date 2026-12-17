"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { X } from "lucide-react"
import { reducedMotion } from "@/lib/utils"

type Toast = { id: number; text: string; undo?: () => void; label?: string }
type Show = (text: string, undo?: () => void, label?: string) => void

const ToastContext = createContext<Show>(() => {})

/** Aviso corto al pie de la pantalla, con "Deshacer" opcional: toast("Falta borrada", () => restaurar()).
 *  Con `label`, el botón lleva a otra cosa («Ver»); ese aviso llega solo, así que nunca tapa un «Deshacer» pendiente. */
export const useToast = () => useContext(ToastContext)

/** Lo que dura: lo justo para leerlo, y un poco más si se puede deshacer. */
const lasts = (t: Toast) => (t.undo ? 5000 : 3000) + Math.max(0, t.text.length - 60) * 40

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; t: number } | null>(null)

  const stop = () => window.clearTimeout(timer.current)
  /** Se va hacia donde lo empujaste (o hacia abajo, solo). */
  const leave = useCallback((x = 0, y = 12) => {
    window.clearTimeout(timer.current)
    const el = box.current
    if (!el || reducedMotion()) return setToast(null)
    const id = el.dataset.id
    el.animate({ transform: `translate(${x}px, ${y}px)`, opacity: 0 }, { duration: 160, easing: "ease-out", fill: "forwards" })
      .finished.then(() => setToast((t) => (String(t?.id) === id ? null : t)), () => {})
  }, [])

  const pendingUndo = useRef(false)
  useEffect(() => {
    pendingUndo.current = !!toast?.undo && !toast.label
    // el botón de agregar sube mientras el aviso está debajo (globals.css)
    const root = document.documentElement.style
    if (toast) root.setProperty("--toast", `${(box.current?.offsetHeight ?? 0) + 12}px`)
    else root.removeProperty("--toast")
  }, [toast])
  const start = useCallback((t: Toast) => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => leave(), lasts(t))
  }, [leave])
  const show = useCallback<Show>((text, undo, label) => {
    if (label && pendingUndo.current) return
    const t = { id: Date.now(), text, undo, label }
    setToast(t)
    start(t)
  }, [start])

  useEffect(() => stop, [])

  // Deslizar con el dedo a un lado o hacia abajo lo quita; si no alcanza, vuelve a su sitio y sigue su tiempo
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return null
    const x = e.clientX - d.x, y = Math.max(0, e.clientY - d.y)
    return Math.abs(x) >= y ? { x, y: 0 } : { x: 0, y }
  }
  const end = (e: React.PointerEvent, cancelled = false) => {
    const m = move(e), d = drag.current
    if (!m || !d || !toast) return
    drag.current = null
    const far = Math.abs(m.x) + m.y, fast = far / Math.max(1, e.timeStamp - d.t) > 0.5 && far > 16
    if (!cancelled && (far > (m.y ? 32 : 72) || fast)) return m.y ? leave(0, 120) : leave(Math.sign(m.x) * window.innerWidth, 0)
    const el = box.current!
    el.style.transition = "transform 0.2s var(--ease-out-soft)"
    el.style.transform = ""; el.style.opacity = ""
    start(toast)
  }

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Justo sobre la barra inferior en móvil; abajo al centro en tablet y PC. Se pausa mientras el ratón o el foco del teclado están encima. */}
      <div
        role="status"
        aria-live="polite"
        className="kb-toast pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-6"
      >
        {toast && (
          <div
            key={toast.id} ref={box} data-id={toast.id}
            // solo con ratón: en una pantalla táctil, tocarlo «dejaba el cursor encima» y el aviso no se iba nunca
            onPointerEnter={(e) => { if (e.pointerType === "mouse") stop() }} onPointerLeave={(e) => { if (e.pointerType === "mouse") start(toast) }}
            onFocus={(e) => { if (e.target.matches(":focus-visible")) stop() }} onBlur={() => start(toast)}
            onPointerDown={(e) => {
              if (e.pointerType === "mouse") return
              stop()
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }
              e.currentTarget.style.transition = "none"
            }}
            onPointerMove={(e) => {
              const m = move(e)
              if (!m) return
              if (Math.abs(m.x) + m.y > 8) e.currentTarget.setPointerCapture(e.pointerId) // ya es un deslizamiento, no un toque en «Deshacer»
              e.currentTarget.style.transform = `translate(${m.x}px, ${m.y}px)`
              e.currentTarget.style.opacity = String(1 - Math.min(0.6, (Math.abs(m.x) + m.y) / 300))
            }}
            onPointerUp={(e) => end(e)} onPointerCancel={(e) => end(e, true)}
            className="float pointer-events-auto flex min-h-12 w-full max-w-md touch-none items-center gap-1 rounded-xl bg-popover pr-1.5 pl-4 text-popover-foreground ring-1 ring-border animate-slide-up select-none sm:w-auto"
          >
            <span className="mr-auto line-clamp-3 min-w-0 py-2.5 pr-2 text-[0.9375rem] leading-snug">{toast.text}</span>
            {toast.undo && (
              <button type="button" onClick={() => { toast.undo?.(); leave() }}
                className="h-11 shrink-0 rounded-lg px-3 text-[0.9375rem] font-semibold text-brand hover:bg-brand/10">
                {toast.label ?? "Deshacer"}
              </button>
            )}
            {/* con el dedo se desliza; el botón queda para ratón, teclado y lectores de pantalla */}
            <button type="button" onClick={() => leave()} aria-label="Cerrar aviso"
              className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground hover:text-foreground pointer-coarse:sr-only">
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
