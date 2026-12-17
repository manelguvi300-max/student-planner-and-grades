"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Camera, Check, CircleAlert, ImagePlus, Plus, RotateCw, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ClockField } from "@/components/ui/clock-field"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SwitchRow } from "@/components/ui/switch"
import { DAYS, DAY_SHORT } from "@/lib/horario-data"
import type { PCourse, PGroup, PSession } from "@/lib/schedule-planner"
import type { Crop, Shot, usePhotos } from "@/lib/use-photos"
import { cn } from "@/lib/utils"

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
export const PHOTOS = "image/*,.heic,.heif"

/* ───────────── Leer las fotos ───────────── */

const STATE: Record<Shot["state"], { text: string; ink: string }> = {
  espera: { text: "En espera", ink: "text-muted-foreground" },
  leyendo: { text: "Leyendo…", ink: "text-muted-foreground" },
  leida: { text: "Buscando horarios…", ink: "text-muted-foreground" },
  bien: { text: "Se leyó bien", ink: "text-success" },
  floja: { text: "La letra salió pequeña o borrosa. Repítela más de cerca, por partes.", ink: "text-warning" },
  nada: { text: "No encontré horarios nuevos aquí.", ink: "text-warning" },
  imagen: { text: "No se puede abrir este formato. Súbela como JPG o toma un pantallazo.", ink: "text-destructive" },
  red: { text: "Falta conexión para bajar el lector.", ink: "text-destructive" },
  error: { text: "No se pudo leer.", ink: "text-destructive" },
}

/** Tus fotos, cómo va la lectura de cada una y cuántas materias salieron. */
export function LeerFotos({ photos, onPick, onDone, onCancel }: { photos: ReturnType<typeof usePhotos>; onPick: (f: FileList | null) => void; onDone: () => void; onCancel: () => void }) {
  const { shots, courses, busy, getting } = photos
  const at = shots.findIndex((s) => s.state === "leyendo"), weak = shots.some((s) => s.state === "floja" || s.state === "nada")
  const broken = shots.length > 0 && shots.every((s) => ["red", "error", "imagen"].includes(s.state))
  const pick = (camera: boolean, cls: string) => (
    <label className={cn("lift flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-input bg-card px-4 font-medium whitespace-nowrap focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring", cls)}>
      {camera ? <Camera aria-hidden className="size-4" /> : <ImagePlus aria-hidden className="size-4" />}{camera ? "Tomar otra" : "Agregar fotos"}
      <input type="file" accept={PHOTOS} multiple={!camera} {...(camera ? { capture: "environment" as const } : {})} className="sr-only" onChange={(e) => { onPick(e.target.files); e.target.value = "" }} />
    </label>
  )
  return (
    <div className="animate-rise max-w-xl space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-balance">{busy ? `Leyendo ${shots.length === 1 ? "tu foto" : `la foto ${Math.max(0, at) + 1} de ${shots.length}`}` : courses.length ? `Encontré ${plural(courses.length, "materia", "materias")}` : broken ? "No se pudo leer" : "No encontré materias con horario"}</h3>
        <p aria-live="polite" className="mt-1 text-sm text-pretty text-muted-foreground">
          {getting ? "Preparando el lector. Solo pasa la primera vez (unos 9 MB)."
            : busy ? "Se leen en tu dispositivo. Puedes ir agregando más mientras tanto."
            : courses.length ? "Si falta una parte de la oferta, agrega más fotos. Lo que no se vea claro te lo pregunto después."
            : broken ? "Mira abajo qué pasó con cada foto."
            : "Prueba con fotos donde se vean los nombres de las columnas, o con un pantallazo de la oferta."}
        </p>
      </div>

      <ul className="rows">
        {shots.map((s, i) => {
          const failed = s.state === "red" || s.state === "error", st = STATE[s.state], quiet = st.ink === "text-muted-foreground"
          return (
            <li key={s.id} className="flex items-center gap-3 p-3">
              {s.thumb
                // eslint-disable-next-line @next/next/no-img-element -- miniatura hecha aquí mismo (blob:)
                ? <img src={s.thumb} alt="" className="size-14 shrink-0 rounded-lg border object-cover" />
                : <span aria-hidden className="size-14 shrink-0 rounded-lg border bg-muted" />}
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Foto {i + 1}</span>
                <span className={cn("block text-sm text-pretty", st.ink)}>
                  {!quiet && (s.state === "bien" ? <Check aria-hidden className="mr-1 inline size-4 align-[-3px]" /> : <CircleAlert aria-hidden className="mr-1 inline size-4 align-[-3px]" />)}
                  {st.text}{s.state === "leyendo" && <span className="tabular-nums"> {Math.round(s.done * 100)} %</span>}
                </span>
                {s.state === "leyendo" && <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted"><span className="block h-full origin-left rounded-full bg-foreground/60 transition-transform duration-300" style={{ transform: `scaleX(${s.done})` }} /></span>}
              </span>
              {failed && <Button type="button" variant="ghost" size="icon" onClick={() => photos.retry(s.id)} aria-label={`Volver a leer la foto ${i + 1}`} title="Volver a leer" className="shrink-0 pointer-coarse:size-11"><RotateCw /></Button>}
              <Button type="button" variant="ghost" size="icon" onClick={() => photos.remove(s.id)} aria-label={`Quitar la foto ${i + 1}`} title="Quitar" className="shrink-0 text-muted-foreground pointer-coarse:size-11"><X /></Button>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap gap-2">{pick(false, "flex-1")}{pick(true, "flex-1 pointer-fine:hidden")}</div>
      {weak && !busy && <Tips />}

      <div className="sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-20 md:static">
        <Button onClick={onDone} disabled={busy || !courses.length} className="h-14 w-full rounded-xl text-base max-md:float disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100">Elegir mis materias <ArrowRight className="size-5" /></Button>
      </div>
      <button type="button" onClick={onCancel} className="flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft aria-hidden className="size-4" /> Cancelar</button>
    </div>
  )
}

/** Lo que más ayuda a que una foto se lea bien. */
export function Tips() {
  return (
    <div className="text-sm text-muted-foreground">
      <p className="font-medium text-foreground">Para que las fotos se lean bien</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-foreground/30">
        <li>Un pantallazo siempre se lee mejor que una foto.</li>
        <li>En la primera, que se vean los nombres de las columnas.</li>
        <li>Si la letra es pequeña, acércate y toma la hoja por partes.</li>
      </ul>
    </div>
  )
}

/* ───────────── Corregir un grupo ───────────── */

/** Qué se corrige: un grupo que ya está; uno nuevo de una materia (sin g), o una materia que no se leyó (sin nada). */
export type Fix = { code?: string; g?: string }
type Row = { id: number; days: number[]; s: number; e: number; room?: string }
let rowId = 0
/** Los días con la misma hora van en una sola línea: agregar el que faltó es tocar una letra. */
const toRows = (ses: PSession[]) => ses.reduce<Row[]>((rows, x) => {
  const r = rows.find((r) => r.s === x.s && r.e === x.e && r.room === x.room)
  if (r) r.days.push(x.d); else rows.push({ id: rowId++, days: [x.d], s: x.s, e: x.e, room: x.room })
  return rows
}, [])

/** Corrige grupos uno tras otro, con el pedazo de la foto a la vista. */
export function Corregir({ queue, courses, crops, timeLabel, onChange, onClose }: {
  queue: Fix[] | null; courses: PCourse[]; crops: Record<string, Crop>; timeLabel: (m: number) => string
  onChange: (courses: PCourse[], code: string) => void; onClose: () => void
}) {
  const [at, setAt] = useState(0), [dirty, setDirty] = useState(false)
  const [list, setList] = useState(queue) // al cerrarse sigue con la última, para que la hoja no se vacíe mientras sale
  if (queue && list !== queue) { setList(queue); setAt(0); setDirty(false) }
  const fix = list?.[at], course = courses.find((c) => c.code === fix?.code), group = course?.groups.find((g) => g.g === fix?.g)
  const next = () => { setDirty(false); if (queue && at + 1 < queue.length) setAt(at + 1); else onClose() }

  function save(name: string, g: PGroup) {
    const same = course ?? courses.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (!same) return onChange([...courses, { code: name, name, groups: [g] }], name)
    // una materia «nueva» que ya estaba: se le suma el grupo, con un número libre si ese ya existe
    const free = (l: string): string => (!course && same.groups.some((x) => x.g === l) ? free(`${l}+`) : l)
    onChange(courses.map((c) => (c !== same ? c : { ...c, name, groups: group ? c.groups.map((x) => (x === group ? g : x)) : [...c.groups, { ...g, g: free(g.g) }] })), same.code)
  }
  function drop() {
    if (!course || !group) return
    onChange(course.groups.length > 1 ? courses.map((c) => (c !== course ? c : { ...c, groups: c.groups.filter((x) => x !== group) })) : courses.filter((c) => c !== course), course.code)
    next()
  }
  return (
    <Dialog open={!!queue} dirty={dirty} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-4 sm:max-h-[calc(100dvh-3rem)] sm:max-w-lg sm:overflow-y-auto">
        {fix && <Editor key={`${fix.code}|${fix.g}|${at}`} course={course} group={group} crop={group?.src && crops[group.src[0]]} step={list!.length > 1 ? `${at + 1} de ${list!.length}` : ""}
          taken={(course?.groups ?? []).filter((g) => g !== group).map((g) => g.g)} timeLabel={timeLabel} onDirty={setDirty} onSave={(n, g) => { save(n, g); next() }} onDrop={group ? drop : undefined} />}
      </DialogContent>
    </Dialog>
  )
}

function Editor({ course: c0, group: g0, crop, step, taken, timeLabel, onDirty, onSave, onDrop }: {
  course?: PCourse; group?: PGroup; crop?: Crop; step: string; taken: string[]; timeLabel: (m: number) => string
  onDirty: (d: boolean) => void; onSave: (name: string, g: PGroup) => void; onDrop?: () => void
}) {
  const [{ course, group }] = useState({ course: c0, group: g0 }) // como estaban al abrir: al guardar cambian mientras la hoja sale
  const [name, setName] = useState(course?.name ?? ""), [g, setG] = useState(() => group?.g ?? String(taken.length + 1))
  const [rows, setRows] = useState<Row[]>(() => (group?.ses.length ? toRows(group.ses) : [{ id: rowId++, days: [], s: 420, e: 540 }]))
  const [virtual, setVirtual] = useState(!!group?.virtual && !group.ses.length)
  const [error, setError] = useState(""), [changed, setChanged] = useState(false)
  const edit = <T,>(set: (v: T) => void) => (v: T) => { setChanged(true); onDirty(true); setError(""); set(v) }
  const setRow = (id: number, p: Partial<Row>) => edit(setRows)(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))

  function done() {
    const used = rows.filter((r) => r.days.length), label = g.trim()
    if (!name.trim()) return setError("Escribe el nombre de la materia.")
    if (!label) return setError("Escribe el grupo.")
    if (taken.includes(label)) return setError(`Ya hay un grupo ${label} en esta materia.`)
    if (!virtual && !used.length) return setError("Marca al menos un día, o indica que no tiene horario fijo.")
    if (!virtual && used.some((r) => r.e <= r.s)) return setError("Una clase termina antes de empezar. Revisa las horas.")
    const { check: _, ...rest } = group ?? { g: label, ses: [] }
    onSave(name.trim(), { ...rest, g: label, virtual: virtual || undefined, ses: virtual ? [] : used.flatMap((r) => r.days.map((d): PSession => ({ d, s: r.s, e: r.e, ...(r.room ? { room: r.room } : {}) }))).sort((a, b) => a.d - b.d || a.s - b.s) })
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8">{course ? (group ? course.name : `Otro grupo de ${course.name}`) : "Agregar una materia"}</DialogTitle>
        <DialogDescription>{step && <span className="font-medium text-foreground tabular-nums">{step}. </span>}{crop ? "Compara con la foto y corrige lo que haga falta." : group?.check ? "Este grupo no se leyó con claridad. Compáralo con la oferta." : "Como aparece en la oferta de tu universidad."}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {crop && group?.src && <Recorte crop={crop} src={group.src} />}
        <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-3">
          <div className="space-y-1"><Label htmlFor="fix-name" className="text-sm font-normal text-muted-foreground">Materia</Label><Input id="fix-name" value={name} onChange={(e) => edit(setName)(e.target.value)} maxLength={120} /></div>
          <div className="space-y-1"><Label htmlFor="fix-group" className="text-sm font-normal text-muted-foreground">Grupo</Label><Input id="fix-group" value={g} onChange={(e) => edit(setG)(e.target.value)} maxLength={24} /></div>
        </div>

        {!virtual && (
          <div className="space-y-4">
            {rows.map((r, i) => (
              <div key={r.id} className="space-y-2" role="group" aria-label={rows.length > 1 ? `Horario ${i + 1}` : "Horario"}>
                <div className="flex gap-1">
                  <div className="grid min-w-0 flex-1 grid-cols-6 gap-1">
                    {DAYS.slice(0, 6).map((d, n) => {
                      const on = r.days.includes(n)
                      return (
                        <button key={d} type="button" aria-pressed={on} aria-label={d} title={d} onClick={() => setRow(r.id, { days: on ? r.days.filter((x) => x !== n) : [...r.days, n].sort() })}
                          className={cn("grid h-11 touch-manipulation place-items-center rounded-md border text-sm font-semibold transition-colors", on ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>{DAY_SHORT[n]}</button>
                      )
                    })}
                  </div>
                  {rows.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => edit(setRows)(rows.filter((x) => x.id !== r.id))} aria-label={`Quitar el horario ${i + 1}`} title="Quitar" className="size-11 shrink-0 text-muted-foreground"><X /></Button>}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {/* al mover el inicio, el fin se mueve igual: la clase dura lo mismo */}
                  <ClockField boxed aria-label="Empieza" value={r.s} label={timeLabel} onChange={(s) => { const e = s + Math.max(30, r.e - r.s); setRow(r.id, { s, e: e < 1440 ? e : r.e }) }} />
                  <ClockField boxed aria-label="Termina" value={r.e} label={timeLabel} onChange={(e) => setRow(r.id, { e })} />
                </div>
              </div>
            ))}
            <button type="button" onClick={() => edit(setRows)([...rows, { id: rowId++, days: [], s: rows.at(-1)?.s ?? 420, e: rows.at(-1)?.e ?? 540 }])} className="-my-2 flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand underline-offset-4 hover:underline"><Plus aria-hidden className="size-4" /> Otro día a otra hora</button>
          </div>
        )}
        <SwitchRow title="Sin horario fijo" note="Virtual o por acordar" checked={virtual} onChange={edit(setVirtual)} className="min-h-11" />
      </div>
      {error && <p role="alert" className="flex items-start gap-2 text-destructive"><CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{error}</p>}
      <div className="sheet-actions flex gap-2 sm:-mb-4 sm:rounded-b-xl">
        {onDrop && <Button type="button" variant="ghost" onClick={onDrop} className="h-12 rounded-xl text-muted-foreground"><Trash2 aria-hidden className="size-4" /> Quitar</Button>}
        <Button type="button" onClick={done} className="h-12 flex-1 rounded-xl text-base">{group && !changed ? "Está bien" : "Guardar"}</Button>
      </div>
    </>
  )
}

/** El pedazo de la foto donde está el grupo, con los títulos de la tabla encima. Empieza en sus horas y se desliza a los lados. */
function Recorte({ crop, src: [, y0, y1, x, head] }: { crop: Crop; src: NonNullable<PGroup["src"]> }) {
  const box = useRef<HTMLDivElement>(null)
  const k = 0.62, w = crop.w * k, h = crop.h * k // en la hoja derecha una letra mide unos 22 px
  useEffect(() => { const el = box.current; if (el && x !== undefined) el.scrollLeft = x * w - el.clientWidth * 0.12 }, [x, w])
  const strip = (a: number, b: number): React.CSSProperties => ({ width: w, height: b - a, backgroundImage: `url(${crop.url})`, backgroundSize: `${w}px ${h}px`, backgroundPosition: `0 ${-a}px` })
  const top = Math.max(0, y0 * h - 22), end = Math.min(h, y1 * h + 22) // un poco de las filas vecinas, para ubicarse
  return (
    <div ref={box} tabIndex={0} role="img" aria-label="Pedazo de tu foto con este grupo. Se desliza a los lados." className="max-h-56 overflow-auto overscroll-x-contain rounded-lg border bg-white [scrollbar-width:thin]">
      {head && head[1] * h <= top + 1 && <div className="sticky top-0 z-10 border-b-2 border-neutral-800" style={strip(Math.max(0, head[0] * h), head[1] * h)} />}
      <div className="relative" style={strip(top, end)}>
        {/* lo vecino, apagado: la fila que importa es la del medio */}
        <span className="absolute inset-x-0 top-0 bg-white/60" style={{ height: y0 * h - top }} />
        <span className="absolute inset-x-0 bottom-0 bg-white/60" style={{ height: end - y1 * h }} />
      </div>
    </div>
  )
}
