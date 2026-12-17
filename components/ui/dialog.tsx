"use client"

import * as React from "react"
import { AlertDialog } from "@base-ui/react/alert-dialog"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { autoFocusText, cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { TriangleAlert, XIcon } from "lucide-react"
import { dirtyGuards } from "@/lib/use-sheet-back"
import { isTextField } from "@/lib/use-keyboard"

type Guard = { dirty: React.MutableRefObject<boolean>; asking: boolean; keep: () => void; discard: () => void }
const GuardContext = React.createContext<Guard | null>(null)

/**
 * Un formulario dentro de un Dialog avisa si tiene cambios sin guardar. Entonces cerrar con la X, tocando fuera,
 * con Esc, arrastrando la hoja o con «Atrás» pregunta antes de descartar. «Cancelar» y «Guardar» cierran directo.
 */
function useDirty(dirty: boolean) {
  const g = React.useContext(GuardContext)
  React.useEffect(() => { if (g) g.dirty.current = dirty }, [g, dirty])
  React.useEffect(() => () => { if (g) g.dirty.current = false }, [g])
}

function Dialog({ open, onOpenChange, dirty: dirtyProp, ...props }: DialogPrimitive.Root.Props & {
  /** Cambios sin guardar, para quien es dueño del Dialog y del formulario a la vez (si no, useDirty desde adentro) */
  dirty?: boolean
}) {
  const dirty = React.useRef(false)
  if (dirtyProp !== undefined) dirty.current = dirtyProp
  const [asking, setAsking] = React.useState(false)
  const change = React.useRef(onOpenChange)
  change.current = onOpenChange
  React.useEffect(() => { if (!open) { setAsking(false); dirty.current = false } }, [open])
  React.useEffect(() => {
    if (!open) return
    const ask = () => { if (!dirty.current) return false; setAsking(true); return true }
    dirtyGuards.add(ask)
    return () => { dirtyGuards.delete(ask) }
  }, [open])
  const guard = React.useMemo<Guard>(() => ({
    dirty,
    asking,
    keep: () => setAsking(false),
    discard: () => { dirty.current = false; setAsking(false); change.current?.(false, undefined as never) },
  }), [asking])
  return (
    <GuardContext.Provider value={guard}>
      <DialogPrimitive.Root data-slot="dialog" open={open} {...props}
        onOpenChange={(o, details) => {
          if (!o && dirty.current) { setAsking(true); return }
          onOpenChange?.(o, details)
        }} />
    </GuardContext.Provider>
  )
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/45 duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Táctil (móvil y tablet): la hoja o el diálogo se arrastra hacia abajo para cerrarlo (desde cualquier punto, si su contenido está arriba del todo).
 * Mueve el elemento directo con `transform` (sin re-render) para que siga al dedo a 60 fps.
 */
function useSheetDrag(el: HTMLElement | null, close: () => void) {
  React.useEffect(() => {
    if (!el) return
    const sheet = window.matchMedia("(max-width: 639px)") // móvil: hoja inferior; tablet y más: diálogo centrado
    let startY = 0, dy = 0, t0 = 0, tracking = false, dragging = false

    // ¿el toque empezó dentro de algo que se desplaza (lista interna) y no está en su tope?
    const innerScrolled = (target: EventTarget | null) => {
      for (let n = target as HTMLElement | null; n && n !== el; n = n.parentElement) {
        if (n.scrollTop > 0) return true
      }
      return false
    }
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      tracking = true; dragging = false; dy = 0
      startY = e.touches[0].clientY; t0 = Date.now()
      if (innerScrolled(e.target)) tracking = false
    }
    const onMove = (e: TouchEvent) => {
      if (!tracking) return
      const y = e.touches[0].clientY - startY
      if (!dragging) {
        if (el.scrollTop > 0 || y < -8) { tracking = false; return }
        if (y < 8) return
        dragging = true; startY = e.touches[0].clientY; t0 = Date.now()
        el.style.transition = "none"
        el.style.willChange = "transform" // la hoja va en su propia capa: sigue al dedo sin repintarse (también a 120 Hz)
        return
      }
      dy = Math.max(0, e.touches[0].clientY - startY)
      if (e.cancelable) e.preventDefault()
      el.style.transform = `translateY(${dy}px)`
    }
    const onEnd = () => {
      if (!tracking || !dragging) { tracking = false; return }
      tracking = false; dragging = false
      const v = dy / Math.max(1, Date.now() - t0)
      if (dy > 120 || (dy > 40 && v > 0.5)) {
        el.style.transition = "transform 0.3s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.3s ease"
        el.style.transform = `translateY(${window.innerHeight}px)`
        if (!sheet.matches) el.style.opacity = "0" // el diálogo centrado se desvanece al salir (su animación de cierre es otra)
        close()
      } else {
        el.style.transition = "transform 0.4s cubic-bezier(0.32, 0.72, 0, 1)"
        el.style.transform = ""
        window.setTimeout(() => { el.style.transition = ""; el.style.willChange = "" }, 420)
      }
    }
    el.addEventListener("touchstart", onStart, { passive: true })
    el.addEventListener("touchmove", onMove, { passive: false })
    el.addEventListener("touchend", onEnd)
    el.addEventListener("touchcancel", onEnd)
    return () => {
      el.removeEventListener("touchstart", onStart)
      el.removeEventListener("touchmove", onMove)
      el.removeEventListener("touchend", onEnd)
      el.removeEventListener("touchcancel", onEnd)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el])
}

/** Campos de una línea a los que se puede saltar con «Siguiente» (en el orden en que se ven) */
const lineFields = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLInputElement>("input")].filter((el) => isTextField(el) && !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null)

/**
 * Teclado en pantalla dentro de una hoja: la tecla Enter dice «Siguiente» si hay otro campo después y salta a él, o
 * «Listo» en el último (y ahí guarda, como siempre). Solo en pantallas táctiles; en PC, Enter guarda como antes.
 * No toca los campos que ya traen su propia tecla (`enterKeyHint`) ni las listas de opciones abiertas.
 */
const coarse = () => window.matchMedia("(pointer: coarse)").matches
function setEnterHint(root: HTMLElement | null, el: EventTarget) {
  if (!root || !(el instanceof HTMLInputElement) || !isTextField(el) || !coarse()) return
  if (el.hasAttribute("enterkeyhint") && !el.hasAttribute("data-auto-hint")) return
  const list = lineFields(root)
  el.setAttribute("enterkeyhint", list.indexOf(el) < list.length - 1 ? "next" : "done")
  el.setAttribute("data-auto-hint", "")
}
function enterToNext(root: HTMLElement | null, e: React.KeyboardEvent) {
  const el = e.target
  if (!root || e.key !== "Enter" || e.defaultPrevented || e.nativeEvent.isComposing || !coarse()) return
  if (!(el instanceof HTMLInputElement) || el.getAttribute("enterkeyhint") !== "next" || el.getAttribute("aria-expanded") === "true") return
  const list = lineFields(root)
  const next = list[list.indexOf(el) + 1]
  if (next) { e.preventDefault(); next.focus() }
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  onFocus,
  onKeyDown,
  initialFocus,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  // el Popup se monta dentro de un portal, después del primer render: por eso un ref con estado y no un useRef
  const [popupEl, setPopupEl] = React.useState<HTMLDivElement | null>(null)
  const popupRef = React.useRef<HTMLDivElement | null>(null)
  const setPopup = React.useCallback((el: HTMLDivElement | null) => { popupRef.current = el; setPopupEl(el) }, [])
  const closeRef = React.useRef<HTMLButtonElement>(null)
  const keepRef = React.useRef<HTMLButtonElement>(null)
  const guard = React.useContext(GuardContext)
  useSheetDrag(popupEl, () => closeRef.current?.click())
  // si se arrastró para cerrar y hay cambios, la hoja vuelve a su sitio y pregunta
  React.useEffect(() => {
    if (!guard?.asking || !popupEl) return
    popupEl.style.transition = "transform 0.35s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.2s ease"
    popupEl.style.transform = ""
    popupEl.style.opacity = ""
  }, [guard?.asking, popupEl])
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={setPopup}
        data-slot="dialog-content"
        // en el celular (táctil o diseño de celular, ver autoFocusText) el foco queda en la hoja, no en su primera caja de
        // texto: el teclado sale solo si la tocas. (Base UI ya lo hace si la abre su propio botón; aquí casi todas se abren
        // desde botones de la app)
        initialFocus={initialFocus ?? ((type) => (type === "touch" || !autoFocusText() ? popupRef.current ?? true : true))}
        onFocus={(e) => { onFocus?.(e); setEnterHint(e.currentTarget, e.target) }}
        onKeyDown={(e) => { onKeyDown?.(e); enterToNext(e.currentTarget, e) }}
        className={cn(
          "fixed z-50 grid w-full grid-cols-[minmax(0,1fr)] gap-4 bg-popover p-4 [--sheet-pb:1rem] max-sm:[--sheet-pb:max(1rem,env(safe-area-inset-bottom))] text-sm text-popover-foreground ring-1 ring-border float outline-none duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 " +
            // móvil: hoja inferior que sube desde abajo
            "max-sm:inset-x-0 max-sm:bottom-[var(--kb,0px)] max-sm:max-h-[min(92dvh,calc(var(--vvh,100dvh)-1.5rem))] max-sm:scroll-pt-4 max-sm:scroll-pb-24 max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:duration-[380ms] max-sm:ease-[cubic-bezier(0.32,0.72,0,1)] max-sm:data-open:fade-in-100 max-sm:data-closed:fade-out-100 max-sm:rounded-t-xl max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:data-open:slide-in-from-bottom-full max-sm:data-closed:slide-out-to-bottom-full " +
            // tablet / PC: diálogo centrado con zoom suave
            "sm:top-1/2 sm:left-1/2 sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:data-open:zoom-in-[0.98] sm:data-closed:zoom-out-[0.98]",
          className
        )}
        {...props}
      >
        <div aria-hidden className="-mt-[9px] -mb-2 flex h-5 items-center justify-center sm:pointer-fine:hidden">
          <span className="h-1 w-10 rounded-full bg-foreground/20" />
        </div>
        <DialogPrimitive.Close ref={closeRef} tabIndex={-1} aria-hidden className="hidden" />
        {children}
        {/* en el centro de la pantalla y con el formulario oscurecido: abajo, dentro de la hoja, pasaba sin verse */}
        {guard && (
          <AlertDialog.Root open={guard.asking} onOpenChange={(o) => { if (!o) guard.keep() }}>
            <AlertDialog.Portal>
              <AlertDialog.Backdrop forceRender className="fixed inset-0 z-[60] bg-black/55 duration-200 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
              {/* al seguir editando, el foco vuelve a la ventana y no a la caja de texto: en el celular saldría el teclado */}
              <AlertDialog.Popup initialFocus={keepRef} finalFocus={popupRef}
                className="float fixed top-1/2 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-xs -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-xl bg-popover p-5 text-center text-popover-foreground ring-1 ring-border outline-none duration-200 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95">
                <span aria-hidden className="grid size-14 place-items-center rounded-full bg-warning/15 text-warning"><TriangleAlert className="size-7" /></span>
                <AlertDialog.Title className="mt-3 text-lg font-semibold">¿Salir sin guardar?</AlertDialog.Title>
                <AlertDialog.Description className="mt-1 text-muted-foreground">Lo que cambiaste en esta ventana se va a perder.</AlertDialog.Description>
                <div className="mt-5 grid w-full gap-2">
                  <Button ref={keepRef} type="button" className="h-11" onClick={guard.keep}>Seguir editando</Button>
                  <Button type="button" variant="destructive" className="h-11" onClick={guard.discard}>Salir sin guardar</Button>
                </div>
              </AlertDialog.Popup>
            </AlertDialog.Portal>
          </AlertDialog.Root>
        )}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2 rounded-md"
                size="icon"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Cerrar</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Cerrar
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-lg leading-tight font-semibold pr-10",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  useDirty,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
