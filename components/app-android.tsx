"use client"

import { useEffect, useState } from "react"
import { ArrowDownToLine, Download, Smartphone, X } from "lucide-react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useToast } from "@/components/toast"
import { APK, ARCHIVO, SIN_APK, VERSION, appVieja } from "@/lib/android"
import { useAppVieja } from "@/lib/use-app-vieja"
import { COLORS_PALETTE } from "@/lib/horario-data"
import { IconTile } from "@/components/ui/icon-tile"
import { cn } from "@/lib/utils"

const NO = "ms.apk.no"
const AYUDA = "Cuando termine de bajar, ábrela y acepta instalarla. Si Android lo pide, permite instalar apps desde tu navegador."

/** Tarjeta para el acceso y la portada en celular. No sale dentro de la app ni en iPhone (SIN_APK). */
export function TarjetaApp({ className }: { className?: string }) {
  const [baja, setBaja] = useState(false)
  const c = (i: number) => ({ background: COLORS_PALETTE[i].bg })
  return (
    <a href={APK} download={ARCHIVO} onClick={() => setBaja(true)}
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
    <a href={APK} download={ARCHIVO} onClick={() => toast(AYUDA)} className={cn("lift flex min-h-15 items-center gap-3 px-4 py-2.5 lg:min-h-10 lg:rounded-lg lg:px-2.5 lg:py-1.5", SIN_APK)}>
      <IconTile Icon={Smartphone} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">App para Android<span className="lg:hidden"> (sincronizada)</span></span>
        <span className="block text-xs text-muted-foreground lg:hidden">Tu misma cuenta con widgets en pantalla de inicio · 1 MB</span>
        <span className="block text-xs text-muted-foreground max-lg:hidden">Sincronizada, con widgets · 1 MB</span>
      </span>
      <Download aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </a>
  )
}

const NOVEDAD = `Versión ${VERSION.nombre} · El día de tus amigos en un widget, y el calendario ya se ve en Google Calendar`

/** Los tres toques para actualizar, a la vista mientras se descarga. */
function Pasos({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [baja, setBaja] = useState(false)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Actualizar la app</DialogTitle>
          <DialogDescription>Tus datos y tus widgets se quedan como están.</DialogDescription>
        </DialogHeader>
        <ol className="space-y-3">
          {["Toca «Descargar» y confirma.", "Cuando termine, toca «Abrir» en el aviso que sale arriba.", "Toca «Actualizar» y listo."].map((t, i) => (
            <li key={t} className="flex gap-3"><span aria-hidden className="num grid size-6 shrink-0 place-items-center rounded-full bg-foreground/10 text-sm font-semibold">{i + 1}</span>{t}</li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">Es normal que el celular te pregunte si confías: pasa con toda app que no viene de Play Store. Si Play Protect ofrece analizarla, acepta.</p>
        <a href={APK} download={ARCHIVO} onClick={() => setBaja(true)} className={cn(buttonVariants({ variant: baja ? "outline" : "default" }), "h-11 w-full")}>
          <Download aria-hidden className="size-4" />{baja ? "Descargar otra vez" : "Descargar · 1 MB"}
        </a>
        <p role="status" className={baja ? "text-center text-sm" : "sr-only"}>{baja && "Descargando… Ábrela cuando termine."}</p>
      </DialogContent>
    </Dialog>
  )
}

/** Arriba en Ajustes, solo dentro de la app y solo si hay una versión más nueva. El punto del botón de la cuenta trae hasta aquí. */
export function ActualizarApp() {
  const [open, setOpen] = useState(false)
  if (!useAppVieja()) return null
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="surface lift flex min-h-15 w-full items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-left">
        <IconTile Icon={ArrowDownToLine} />
        <span className="min-w-0 flex-1"><span className="block font-medium">Actualizar la app</span><span className="block text-xs text-muted-foreground">{NOVEDAD}</span></span>
        <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-brand" />
      </button>
      <Pasos open={open} onClose={() => setOpen(false)} />
    </>
  )
}

const VISTA = "ms.app.vista" // la versión cuya tarjeta ya cerró en Hoy

/** Al final de Hoy, una sola tarjeta: hay una versión nueva (dentro de la app) o existe la app (en el navegador de un Android). Se va al cerrarla. */
export function SugerirApp() {
  const toast = useToast()
  const [show, setShow] = useState<"nueva" | "app" | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => { try {
    if (appVieja()) setShow(localStorage.getItem(VISTA) === VERSION.nombre ? null : "nueva")
    else if (/Android/.test(navigator.userAgent) && document.documentElement.dataset.sinApk === undefined && !localStorage.getItem(NO)) setShow("app")
  } catch {} }, [])
  if (!show) return null
  const nueva = show === "nueva"
  const close = (text: string) => { setShow(null); try { localStorage.setItem(nueva ? VISTA : NO, nueva ? VERSION.nombre : "1") } catch {} toast(text) }
  return (
    <section aria-label={nueva ? "Versión nueva de la app" : "App para Android"} className="surface flex items-center gap-3 rounded-xl border bg-card py-2.5 pl-4 pr-1.5 lg:max-w-xl">
      <p className="min-w-0 flex-1"><span className="block font-medium leading-tight">{nueva ? "Versión nueva" : "App para Android"}</span><span className="mt-0.5 block text-xs text-muted-foreground">{nueva ? "Con el widget de tus amigos" : "Tu horario en widgets"}</span></p>
      <div className="flex shrink-0 items-center">
        {nueva
          ? <Button type="button" size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>Actualizar</Button>
          : <a href={APK} download={ARCHIVO} onClick={() => close(AYUDA)} className={cn(buttonVariants({ size: "sm", variant: "outline" }))}>Descargar</a>}
        <Button type="button" size="icon" variant="ghost" aria-label="Ahora no" title="Ahora no" className="text-muted-foreground" onClick={() => close(nueva ? "Puedes actualizarla cuando quieras en Ajustes." : "Puedes descargarla cuando quieras en Ajustes.")}><X className="size-4" /></Button>
      </div>
      {nueva && <Pasos open={open} onClose={() => setOpen(false)} />}
    </section>
  )
}
