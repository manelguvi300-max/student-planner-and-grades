"use client"

import { useState, type ReactNode } from "react"
import { ArrowUpRight, Check, ChevronRight, Coffee, Copy, QrCode } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

// Formas de apoyar al autor. public/breb-qr.png es el QR que da su banco para la llave Bre-B, recortado y en blanco y negro.
const NEQUI = "3243496288"
const LLAVE = "manuelguvi500@gmail.com"
const PAYPAL = "ManuGV18" // sirve también desde fuera de Colombia

/** Una forma de apoyar: qué es, el dato y su botón (copiar o abrir); debajo, una línea corta de para quién sirve. */
function Option({ label, value, note, children }: { label: string; value: ReactNode; note: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="flex items-center gap-3 rounded-xl border p-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="font-medium select-all">{value}</p>
        </div>
        {children}
      </div>
      <p className="mt-2 flex min-h-8 flex-wrap items-center gap-x-1 px-1 text-xs text-muted-foreground">{note}</p>
    </>
  )
}

/**
 * «Invítame un café»: apoyo voluntario al autor. Una fila discreta en la zona de la cuenta (Ajustes) que abre una hoja.
 * En la hoja se ve una sola forma de apoyar a la vez (Nequi, Bre-B o PayPal) para no abrumar con opciones.
 * No aparece en ninguna otra parte ni se recuerda sola: quien quiera, la busca.
 */
export function InvitameCafe() {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const [qr, setQr] = useState(false) // el QR de Bre-B, solo si lo piden: así las tres pestañas miden lo mismo

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(text)
      setTimeout(() => setCopied((c) => (c === text ? null : c)), 2000)
    } catch { /* sin portapapeles: el dato sigue a la vista para copiarlo a mano */ }
  }
  const copyButton = (text: string) => (
    <Button type="button" variant="outline" size="sm" onClick={() => copy(text)} aria-live="polite">
      {copied === text ? <><Check aria-hidden />Copiado</> : <><Copy aria-hidden />Copiar</>}
    </Button>
  )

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

          {/* una sola forma a la vez; Nequi primero, que es la más conocida en Colombia */}
          <Tabs defaultValue="nequi">
            <TabsList className="w-full" aria-label="Cómo apoyar">
              <TabsTrigger value="nequi">Nequi</TabsTrigger>
              <TabsTrigger value="breb">Bre-B</TabsTrigger>
              <TabsTrigger value="paypal">PayPal</TabsTrigger>
            </TabsList>

            <TabsContent value="nequi" className="animate-fade-in">
              <Option label="Número Nequi" value={<span className="num">{NEQUI.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")}</span>}
                note="Envíalo desde la app de Nequi">
                {copyButton(NEQUI)}
              </Option>
            </TabsContent>

            <TabsContent value="breb" className="animate-fade-in">
              {/* si no cabe en una línea (teléfono angosto), se parte antes de la @ y no a mitad de palabra */}
              <Option label="Llave Bre-B" value={<>{LLAVE.split("@")[0]}<wbr />@{LLAVE.split("@")[1]}</>}
                note={<>Desde cualquier banco o billetera ·
                  <button type="button" onClick={() => setQr((v) => !v)} aria-expanded={qr} aria-controls="cafe-qr"
                    className="tap inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
                    <QrCode aria-hidden className="size-3.5" />{qr ? "Ocultar código QR" : "Ver código QR"}
                  </button></>}>
                {copyButton(LLAVE)}
              </Option>
              {qr && <figure id="cafe-qr" className="mt-2 flex animate-fade-in flex-col items-center gap-2">
                {/* el QR necesita fondo blanco para leerse, también en el tema oscuro */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/breb-qr.png" width={487} height={486} alt={`Código QR de Bre-B para enviar a la llave ${LLAVE}`}
                  className="size-60 rounded-xl bg-white" />
                <figcaption className="text-center text-xs text-muted-foreground">Escanéalo desde la app de tu banco o billetera</figcaption>
              </figure>}
            </TabsContent>

            <TabsContent value="paypal" className="animate-fade-in">
              <Option label="PayPal" value={`@${PAYPAL}`} note="Para apoyar desde fuera de Colombia">
                {/* enlace con aspecto de botón; cn hace que el borde del contorno gane al transparente de la base */}
                <a href={`https://www.paypal.com/paypalme/${PAYPAL}`} target="_blank" rel="noreferrer" aria-label={`Abrir el PayPal @${PAYPAL} (en otra pestaña)`}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
                  Abrir<ArrowUpRight aria-hidden />
                </a>
              </Option>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>
    </div>
  )
}
