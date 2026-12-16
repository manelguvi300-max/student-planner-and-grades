"use client"

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react"
import { X } from "lucide-react"

type Toast = { id: number; text: string; undo?: () => void; label?: string }
type Show = (text: string, undo?: () => void, label?: string) => void

const ToastContext = createContext<Show>(() => {})

/** Aviso corto al pie de la pantalla, con "Deshacer" opcional: toast("Falta borrada", () => restaurar()).
 *  Con `label`, el botón lleva a otra cosa («Ver»); ese aviso llega solo, así que nunca tapa un «Deshacer» pendiente. */
export const useToast = () => useContext(ToastContext)

const DURATION = 8000

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const stop = () => window.clearTimeout(timer.current)
  const start = useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), DURATION)
  }, [])

  const pendingUndo = useRef(false)
  useEffect(() => { pendingUndo.current = !!toast?.undo && !toast.label }, [toast])
  const show = useCallback<Show>((text, undo, label) => {
    if (label && pendingUndo.current) return
    setToast({ id: Date.now(), text, undo, label })
    start()
  }, [start])

  useEffect(() => stop, [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Sobre la barra inferior y el botón de agregar en móvil; abajo al centro en tablet y PC. Se pausa mientras el cursor o el foco están encima. */}
      <div
        role="status"
        aria-live="polite"
        className="kb-toast pointer-events-none fixed inset-x-0 bottom-[calc(9.25rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-6"
      >
        {toast && (
          <div
            key={toast.id}
            onMouseEnter={stop} onMouseLeave={start} onFocus={stop} onBlur={start}
            className="float pointer-events-auto flex max-w-md [--focus:var(--background)] items-center gap-1 rounded-xl bg-foreground py-1.5 pr-1.5 pl-4 text-sm text-background animate-rise"
          >
            <span className="mr-2 py-1.5">{toast.text}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={() => { toast.undo?.(); setToast(null) }}
                className="h-10 rounded-lg px-3 font-semibold text-background underline-offset-4 hover:underline pointer-coarse:h-11"
              >
                {toast.label ?? "Deshacer"}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Cerrar aviso"
              className="grid size-10 place-items-center rounded-lg text-background/80 hover:text-background pointer-coarse:size-11"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}
