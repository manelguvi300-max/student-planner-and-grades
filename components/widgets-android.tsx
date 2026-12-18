"use client"

import { useEffect, useState } from "react"
import { LayoutGrid, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/components/toast"
import { conectar, widgetsConectados } from "@/lib/android"

const NO = "ms.widgets.no"

/** Solo en la app de Android, la primera vez: ofrece activar los widgets. Después se llega desde Ajustes. */
export function WidgetsAndroid() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(() => {
    // se tocó un widget sin conectar: la app abre con ?widgets=1 (lo anota app/layout.tsx). Se olvida al cerrar, no al leerlo: se puede montar dos veces
    return !!sessionStorage.getItem("ms.widgets") || (!localStorage.getItem(NO) && !widgetsConectados())
  })
  // con la bienvenida abierta (primera vez, ya con sesión: components/bienvenida-app.tsx) espera a que termine
  const [intro, setIntro] = useState(() => document.documentElement.dataset.intro !== undefined)
  useEffect(() => {
    if (!intro) return
    const mo = new MutationObserver(() => { if (document.documentElement.dataset.intro === undefined) setIntro(false) })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-intro"] })
    return () => mo.disconnect()
  }, [intro])
  // ya entró en este celular: si cierra sesión no vuelve a salir la bienvenida (components/bienvenida.tsx)
  useEffect(() => { try { localStorage.setItem("ms.intro", "1") } catch {} }, [])
  const close = () => { sessionStorage.removeItem("ms.widgets"); localStorage.setItem(NO, "1"); setOpen(false) }
  async function go() {
    setBusy(true)
    try { await conectar(); close() } catch { toast("No se pudo conectar. Revisa tu internet e intenta de nuevo.") }
    setBusy(false)
  }
  return (
    <Dialog open={open && !intro} onOpenChange={(o) => { if (!o) close() }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center text-center">
          <span aria-hidden className="grid size-14 place-items-center rounded-full bg-brand/10 text-brand"><LayoutGrid className="size-7" /></span>
          <DialogTitle>Pon tu semestre en la pantalla de inicio</DialogTitle>
          <DialogDescription>Mira tu próxima clase, tus entregas, tus notas y tus faltas sin abrir la app.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button type="button" className="h-11" onClick={go} disabled={busy}>{busy && <Loader2 aria-hidden className="animate-spin" />}{busy ? "Conectando…" : "Activar widgets"}</Button>
          <Button type="button" variant="ghost" className="h-11" onClick={close}>Ahora no</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
