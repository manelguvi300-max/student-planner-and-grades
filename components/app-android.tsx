"use client"

import { useEffect, useState } from "react"
import { Download, Smartphone, X } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { useToast } from "@/components/toast"
import { APK, SIN_APK } from "@/lib/android"
import { COLORS_PALETTE } from "@/lib/horario-data"
import { cn } from "@/lib/utils"

const NO = "ms.apk.no"
const AYUDA = "Cuando termine de bajar, ábrela y acepta instalarla. Si Android lo pide, permite instalar apps desde tu navegador."

/** Tarjeta para el acceso y la portada en celular. No sale dentro de la app ni en iPhone (SIN_APK). */
export function TarjetaApp({ className }: { className?: string }) {
  const [baja, setBaja] = useState(false)
  const c = (i: number) => ({ background: COLORS_PALETTE[i].bg })
  return (
    <a href={APK} download onClick={() => setBaja(true)}
      className={cn("flex min-h-20 items-center gap-3.5 overflow-hidden rounded-xl border border-white/12 bg-[#131318] pl-4 pr-3 text-white transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand", SIN_APK, className)}>
      {/* un celular con tu horario, que se asoma desde abajo */}
      <span aria-hidden className="grid h-16 w-13 shrink-0 animate-rise grid-cols-2 grid-rows-4 gap-1 self-end rounded-t-xl border-2 border-b-0 border-white/25 bg-[#24242c] p-1.5 pb-0">
        <span className="row-span-2 rounded-[4px]" style={c(0)} /><span className="rounded-[4px]" style={c(1)} /><span className="row-span-2 rounded-[4px]" style={c(2)} /><span className="row-span-2 rounded-t-[4px]" style={c(5)} /><span className="rounded-t-[4px]" style={c(6)} />
      </span>
      <span className="min-w-0 flex-1 py-3">
        <span className="block font-semibold leading-tight">{baja ? "Descargando…" : "App Android"}</span>
        <span role="status" className="mt-1 block text-[13px] leading-snug text-white/75">{baja ? AYUDA : "Con widgets"}</span>
      </span>
      {!baja && <span className="flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[oklch(0.19_0_0)] max-[22rem]:w-10 max-[22rem]:px-2.5" style={c(0)}><Download aria-hidden className="size-4 shrink-0" /><span className="max-[22rem]:sr-only">Descargar</span></span>}
    </a>
  )
}

/** Fila de Ajustes. No sale dentro de la app ni en iPhone (SIN_APK). */
export function DescargarApp() {
  const toast = useToast()
  return (
    <a href={APK} download onClick={() => toast(AYUDA)} className={cn("lift flex min-h-15 items-center gap-3 px-4 py-2.5", SIN_APK)}>
      <Smartphone aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">App para Android</span>
        <span className="block text-xs text-muted-foreground">Con widgets · 0,8 MB</span>
      </span>
      <Download aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </a>
  )
}

/** Al final de Hoy, solo en el navegador de un Android y hasta que se descargue o se cierre. */
export function SugerirApp() {
  const toast = useToast()
  const [show, setShow] = useState(false)
  useEffect(() => { try { setShow(/Android/.test(navigator.userAgent) && document.documentElement.dataset.sinApk === undefined && !localStorage.getItem(NO)) } catch {} }, [])
  if (!show) return null
  const close = (text: string) => { setShow(false); try { localStorage.setItem(NO, "1") } catch {} toast(text) }
  return (
    <section aria-label="App para Android" className="surface flex items-center gap-3 rounded-xl border bg-card py-2.5 pl-4 pr-1.5 lg:max-w-xl">
      <p className="min-w-0 flex-1"><span className="block font-medium leading-tight">App para Android</span><span className="mt-0.5 block text-xs text-muted-foreground">Tu horario en widgets</span></p>
      <div className="flex shrink-0 items-center">
        <a href={APK} download onClick={() => close(AYUDA)} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>Descargar</a>
        <Button type="button" size="icon" variant="ghost" aria-label="Ahora no" title="Ahora no" className="text-muted-foreground" onClick={() => close("Puedes descargarla cuando quieras en Ajustes.")}><X className="size-4" /></Button>
      </div>
    </section>
  )
}
