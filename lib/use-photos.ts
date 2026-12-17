"use client"

import { useEffect, useRef, useState } from "react"
import { pictureOf, pixelsOf } from "@/lib/ocr"
import type { OcrAnswer, OcrAsk } from "@/lib/ocr.worker"
import type { PhotoPage } from "@/lib/photo-table"
import type { PCourse } from "@/lib/schedule-planner"

/** Una foto de la oferta y cómo va su lectura. */
export type Shot = {
  id: string
  name: string
  thumb?: string
  /** «floja»: se leyó, pero la letra salió pequeña o borrosa; «nada»: no se encontró una tabla de horarios */
  state: "espera" | "leyendo" | "leida" | "bien" | "floja" | "nada" | "imagen" | "red" | "error"
  done: number
}
/** La hoja ya derecha, para mostrar el pedazo de cada grupo al corregir. */
export type Crop = { url: string; w: number; h: number }
export type Source = Blob | (() => Promise<HTMLCanvasElement>) // una foto, o una página de un PDF escaneado

const CLEAR = 0.94 // confianza media con la que una foto se lee bien (medida con ofertas de varias universidades)

/** Abre la imagen en la pantalla: las páginas de un PDF, y las fotos que el worker no pudo abrir. */
async function pixels(src: Source) {
  if (!(src instanceof Blob)) { const c = await src(); return pixelsOf(c, c.width, c.height) }
  const el = new Image(), url = (el.src = URL.createObjectURL(src))
  try { await el.decode(); return await pixelsOf(el, el.naturalWidth, el.naturalHeight) } catch { throw new Error("imagen") } finally { URL.revokeObjectURL(url) }
}

/**
 * Lee fotos de la oferta, una por una, en un worker. Las hojas leídas se guardan aquí y el worker se cierra al terminar:
 * el lector ocupa cientos de MB y en un teléfono sencillo no puede quedarse abierto.
 */
export function usePhotos() {
  const [shots, setShots] = useState<Shot[]>([])
  const [getting, setGetting] = useState(false)
  const [courses, setCourses] = useState<PCourse[]>([])
  const [crops, setCrops] = useState<Record<string, Crop>>({})
  const list = useRef<Shot[]>([]), pages = useRef(new Map<string, { page: PhotoPage; q: number }>()), queue = useRef<{ id: string; src: Source }[]>([]), sources = useRef(new Map<string, Source>())
  const worker = useRef<Worker | null>(null), running = useRef(false), urls = useRef<string[]>([]), gone = useRef(false), parse = useRef(0), stop = useRef(() => {})

  useEffect(() => {
    gone.current = false
    return () => { gone.current = true; worker.current?.terminate(); worker.current = null; urls.current.forEach((u) => URL.revokeObjectURL(u)) }
  }, [])

  const link = (b?: Blob | null) => { if (!b) return; const u = URL.createObjectURL(b); urls.current.push(u); return u }
  const put = (next: Shot[]) => { list.current = next; if (!gone.current) setShots(next) }
  const patch = (id: string, p: Partial<Shot>) => put(list.current.map((s) => (s.id === id ? { ...s, ...p } : s)))

  function ask(msg: OcrAsk, move: Transferable[] = [], onDone?: (n: number) => void, onThumb?: (b: Blob | null) => void): Promise<OcrAnswer> {
    return new Promise((ok) => {
      const w = (worker.current ??= new Worker(new URL("./ocr.worker.ts", import.meta.url)))
      stop.current = () => { w.terminate(); if (worker.current === w) worker.current = null; ok({ error: "otro" }) }
      w.onerror = (e) => { e.preventDefault(); stop.current() } // p. ej. sin memoria: la próxima empieza de cero
      w.onmessage = ({ data }: MessageEvent<OcrAnswer>) => {
        if ("done" in data) { setGetting(false); onDone?.(data.done) } else if ("thumb" in data) onThumb?.(data.thumb); else if ("getting" in data) setGetting(true); else { setGetting(false); ok(data) }
      }
      w.postMessage(msg, move)
    })
  }

  async function run() {
    if (running.current) return
    running.current = true
    for (let next = queue.current.shift(); next && !gone.current; next = queue.current.shift()) {
      const { id, src } = next
      patch(id, { state: "leyendo", done: 0 })
      try {
        const done = (n: number) => patch(id, { done: n }), thumb = (b: Blob | null) => patch(id, { thumb: link(b) })
        let r: OcrAnswer = src instanceof Blob ? await ask({ read: src, id }, [], done, thumb) : { error: "abrir" }
        if ("error" in r && r.error === "abrir") {
          const p = await pixels(src)
          thumb(p.thumb)
          r = await ask({ read: p.img, id }, [p.img.data.buffer as ArrayBuffer], done)
        }
        if (!list.current.some((s) => s.id === id)) continue // se quitó mientras se leía
        if (!("page" in r)) { patch(id, { state: "error" in r && r.error === "red" ? "red" : "error" }); continue }
        pages.current.set(id, r)
        sources.current.delete(id)
        patch(id, { state: "leida", done: 1 })
        const { sheet } = r.page, url = link(r.picture ?? (sheet && await pictureOf(sheet)))
        if (sheet && url) setCrops((p) => ({ ...p, [id]: { url, w: sheet.w, h: sheet.h } }))
      } catch (e) { patch(id, { state: e instanceof Error && e.message === "imagen" ? "imagen" : "error" }) }
    }
    await understand()
    running.current = false
    if (queue.current.length) return run()
    worker.current?.terminate()
    worker.current = null
  }

  /** Todas las fotos juntas → materias (una tabla puede seguir de una foto a otra). */
  async function understand() {
    const n = ++parse.current, read = list.current.flatMap((s) => { const p = pages.current.get(s.id); return p ? [p] : [] })
    const r: OcrAnswer = read.length ? await ask({ parse: read.map((p) => p.page) }) : { courses: [] }
    if (n !== parse.current || gone.current) return
    if (read.some((p) => !pages.current.has(p.page.id))) return understand() // se quitó una mientras tanto
    const found = "courses" in r ? r.courses : [], used = new Set(found.flatMap((c) => c.groups.map((g) => g.src?.[0])))
    for (const { page, q } of read) patch(page.id, { state: !used.has(page.id) ? "nada" : q < CLEAR ? "floja" : "bien" })
    setCourses(found)
  }

  return {
    shots, courses, crops, getting,
    busy: shots.some((s) => s.state === "espera" || s.state === "leyendo" || s.state === "leida"),
    add(files: { name: string; src: Source }[]) {
      const fresh = files.map((f) => ({ ...f, id: crypto.randomUUID().slice(0, 8) }))
      put([...list.current, ...fresh.map(({ id, name }): Shot => ({ id, name, state: "espera", done: 0 }))])
      for (const f of fresh) sources.current.set(f.id, f.src)
      queue.current.push(...fresh)
      void run()
    },
    retry(id: string) {
      patch(id, { state: "espera", done: 0 })
      queue.current.push({ id, src: sources.current.get(id)! })
      void run()
    },
    remove(id: string) {
      const reading = list.current.find((s) => s.id === id)?.state === "leyendo"
      put(list.current.filter((s) => s.id !== id))
      if (reading) stop.current()
      queue.current = queue.current.filter((x) => x.id !== id)
      pages.current.delete(id)
      sources.current.delete(id)
      if (!running.current) void run()
    },
    reset() { put([]); queue.current = []; pages.current.clear(); sources.current.clear(); setCourses([]); stop.current() },
  }
}
