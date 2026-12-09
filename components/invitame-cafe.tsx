"use client"

import { useState } from "react"
import { ArrowUpRight, Check, ChevronRight, Coffee, Copy } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

// Llave Bre-B del autor. public/breb-qr.png es el QR que da su banco para esta misma llave, recortado y en blanco y negro.
const LLAVE = "manuelguvi500@gmail.com"
// PayPal del autor: sirve también desde fuera de Colombia
const PAYPAL = "ManuGV18"

/**
 * «Invítame un café»: apoyo voluntario al autor. Una fila discreta en la zona de la cuenta (Ajustes) que abre una hoja
 * con la llave Bre-B para copiar, su QR y el PayPal. No aparece en ninguna otra parte ni se recuerda sola: quien quiera, la busca.
 */
export function InvitameCafe() {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(LLAVE)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { /* sin portapapeles: la llave sigue a la vista para copiarla a mano */ }
  }

  return (
    <div className="mt-4 border-t pt-4 text-left">
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left text-sm transition hover:bg-foreground/[0.05]">
        <Coffee aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Invítame un café</span>
          <span className="block text-xs text-muted-foreground">Si la app te sirve y quieres apoyarla</span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invítame un café</DialogTitle>
            <DialogDescription>
              Mi semestre es gratis y sin publicidad. Si te sirve y te nace apoyarla, cualquier monto se agradece de corazón.
              Y si no, igual gracias por usarla.
            </DialogDescription>
          </DialogHeader>

          {/* las dos formas de apoyar, como filas de una sola lista */}
          <div className="divide-y rounded-xl border">
            <div className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">Llave Bre-B</p>
                {/* si no cabe en una línea (teléfono angosto), se parte antes de la @ y no a mitad de palabra */}
                <p className="font-medium select-all">{LLAVE.split("@")[0]}<wbr />@{LLAVE.split("@")[1]}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={copy} aria-live="polite">
                {copied ? <><Check aria-hidden />Copiada</> : <><Copy aria-hidden />Copiar</>}
              </Button>
            </div>
            <div className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">PayPal · desde fuera de Colombia</p>
                <p className="font-medium">@{PAYPAL}</p>
              </div>
              {/* enlace con aspecto de botón; cn hace que el borde del contorno gane al transparente de la base */}
              <a href={`https://www.paypal.com/paypalme/${PAYPAL}`} target="_blank" rel="noreferrer" aria-label={`Abrir el PayPal @${PAYPAL} (en otra pestaña)`}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                Abrir<ArrowUpRight aria-hidden />
              </a>
            </div>
          </div>

          <figure className="flex flex-col items-center gap-2">
            {/* el QR necesita fondo blanco para leerse, también en el tema oscuro */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/breb-qr.png" width={487} height={486} loading="lazy" alt={`Código QR de Bre-B para enviar a la llave ${LLAVE}`}
              className="size-60 rounded-xl bg-white" />
            <figcaption className="text-center text-xs text-muted-foreground">O escanea el QR de Bre-B desde la app de tu banco o billetera</figcaption>
          </figure>
        </DialogContent>
      </Dialog>
    </div>
  )
}
