"use client"

import { useId, useMemo, useRef, useState } from "react"
import { Plus, Trash2, TriangleAlert, Home, UserRound, Clock, Search, Check, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { TimeSelect } from "@/components/ui/time-select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { useToast } from "@/components/toast"
import { useSheetBack } from "@/lib/use-sheet-back"
import {
  DAYS, DAY_SHORT, getSubject, teachersOf, subjectVars,
  type ClassSession, type ColorSwatch, type Subject, type Teacher,
} from "@/lib/horario-data"
import { ColorPicker, pickDefaultColor } from "./materias-tab"

const DURATIONS = [60, 90, 120, 180]
const durLabel = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`)

/** null = cerrado; con `cls` se edita esa clase; sin `cls` se crea una nueva en ese día/hora. */
export type ClassDialogState = { cls?: ClassSession; day: number; startMin: number; subjectId?: string }

type Props = {
  state: ClassDialogState | null
  onClose: () => void
  teachers: Teacher[]
  subjects: Subject[]
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>
  classes: ClassSession[]
  setClasses: React.Dispatch<React.SetStateAction<ClassSession[]>>
  timeLabel: (min: number) => string
}

export function ClaseDialog({ state, onClose, ...rest }: Props) {
  useSheetBack(state !== null, onClose)
  return (
    <Dialog open={state !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-[460px]">
        {state && <ClaseForm key={state.cls?.id ?? `new-${state.day}-${state.startMin}-${state.subjectId ?? ""}`} state={state} onClose={onClose} {...rest} />}
      </DialogContent>
    </Dialog>
  )
}

function ClaseForm({ state, onClose, teachers: directory, subjects, setSubjects, classes, setClasses, timeLabel }: Omit<Props, "state"> & { state: ClassDialogState }) {
  const editing = state.cls
  const toast = useToast()
  const initialDur = editing ? editing.endTime - editing.startTime : 120

  // sin materia elegida de entrada: así no se guarda una clase en la materia equivocada por descuido
  const [subjectId, setSubjectId] = useState(editing?.subjectId ?? state.subjectId ?? "")
  const [days, setDays] = useState<number[]>([editing?.day ?? state.day])
  const [start, setStart] = useState(editing?.startTime ?? state.startMin)
  const [dur, setDur] = useState(initialDur)
  const [customEnd, setCustomEnd] = useState(!DURATIONS.includes(initialDur))
  const [group, setGroup] = useState(editing?.group ?? "")
  const [room, setRoom] = useState(editing?.room ?? "")
  const [perDay, setPerDay] = useState(false)
  const [rooms, setRooms] = useState<Record<number, string>>({})
  const [teacherId, setTeacherId] = useState<string | undefined>(() => {
    if (editing) return editing.teacherId
    const s = getSubject(subjects, state.subjectId ?? "")
    const t = s ? teachersOf(s, directory) : []
    return t.length === 1 ? t[0].id : undefined // un solo profesor → ya queda asignado
  })
  const [creating, setCreating] = useState(subjects.length === 0)
  const [newName, setNewName] = useState("")
  const [newColor, setNewColor] = useState<ColorSwatch>(() => pickDefaultColor(subjects))
  // Materia: un campo normal donde se escribe; la lista aparece debajo mientras se busca
  const [listOpen, setListOpen] = useState(!editing && !state.subjectId && subjects.length > 0)
  const [query, setQuery] = useState("")
  const uid = useId()
  const fieldRef = useRef<HTMLInputElement>(null)

  const subject = getSubject(subjects, subjectId)
  const teachers = subject ? teachersOf(subject, directory) : []
  const teacher = teachers.find((t) => t.id === teacherId)
  const end = start + dur
  const timeOk = dur > 0 && end <= 24 * 60 - 1
  const canSave = !!subject && days.length > 0 && timeOk

  // choques con otras clases en los días elegidos (aviso, no bloquea)
  const clashes = useMemo(() => {
    if (!timeOk) return []
    return classes
      .filter((c) => c.id !== editing?.id && days.includes(c.day) && c.startTime < end && c.endTime > start)
      .map((c) => ({ c, name: getSubject(subjects, c.subjectId)?.name ?? "Otra clase" }))
  }, [classes, days, start, end, timeOk, editing?.id, subjects])

  const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  const matches = subjects.filter((s) => norm(s.name).includes(norm(query.trim())))
  function choose(id: string) { pickSubject(id); setListOpen(false); setQuery("") }
  function startCreate() { setNewName(query.trim()); setCreating(true); setListOpen(false) }

  function pickSubject(id: string) {
    setSubjectId(id)
    const s = getSubject(subjects, id)
    const t = s ? teachersOf(s, directory) : []
    setTeacherId(t.length === 1 ? t[0].id : undefined) // un solo profesor → ya queda asignado
  }

  function toggleDay(d: number) {
    if (editing) return setDays([d])
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)))
  }

  function createSubject() {
    const name = newName.trim()
    if (!name) return
    const id = crypto.randomUUID()
    setSubjects((prev) => [...prev, { id, name, bg: newColor.bg, border: newColor.border }])
    setSubjectId(id)
    setTeacherId(undefined)
    setCreating(false)
    setNewName("")
    setQuery("")
  }

  function save() {
    if (!canSave) return
    const roomFor = (d: number) => (perDay ? rooms[d] ?? "" : room).trim()
    const common = { subjectId, startTime: start, endTime: end, group: group.trim(), teacherId: teacher?.id }
    if (editing) {
      setClasses((prev) => prev.map((c) => (c.id === editing.id ? { ...c, ...common, day: days[0], room: roomFor(days[0]) } : c)))
    } else {
      setClasses((prev) => [...prev, ...days.map((day) => ({ id: crypto.randomUUID(), day, room: roomFor(day), ...common }))])
    }
    onClose()
  }

  const section = (label: string, icon: React.ReactNode, children: React.ReactNode) => (
    <fieldset className="min-w-0">
      <legend className="mb-2 flex items-center gap-1.5 font-semibold">{icon}{label}</legend>
      {children}
    </fieldset>
  )

  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }} className="contents">
      <DialogHeader className="space-y-1">
        <DialogTitle>{editing ? "Editar clase" : "Nueva clase"}</DialogTitle>
        <DialogDescription>{editing ? "Cambia lo que necesites y guarda." : "Elige la materia, los días y la hora. Puedes crear varias a la vez."}</DialogDescription>
      </DialogHeader>

      {/* Vista previa en vivo */}
      <div aria-hidden className="subject-fill rounded-lg border p-3" style={subjectVars(subject)}>
        <p className="truncate font-semibold">{subject?.name ?? "Elige una materia"}</p>
        <p className="text-sm tabular-nums opacity-80">
          {days.length ? days.map((d) => DAY_SHORT[d]).join(" · ") : "Sin día"} · {timeOk ? `${timeLabel(start)} – ${timeLabel(end)}` : "Hora inválida"}
        </p>
        {(room.trim() || group.trim() || teacher) && (
          <p className="truncate text-sm opacity-80">{[!perDay && room.trim(), group.trim() && `Grupo ${group.trim()}`, teacher?.name].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      {/* Materia: se escribe en el campo y se elige de la lista (o se crea) */}
      {section("Materia", null, (
        <div className="space-y-2">
          {!creating && (
            <div className="relative">
              {subject && !listOpen
                ? <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 rounded-full" style={{ backgroundColor: subject.bg, boxShadow: `0 0 0 1.5px ${subject.border}` }} />
                : <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
              <Input ref={fieldRef} role="combobox" aria-expanded={listOpen} aria-controls={`${uid}-list`} aria-autocomplete="list" aria-label="Materia"
                value={listOpen ? query : subject?.name ?? ""}
                placeholder={subject ? subject.name : "Escribe para buscar o crear"}
                onFocus={() => setListOpen(true)}
                onClick={() => setListOpen(true)}
                onChange={(e) => { setQuery(e.target.value); setListOpen(true) }}
                onBlur={() => { if (subject) { setListOpen(false); setQuery("") } }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); if (matches[0]) choose(matches[0].id); else if (query.trim()) startCreate() }
                  else if (e.key === "Escape" && subject && listOpen) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setListOpen(false); setQuery(""); fieldRef.current?.blur() }
                }}
                className={cn("pl-9", subject && !listOpen && "pr-9 font-medium")} />
              {subject && !listOpen && <ChevronsUpDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />}
            </div>
          )}
          {listOpen && !creating && (
            // tocar la lista no le quita el foco al campo (así no se cierra antes de elegir)
            <div className="animate-fade-in overflow-hidden rounded-lg border bg-card" onMouseDown={(e) => e.preventDefault()}>
              <ul id={`${uid}-list`} className="max-h-48 overflow-y-auto p-1" role="listbox" aria-label="Materias">
                {matches.map((s) => {
                  const n = classes.filter((c) => c.subjectId === s.id).length
                  return (
                    <li key={s.id}>
                      <button type="button" role="option" aria-selected={s.id === subjectId} tabIndex={-1} onClick={() => choose(s.id)}
                        className="flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted">
                        <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.bg, boxShadow: `0 0 0 1.5px ${s.border}` }} />
                        <span className="min-w-0 flex-1 truncate">{s.name}</span>
                        <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{n ? `${n} clase${n === 1 ? "" : "s"}` : ""}</span>
                        {s.id === subjectId && <Check aria-hidden className="size-4 shrink-0 text-brand" />}
                      </button>
                    </li>
                  )
                })}
                {matches.length === 0 && <li className="px-3 py-3 text-center text-muted-foreground">Ninguna materia se llama «{query.trim()}».</li>}
              </ul>
              <button type="button" tabIndex={-1} onClick={startCreate}
                className="flex min-h-11 w-full items-center gap-2 border-t px-3 py-2 text-left font-medium transition-colors hover:bg-muted">
                <Plus className="size-4" />{query.trim() ? <>Crear «{query.trim()}»</> : "Nueva materia"}
              </button>
            </div>
          )}
          {creating && (
            <div className="space-y-3 rounded-lg border bg-muted/40 p-3">
              <div className="space-y-1">
                <Label htmlFor={`${uid}-new`} className="text-sm font-normal text-muted-foreground">Nombre de la nueva materia</Label>
                <Input id={`${uid}-new`} autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej.: Cálculo II" maxLength={60}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); createSubject() } }} />
              </div>
              <ColorPicker value={newColor} onChange={setNewColor} />
              <div className="flex justify-end gap-2">
                {subjects.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => { setCreating(false); setListOpen(!subject) }}>Cancelar</Button>}
                <Button type="button" size="sm" onClick={createSubject} disabled={!newName.trim()}>Crear materia</Button>
              </div>
            </div>
          )}
        </div>
      ))}

      {/* Días */}
      {section(editing ? "Día" : "Días", null, (
        <div className="grid grid-cols-7 gap-1">
          {DAYS.map((name, i) => {
            const on = days.includes(i)
            return (
              <button key={name} type="button" onClick={() => toggleDay(i)} aria-pressed={on} aria-label={name} title={name}
                className={cn("grid h-11 place-items-center rounded-md border text-sm font-semibold transition-colors", on ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>
                {DAY_SHORT[i]}
              </button>
            )
          })}
        </div>
      ))}

      {/* Hora y duración */}
      {section("Hora", <Clock className="size-3.5" />, (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor={`${uid}-start`} className="text-sm font-normal text-muted-foreground">Empieza</Label>
              <TimeSelect id={`${uid}-start`} value={start} label={timeLabel} onChange={(m) => m !== null && setStart(m)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor={`${uid}-end`} className="text-sm font-normal text-muted-foreground">Termina</Label>
              {customEnd
                ? <TimeSelect id={`${uid}-end`} value={timeOk ? end : null} empty="Elige" from={start + 15} to={23 * 60 + 45} label={timeLabel} onChange={(m) => m !== null && setDur(m - start)} />
                : <p id={`${uid}-end`} className="flex h-10 items-center font-semibold tabular-nums pointer-coarse:h-11">{timeOk ? timeLabel(end) : "—"}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Duración">
            {DURATIONS.map((m) => {
              const on = !customEnd && dur === m
              return (
                <button key={m} type="button" onClick={() => { setDur(m); setCustomEnd(false) }} aria-pressed={on}
                  className={cn("h-10 rounded-full border px-4 text-sm font-medium tabular-nums transition-colors pointer-coarse:h-11", on ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>
                  {durLabel(m)}
                </button>
              )
            })}
            <button type="button" onClick={() => setCustomEnd(true)} aria-pressed={customEnd}
              className={cn("h-10 rounded-full border px-4 text-sm font-medium transition-colors pointer-coarse:h-11", customEnd ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>
              Otra hora
            </button>
          </div>
          {!timeOk && <p className="text-sm text-destructive">La clase debe terminar después de empezar y antes de medianoche.</p>}
          {clashes.length > 0 && (
            <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>Se cruza con {clashes.map(({ c, name }) => `${name} (${DAY_SHORT[c.day]} ${timeLabel(c.startTime)}–${timeLabel(c.endTime)})`).join(", ")}. Puedes guardarla igual.</span>
            </p>
          )}
        </div>
      ))}

      {/* Profesor */}
      {teachers.length > 0 && section("Profesor", <UserRound className="size-3.5" />, (
        <div className="flex flex-wrap gap-2">
          {[{ id: undefined as string | undefined, name: "Sin asignar", role: undefined as string | undefined }, ...teachers].map((t) => {
            const on = teacherId === t.id
            return (
              <button key={t.id ?? "none"} type="button" onClick={() => setTeacherId(t.id)} aria-pressed={on}
                className={cn("min-h-10 rounded-full border px-4 text-sm font-medium transition-colors pointer-coarse:min-h-11", on ? "border-foreground bg-foreground text-background" : "border-input bg-card text-muted-foreground hover:text-foreground")}>
                {t.name || "Profesor"}{t.role ? ` · ${t.role}` : ""}
              </button>
            )
          })}
        </div>
      ))}

      {/* Salón y grupo */}
      {section("Salón y grupo (opcional)", <Home className="size-3.5" />, (
        <div className="space-y-2.5">
          <div className="grid grid-cols-[1fr_6.5rem] items-end gap-3">
            {perDay && days.length > 1 ? (
              <p className="pb-2 text-sm text-muted-foreground">Un salón por día, abajo.</p>
            ) : (
              <div className="space-y-1">
                <Label htmlFor={`${uid}-room`} className="text-sm font-normal text-muted-foreground">Salón</Label>
                <Input id={`${uid}-room`} value={room} onChange={(e) => setRoom(e.target.value)} placeholder="Ej.: B-201" />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor={`${uid}-group`} className="text-sm font-normal text-muted-foreground">Grupo</Label>
              <Input id={`${uid}-group`} value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Ej.: 61" />
            </div>
          </div>
          {days.length > 1 && (
            <button type="button" onClick={() => setPerDay((v) => !v)} className="min-h-10 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
              {perDay ? "Usar el mismo salón todos los días" : "El salón cambia según el día"}
            </button>
          )}
          {perDay && days.length > 1 && (
            <div className="space-y-2">
              {days.map((d) => (
                <div key={d} className="flex items-center gap-2">
                  <span className="w-10 shrink-0 text-sm font-medium text-muted-foreground">{DAY_SHORT[d]}</span>
                  <Input aria-label={`Salón ${DAYS[d]}`} value={rooms[d] ?? ""} onChange={(e) => setRooms((r) => ({ ...r, [d]: e.target.value }))} placeholder={`Salón del ${DAYS[d].toLowerCase()}`} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}

      {/* Acciones */}
      <div className="sheet-actions flex items-center justify-between gap-2">
        {editing ? (
          <Button type="button" variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => {
            setClasses((p) => p.filter((c) => c.id !== editing.id))
            onClose()
            toast(`Clase de ${subject?.name ?? "la materia"} eliminada.`, () => setClasses((p) => [...p, editing]))
          }}>
            <Trash2 className="mr-1.5 size-4" />Eliminar
          </Button>
        ) : <span />}
        <Button type="submit" className="px-6" disabled={!canSave}>
          {editing ? "Guardar" : days.length > 1 ? `Crear ${days.length} clases` : "Crear clase"}
        </Button>
      </div>
    </form>
  )
}
