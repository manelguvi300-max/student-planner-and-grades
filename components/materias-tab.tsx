"use client"

import { useEffect, useRef, useState } from "react"
import {
  Plus, Pencil, Trash2, X, ArrowLeft, BookOpen, GraduationCap, ChevronRight, Eye, EyeOff, Search, SlidersHorizontal, Star, Users,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Seg } from "@/components/ui/seg"
import { SwitchRow } from "@/components/ui/switch"
import { Creditos } from "@/components/materias-opciones"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, useDirty } from "@/components/ui/dialog"
import { autoFocusText, cn } from "@/lib/utils"
import {
  COLORS_PALETTE, DAY_SHORT, borderFromBg, countsInAverage, subjectVars, teachersOf, withCounts,
  type Absence, type ClassSession, type ColorSwatch, type Exam, type Grade, type HiddenMap, type Subject, type SubjectConfig, type Teacher,
} from "@/lib/horario-data"
import { MultiPicker } from "./multi-picker"
import { useSheetBack } from "@/lib/use-sheet-back"
import { Avatar, saveTeacher, teacherColor, toggleAssign, type TeacherOps } from "./teacher-parts"
import { toTop } from "@/lib/use-keyboard"
import { useSettings } from "@/lib/settings"

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** Primer color de la paleta que aún no usa ninguna materia (si todos se usan, vuelve a empezar). */
export function pickDefaultColor(subjects: Subject[]): ColorSwatch {
  return COLORS_PALETTE.find((c) => !subjects.some((s) => s.bg === c.bg)) ?? COLORS_PALETTE[subjects.length % COLORS_PALETTE.length]
}

const hoursText = (min: number) => { const h = min / 60; return `${Number.isInteger(h) ? h : h.toFixed(1).replace(".", ",")} h` }
const COLOR_NAMES = ["Crema", "Salmón", "Azul", "Azul claro", "Naranja", "Verde", "Lila", "Rosa", "Menta", "Lima", "Arena", "Pizarra"]

/* ───────────── Selector de color (paleta + personalizados) ───────────── */

export function ColorPicker({ value, onChange }: { value: ColorSwatch; onChange: (c: ColorSwatch) => void }) {
  // colores propios: en los ajustes, así se ven en todos tus dispositivos
  const { settings, set } = useSettings()
  const custom = settings.customColors
  const same = (a: ColorSwatch, b: ColorSwatch) => a.bg.toLowerCase() === b.bg.toLowerCase()
  const [picking, setPicking] = useState(false)
  const [hex, setHex] = useState("#c9b8f0")
  const inputRef = useRef<HTMLInputElement>(null)

  const dot = (c: ColorSwatch, key: string, removable = false, name = "Color propio") => (
    <div key={key} className="group relative">
      <button
        type="button"
        onClick={() => onChange(c)}
        aria-label={name}
        title={name}
        aria-pressed={value.bg === c.bg}
        className={cn("size-8 rounded-full transition-transform pointer-coarse:size-10", value.bg === c.bg ? "scale-110 ring-2 ring-foreground ring-offset-2 ring-offset-popover" : "hover:scale-110")}
        style={{ backgroundColor: c.bg, border: `1px solid ${c.border}` }}
      />
      {removable && (
        <button
          type="button"
          onClick={() => { set("customColors", custom.filter((x) => !same(x, c))); if (value.bg === c.bg) onChange(COLORS_PALETTE[0]) }}
          aria-label="Quitar color"
          className="absolute -right-1.5 -top-1.5 grid size-4 place-items-center rounded-full bg-neutral-800 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          <X className="size-2.5" />
        </button>
      )}
    </div>
  )

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {COLORS_PALETTE.map((c, i) => dot(c, `p${i}`, false, COLOR_NAMES[i]))}
      {custom.length > 0 && <span className="mx-0.5 h-5 w-px bg-border" />}
      {custom.map((c, i) => dot(c, `c${i}`, true))}
      {picking ? (
        <div className="flex animate-scale-in items-center gap-1.5 rounded-full border bg-muted/50 py-1 pl-1 pr-2">
          <button type="button" onClick={() => inputRef.current?.click()} aria-label="Elegir tono" className="size-6 rounded-full ring-1 ring-border" style={{ backgroundColor: hex }} />
          <input ref={inputRef} type="color" value={hex} onChange={(e) => setHex(e.target.value)} className="sr-only" />
          <button
            type="button"
            className="min-h-8 px-1.5 text-sm font-medium"
            onClick={() => {
              const sw = { bg: hex, border: borderFromBg(hex) }
              if (!custom.some((x) => same(x, sw))) set("customColors", [...custom, sw])
              onChange(sw)
              setPicking(false)
            }}
          >
            Guardar
          </button>
          <button type="button" onClick={() => setPicking(false)} aria-label="Cancelar" className="text-muted-foreground hover:text-foreground"><X className="size-3.5" /></button>
        </div>
      ) : (
        <button type="button" onClick={() => setPicking(true)} aria-label="Color personalizado" title="Color personalizado"
          className="grid size-8 place-items-center rounded-full border border-dashed pointer-coarse:size-10 border-muted-foreground/50 text-muted-foreground transition hover:scale-110 hover:border-foreground hover:text-foreground">
          <Plus className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/* ───────────── Formulario de materia ───────────── */

/** Materia académica o actividad extracurricular */
export function TipoMateria({ extra, onChange }: { extra: boolean; onChange: (extra: boolean) => void }) {
  return (
    <Seg label="Qué es" value={extra ? "actividad" : "materia"} onChange={(v) => onChange(v === "actividad")}
      options={[{ value: "materia", label: "Materia", icon: BookOpen }, { value: "actividad", label: "Actividad", icon: Star }]} />
  )
}
export const TIPO_NOTA = (extra: boolean) => (extra ? "Extracurricular: deporte, idiomas, voluntariado… No cuenta para tu promedio." : "Académica: cuenta para tu promedio.")

type SubjectDraft = Pick<Subject, "name" | "bg" | "border" | "extra" | "credits" | "teacherIds">

/** Nueva: todo lo de la materia. Al editar, solo nombre y color: lo demás se cambia directo en su ficha. */
function SubjectForm({ subject, subjects, teachers, onCreateTeacher, onSave, onCancel }: {
  subject?: Subject
  subjects: Subject[]
  teachers: Teacher[]
  onCreateTeacher: (name: string) => string
  onSave: (d: SubjectDraft) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(subject?.name ?? "")
  const [color, setColor] = useState<ColorSwatch>(subject ? { bg: subject.bg, border: subject.border } : pickDefaultColor(subjects))
  const [ids, setIds] = useState<string[]>(subject?.teacherIds ?? [])
  const [credits, setCredits] = useState<number | undefined>(subject?.credits)
  const [extra, setExtra] = useState(!!subject?.extra)
  const ok = name.trim().length > 0
  const snap = JSON.stringify([name.trim(), color.bg, ids, credits, extra])
  const [initialSnap] = useState(snap)
  useDirty(snap !== initialSnap)

  function addTeacher(n: string) {
    const id = onCreateTeacher(n) // efecto fuera del updater: si no, StrictMode lo ejecuta dos veces
    setIds((x) => [...x, id])
  }

  // Se escribe sobre la propia tarjeta de la materia: el color elegido se ve al instante, igual que en el horario
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ name: name.trim(), bg: color.bg, border: color.border, teacherIds: ids, credits: extra ? undefined : credits, extra: extra || undefined }) }} className="animate-fade-in space-y-4">
      {!subject && (
        <div className="space-y-2">
          <TipoMateria extra={extra} onChange={setExtra} />
          <p className="px-1 text-sm text-muted-foreground">{TIPO_NOTA(extra)}</p>
        </div>
      )}
      <div className="space-y-3">
        <div className={cn("subject-fill rounded-xl border px-4 py-3 transition-colors focus-within:ring-2 focus-within:ring-ring/40", subject && "mr-8")} style={subjectVars(color)}>
          {/* varias líneas: un nombre largo se ve entero; Enter guarda */}
          <textarea id="subject-name" aria-label={extra ? "Nombre de la actividad" : "Nombre de la materia"} autoFocus={autoFocusText()} value={name} rows={1} maxLength={60} placeholder={extra ? "Nombre de la actividad" : "Nombre de la materia"} enterKeyHint="done"
            onChange={(e) => setName(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }}
            className="block min-h-8 w-full resize-none bg-transparent text-lg leading-snug font-semibold text-current outline-none [field-sizing:content] placeholder:font-normal placeholder:text-current placeholder:opacity-60 focus-visible:shadow-none" />
        </div>
        <ColorPicker value={color} onChange={setColor} />
      </div>

      {!subject && !extra && (
        <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border bg-card py-1 pr-1.5 pl-4">
          <span className="min-w-0"><span className="block font-medium">Créditos</span><span className="block text-sm text-muted-foreground">Opcional</span></span>
          <Creditos name={name.trim() || "nueva materia"} value={credits} onChange={setCredits} />
        </div>
      )}

      {!subject && <section className="space-y-2">
        <h3 className="text-sm font-semibold text-muted-foreground">{extra ? "Quién la dirige" : "Profesores"}</h3>
        <MultiPicker variant="rows" noun="profesor" value={ids} onChange={setIds} onCreate={addTeacher}
          items={teachers.map((t) => ({
            id: t.id, label: t.name || "Profesor", color: teacherColor(t, subjects),
            lead: <Avatar name={t.name || "?"} color={teacherColor(t, subjects)} size="size-8 text-[11px]" />,
          }))} />
      </section>}

      <div className="sheet-actions flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={!ok}>{subject ? "Guardar" : extra ? "Crear actividad" : "Crear materia"}</Button>
      </div>
    </form>
  )
}

/* ───────────── Pestaña Materias ───────────── */

export type MateriasRequest = { kind: "new" } | { kind: "open"; subjectId: string }

type Props = {
  subjects: Subject[]
  setSubjects: React.Dispatch<React.SetStateAction<Subject[]>>
  classes: ClassSession[]
  setClasses: React.Dispatch<React.SetStateAction<ClassSession[]>>
  setGrades: React.Dispatch<React.SetStateAction<Record<string, Grade[]>>>
  setExams: React.Dispatch<React.SetStateAction<Exam[]>>
  setAbsences: React.Dispatch<React.SetStateAction<Absence[]>>
  setSubjectConfigs: React.Dispatch<React.SetStateAction<Record<string, SubjectConfig>>>
  teachers: Teacher[]
  setTeachers: TeacherOps["setTeachers"]
  hidden: HiddenMap
  onToggleHidden: (view: keyof HiddenMap, subjectId: string) => void
  /** Abre «Créditos y promedio» */
  onPromedio: () => void
  timeLabel: (min: number) => string
  onAddClass: (subjectId: string) => void
  onEditClass: (c: ClassSession) => void
  onOpenTeacher: (teacherId: string) => void
  request: MateriasRequest | null // algo que abrir apenas se muestre (nueva materia, o la ficha de una materia)
  onRequestHandled: () => void
}

type Dlg = { subjectId: string | null; view: "detail" | "subject"; fresh?: boolean }

export function MateriasTab({
  subjects, setSubjects, classes, setClasses, setGrades, setExams, setAbsences, setSubjectConfigs, teachers, setTeachers,
  hidden, onToggleHidden, onPromedio, timeLabel, onAddClass, onEditClass, onOpenTeacher, request, onRequestHandled,
}: Props) {
  const ops: TeacherOps = { subjects, setSubjects, setTeachers, setClasses }
  const [dlg, setDlg] = useState<Dlg | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [query, setQuery] = useState("")
  const q = norm(query.trim())
  const shownSubjects = q
    ? subjects.filter((s) => norm(s.name).includes(q) || teachersOf(s, teachers).some((t) => norm(t.name ?? "").includes(q)))
    : subjects

  // peticiones de fuera (botón del horario vacío, tocar una materia en Profesores): se atienden una vez y se avisa
  useEffect(() => {
    if (!request) return
    setConfirmDelete(false)
    setDlg(request.kind === "new" ? { subjectId: null, view: "subject" } : { subjectId: request.subjectId, view: "detail" })
    onRequestHandled()
  }, [request, onRequestHandled])

  // desde Notas o Faltas se llega con ?ver=<materia>: abre su ficha. Una sola vez (en desarrollo React repite los efectos)
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const url = new URL(window.location.href), id = url.searchParams.get("ver")
    if (!id || !subjects.some((s) => s.id === id)) return
    url.searchParams.delete("ver")
    window.history.replaceState(window.history.state, "", url)
    setDlg({ subjectId: id, view: "detail" })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []) // solo al abrir Mis materias

  const current = dlg?.subjectId ? subjects.find((s) => s.id === dlg.subjectId) : undefined
  const close = () => { setDlg(null); setConfirmDelete(false) }
  useSheetBack(dlg !== null, close)
  const open = (next: Dlg) => { setConfirmDelete(false); setDlg(next) }

  const classesOf = (id: string) => classes.filter((c) => c.subjectId === id).sort((a, b) => a.day - b.day || a.startTime - b.startTime)

  function createTeacherByName(name: string) {
    return saveTeacher(ops, undefined, { name }, [])
  }

  const patch = (id: string, p: Partial<Subject>) => setSubjects((prev) => prev.map((s) => (s.id === id ? { ...s, ...p } : s)))

  function saveSubject(d: SubjectDraft) {
    if (current) {
      patch(current.id, { name: d.name, bg: d.bg, border: d.border })
      open({ subjectId: current.id, view: "detail" })
    } else {
      const id = crypto.randomUUID()
      setSubjects((prev) => [...prev, { id, ...d }])
      open({ subjectId: id, view: "detail", fresh: true })
    }
  }

  function deleteSubject(id: string) {
    setSubjects((prev) => prev.filter((s) => s.id !== id))
    setClasses((prev) => prev.filter((c) => c.subjectId !== id))
    setExams((prev) => prev.filter((e) => e.subjectId !== id))
    setAbsences((prev) => prev.filter((a) => a.subjectId !== id))
    setGrades((prev) => { const copy = { ...prev }; delete copy[id]; return copy })
    setSubjectConfigs((prev) => { const copy = { ...prev }; delete copy[id]; return copy })
    close()
  }

  /* ── tarjetas ── */

  const card = (s: Subject) => {
    const cl = classesOf(s.id)
    const own = teachersOf(s, teachers)
    const weekMin = cl.reduce((n, c) => n + (c.endTime - c.startTime), 0)
    const days = [...new Set(cl.map((c) => c.day))].sort((a, b) => a - b).map((d) => DAY_SHORT[d])
    // El color de la materia, solo en la barra del borde; el resto en gris
    return (
      <button
        key={s.id}
        type="button"
        onClick={() => open({ subjectId: s.id, view: "detail" })}
        className="group surface relative flex w-full items-center gap-3 overflow-hidden rounded-xl border bg-card py-3 pr-3 pl-5 text-left transition duration-200 hover:border-foreground/25 active:scale-[0.99]"
      >
        <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ background: s.border }} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-semibold leading-snug">{s.name}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">
            {[cl.length ? `${days.join(", ")} · ${hoursText(weekMin)} a la semana` : "Sin clases aún", s.credits && `${s.credits} ${s.credits === 1 ? "crédito" : "créditos"}`, !s.extra && !countsInAverage(s, hidden.notas) && "no cuenta para el promedio"].filter(Boolean).join(" · ")}
          </span>
          <span className="mt-1.5 flex min-w-0 items-center gap-2 text-sm">
            {own.length ? (
              <>
                <Avatar name={own[0].name || "?"} color={teacherColor(own[0], subjects)} size="size-6 text-[10px]" />
                <span className="min-w-0 truncate">{own[0].name || "Profesor"}</span>
                {own.length > 1 && <span className="shrink-0 text-muted-foreground">y {own.length - 1} más</span>}
              </>
            ) : (
              <span className="flex items-center gap-2 text-muted-foreground"><Users aria-hidden className="size-4" />Sin profesor</span>
            )}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground/60 transition group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
      </button>
    )
  }

  /* ── contenido del diálogo ── */

  const header = (title: string, desc?: string, back?: () => void, hidden?: boolean) => (
    <DialogHeader className={cn("space-y-1", hidden && "sr-only")}>
      <div className="flex items-center gap-2">
        {back && (
          <button type="button" onClick={back} aria-label="Volver" className="tap -ml-1 grid size-8 place-items-center rounded-lg text-muted-foreground transition hover:bg-foreground/[0.07] hover:text-foreground">
            <ArrowLeft className="size-4" />
          </button>
        )}
        <DialogTitle className="min-w-0 truncate">{title}</DialogTitle>
      </div>
      <DialogDescription className={desc ? undefined : "sr-only"}>{desc ?? title}</DialogDescription>
    </DialogHeader>
  )

  let body: React.ReactNode = null
  if (dlg?.view === "subject") {
    const back = current ? () => open({ subjectId: current.id, view: "detail" }) : undefined
    body = (
      <>
        {/* Al editar no hay título: la cabecera es la de la ficha, para no perder el sitio */}
        {current ? header("Nombre y color", undefined, undefined, true) : header("Nueva materia o actividad", "Después podrás agregar sus clases.", back)}
        <SubjectForm key={current?.id ?? "new"} subject={current} subjects={subjects} teachers={teachers} onCreateTeacher={createTeacherByName}
          onSave={saveSubject} onCancel={() => (back ? back() : close())} />
      </>
    )
  } else if (dlg?.view === "detail" && current) {
    const s = current
    const own = teachersOf(s, teachers)
    const cl = classesOf(s.id)
    body = (
      <>
        <DialogHeader className="space-y-0">
          <div className="mr-8 flex gap-3">
            <span aria-hidden className="w-1.5 shrink-0 self-stretch rounded-full" style={{ background: s.border }} />
            <div className="min-w-0">
            <DialogTitle className="line-clamp-3 break-words text-lg leading-snug">{s.name}</DialogTitle>
            <DialogDescription className="mt-1 text-sm">
              {[cl.length ? `${cl.length} clase${cl.length === 1 ? "" : "s"} · ${hoursText(cl.reduce((n, c) => n + c.endTime - c.startTime, 0))} a la semana` : "Sin clases aún", s.extra && "Actividad"].filter(Boolean).join(" · ")}
            </DialogDescription>
            </div>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => open({ subjectId: s.id, view: "subject" })} className="mt-3 self-start">
            <Pencil className="size-4" />Nombre y color
          </Button>
        </DialogHeader>

        {dlg.fresh && (
          <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300">
            {s.extra ? "¡Actividad creada!" : "¡Materia creada!"} Ahora agrega sus clases.
          </p>
        )}

        {/* Lo que más se cambia, directo aquí: se guarda al tocar */}
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          <div className="p-2"><TipoMateria extra={!!s.extra} onChange={(extra) => patch(s.id, { extra: extra || undefined, counts: undefined })} /></div>
          <SwitchRow className="min-h-14 px-4 py-2" title="Cuenta para tu promedio" note={!s.extra && s.counts === undefined && hidden.notas.includes(s.id) ? "No cuenta porque está oculta en Notas." : undefined}
            checked={countsInAverage(s, hidden.notas)} onChange={(on) => setSubjects((prev) => prev.map((x) => (x.id === s.id ? withCounts(x, on, hidden.notas) : x)))} />
          {(countsInAverage(s, hidden.notas) || !s.extra) && (
            <div className="flex min-h-14 items-center justify-between gap-3 py-1 pr-1.5 pl-4">
              <span className="font-medium">Créditos</span>
              <Creditos name={s.name} value={s.credits} onChange={(credits) => patch(s.id, { credits })} />
            </div>
          )}
        </div>

        {/* Clases */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">Clases</h3>
          {cl.length > 0 && (
            <ul className="divide-y overflow-hidden rounded-lg border bg-card">
              {cl.map((c) => {
                const t = own.find((x) => x.id === c.teacherId)
                return (
                  <li key={c.id}>
                    <button type="button" onClick={() => { close(); onEditClass(c) }}
                      className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition hover:bg-foreground/[0.05] active:scale-[0.99]">
                      <span className="grid h-8 w-12 shrink-0 place-items-center rounded-lg bg-foreground/[0.07] text-sm font-semibold">{DAY_SHORT[c.day]}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium tabular-nums">{timeLabel(c.startTime)} – {timeLabel(c.endTime)}</span>
                        <span className="block truncate text-sm text-muted-foreground">{[c.room, c.group && `Grupo ${c.group}`, t?.name].filter(Boolean).join(" · ") || "Sin salón asignado"}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <button type="button" onClick={() => { close(); onAddClass(s.id) }}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-dashed px-3 font-medium text-muted-foreground transition hover:border-foreground/40 hover:text-foreground">
            <Plus className="size-4" />{cl.length === 0 ? "Agregar la primera clase" : "Agregar clase"}
          </button>
        </section>

        {/* Profesores */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">{s.extra ? "Quién la dirige" : "Profesores"}</h3>
          <MultiPicker variant="rows" noun="profesor" value={s.teacherIds ?? []} onCreate={(name) => toggleAssign(ops, createTeacherByName(name), s.id, true)}
            onChange={(ids) => {
              const cur = s.teacherIds ?? []
              ids.filter((id) => !cur.includes(id)).forEach((id) => toggleAssign(ops, id, s.id, true))
              cur.filter((id) => !ids.includes(id)).forEach((id) => toggleAssign(ops, id, s.id, false))
            }}
            onOpen={(id) => { close(); onOpenTeacher(id) }}
            items={teachers.map((t) => ({
              id: t.id, label: t.name || "Profesor", color: teacherColor(t, subjects),
              lead: <Avatar name={t.name || "?"} color={teacherColor(t, subjects)} size="size-8 text-[11px]" />,
            }))} />
        </section>

        {/* Dónde se ve */}
        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-muted-foreground">Se muestra en</h3>
          <div className="grid grid-cols-3 gap-2 tight:grid-cols-1">
            {([["notas", "Notas"], ["faltas", "Faltas"], ["examenes", "Agenda"]] as const).map(([v, label]) => {
              const on = !hidden[v].includes(s.id)
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => onToggleHidden(v, s.id)}
                  className={cn("flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg border text-sm font-medium transition-colors", on ? "bg-card text-foreground" : "border-dashed text-muted-foreground")}>
                  {on ? <Eye aria-hidden className="size-4 shrink-0 text-brand" /> : <EyeOff aria-hidden className="size-4 shrink-0" />}<span className={cn("truncate", !on && "line-through")}>{label}</span>
                </button>
              )
            })}
          </div>
          <p className="px-1 text-sm text-muted-foreground">Ocultarla no borra nada. En Horario y Hoy siempre se ve.</p>
        </section>

        {/* Eliminar */}
        <div className="border-t pt-3">
          {confirmDelete ? (
            <div className="space-y-2.5 rounded-lg bg-destructive/10 p-3 text-sm">
              <p>Se eliminarán <b>{s.name}</b> y todo lo suyo: {cl.length} clase{cl.length === 1 ? "" : "s"}, notas, exámenes y faltas. Los profesores se conservan. No se puede deshacer.</p>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
                <Button size="sm" variant="destructive" onClick={() => deleteSubject(s.id)}>Sí, eliminar</Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive">
              <Trash2 className="size-4" />{s.extra ? "Eliminar actividad" : "Eliminar materia"}
            </button>
          )}
        </div>
      </>
    )
  }

  const counted = subjects.filter((s) => countsInAverage(s, hidden.notas))
  const credits = counted.reduce((n, s) => n + (s.credits ?? 0), 0)

  return (
    <div className="space-y-5 animate-fade-in">
      {subjects.length === 0 ? (
        <div className="animate-scale-in rounded-xl border-2 border-dashed bg-card px-6 py-14 text-center">
          <div className="mx-auto mb-4 grid size-14 place-items-center rounded-xl bg-foreground/10"><GraduationCap className="size-6" /></div>
          <h3 className="text-lg font-semibold">Aún no tienes materias</h3>
          <p className="mx-auto mt-1 mb-5 max-w-xs text-sm text-muted-foreground">Crea una materia, ponle un color y asígnale su profesor. Después ubicas sus clases en la semana.</p>
          <Button onClick={() => open({ subjectId: null, view: "subject" })}><Plus className="size-4" />Crear primera materia</Button>
        </div>
      ) : (
        <>
          {/* Créditos y qué cuenta, de todas a la vez */}
          <button type="button" onClick={onPromedio} aria-haspopup="dialog" className="surface lift flex min-h-14 w-full items-center gap-3 rounded-xl border bg-card px-4 py-2 text-left">
            <SlidersHorizontal aria-hidden className="size-5 shrink-0 text-brand" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Créditos y promedio</span>
              <span className="block text-sm text-muted-foreground">{counted.length === 1 ? "Cuenta 1" : `Cuentan ${counted.length}`}{credits ? ` · ${credits} ${credits === 1 ? "crédito" : "créditos"}` : ""}</span>
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
          {/* Buscador: por nombre de la materia o de su profesor (sin importar tildes ni mayúsculas) */}
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar materia o profesor" aria-label="Buscar materia"
              enterKeyHint="search" onFocus={toTop} className="h-11 scroll-mt-[calc(var(--appbar-h)+0.75rem)] rounded-xl pl-10 pr-10 text-base [&::-webkit-search-cancel-button]:hidden" />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Borrar búsqueda"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition hover:bg-foreground/10 hover:text-foreground">
                <X className="size-4" />
              </button>
            )}
          </div>
          {shownSubjects.length > 0 ? (
            [false, true].map((extra) => {
              const list = shownSubjects.filter((s) => !!s.extra === extra)
              return list.length > 0 && (
                <section key={String(extra)} className="space-y-3">
                  {shownSubjects.some((s) => s.extra) && <h3 className="px-1 font-semibold">{extra ? "Actividades" : "Materias"} <span className="num font-normal text-muted-foreground">{list.length}</span></h3>}
                  <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map(card)}</div>
                </section>
              )
            })
          ) : (
            <div className="rounded-xl border border-dashed px-6 py-10 text-center">
              <p className="text-sm text-muted-foreground">Ninguna materia coincide con «{query.trim()}».</p>
              <button type="button" onClick={() => setQuery("")} className="mt-2 text-sm font-medium text-brand hover:underline">Ver todas</button>
            </div>
          )}
        </>
      )}

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-[480px]">{body}</DialogContent>
      </Dialog>
    </div>
  )
}
