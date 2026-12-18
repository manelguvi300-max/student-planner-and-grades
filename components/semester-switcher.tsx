"use client"

import { useState } from "react"
import { Check, ChevronDown, ChevronsUpDown, CalendarRange, Pencil, Plus, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { nextSemesterName, type SemestersMeta } from "@/lib/horario-data"
import { useSheetBack } from "@/lib/use-sheet-back"
import { autoFocusText, cn } from "@/lib/utils"

type Props = {
  semesters: SemestersMeta
  /** Materias del semestre activo (el resto se cuentan desde el archivo) */
  activeSubjectCount: number
  onSwitch: (id: string) => void
  onCreate: (name: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  className?: string
  /** Barra lateral de PC: botón de todo el ancho. Con el menú contraído queda solo su icono (ver Rail en planner-view) */
  sidebar?: boolean
}

/** Botón con el semestre que se está viendo; al tocarlo abre la hoja para cambiar, crear (desde cero), renombrar o borrar semestres. */
export function SemesterSwitcher({ semesters, activeSubjectCount, onSwitch, onCreate, onRename, onDelete, className, sidebar }: Props) {
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState("")
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  const close = () => setOpen(false)
  useSheetBack(open, close)

  const active = semesters.list.find((s) => s.id === semesters.activeId) ?? semesters.list[0]
  const count = (id: string) => (id === semesters.activeId ? activeSubjectCount : semesters.archive[id]?.subjects.length ?? 0)

  function show() {
    setCreating(false); setEditing(null); setConfirmDel(null)
    setNewName(nextSemesterName(semesters.list[semesters.list.length - 1]?.name ?? ""))
    setOpen(true)
  }
  function pick(id: string) { onSwitch(id); close() }
  function create() {
    if (!newName.trim()) return
    onCreate(newName); close()
  }
  function saveRename() {
    if (editing && draft.trim()) onRename(editing, draft)
    setEditing(null)
  }

  return (
    <>
      {sidebar ? (
        <button type="button" onClick={show} aria-haspopup="dialog" aria-label={`Semestre ${active.name}. Cambiar de semestre`} title={`Semestre ${active.name}`}
          className="group/sem relative flex h-13 w-full items-center gap-3 rounded-lg px-3 text-left transition-[scale] duration-150 active:scale-[0.98] rail:w-11">
          {/* el borde y los textos se desvanecen al contraer (solo opacidad), como el resto del menú */}
          <span aria-hidden className="absolute inset-y-0 left-0 w-54 rounded-lg border bg-card transition-opacity duration-200 group-hover/sem:border-foreground/30 rail:opacity-0" />
          <CalendarRange aria-hidden className="relative size-5 shrink-0 text-muted-foreground" />
          <span className="relative min-w-0 flex-1 transition-opacity duration-200 rail:opacity-0">
            <span className="block text-xs text-muted-foreground">Semestre</span>
            <span className="num block truncate text-sm leading-tight font-semibold">{active.name}</span>
          </span>
          <ChevronsUpDown aria-hidden className="relative size-4 shrink-0 text-muted-foreground transition-opacity duration-200 rail:opacity-0" />
        </button>
      ) : (
        <button type="button" onClick={show} aria-haspopup="dialog" aria-label={`Semestre ${active.name}. Cambiar de semestre`}
          className={cn("tap group/sem inline-flex h-9 max-w-full shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-sm font-semibold transition hover:border-foreground/30 active:scale-95", className)}>
          <CalendarRange aria-hidden className="size-4 shrink-0 text-muted-foreground max-[400px]:hidden tight:!block" />
          <span className="num truncate tight:sr-only">{active.name}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </button>
      )}

      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto sm:max-w-[420px]">
          <DialogHeader className="space-y-1">
            <DialogTitle>Tus semestres</DialogTitle>
            <DialogDescription>Toca uno para verlo. Cada semestre guarda aparte sus materias, notas, agenda y faltas.</DialogDescription>
          </DialogHeader>

          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {[...semesters.list].reverse().map((s) => { // el más reciente, de primero
              const isActive = s.id === semesters.activeId
              const n = count(s.id)
              return (
                <li key={s.id} className="animate-scale-in">
                  {editing === s.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); saveRename() }} className="flex items-center gap-2 p-2">
                      <Input autoFocus={autoFocusText()} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={24} aria-label="Nombre del semestre" />
                      <Button type="submit" size="sm" disabled={!draft.trim()}>Guardar</Button>
                    </form>
                  ) : confirmDel === s.id ? (
                    <div className="space-y-2.5 p-3">
                      <p className="text-sm">¿Borrar <b>{s.name}</b> con sus {n} materia{n === 1 ? "" : "s"}, notas, horarios y faltas? No se puede deshacer.</p>
                      <div className="flex justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmDel(null)}>Cancelar</Button>
                        <Button type="button" size="sm" variant="destructive" onClick={() => { onDelete(s.id); setConfirmDel(null) }}>Borrar</Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center pr-1">
                      <button type="button" onClick={() => pick(s.id)} aria-current={isActive ? "true" : undefined}
                        className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left transition hover:bg-foreground/[0.05] active:scale-[0.99]">
                        <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", isActive ? "bg-success text-background" : "border border-input text-transparent")}>
                          <Check className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="num block truncate font-medium">{s.name}</span>
                          <span className="block text-sm text-muted-foreground">{isActive && <b className="font-semibold text-success">Lo estás viendo · </b>}{n ? `${n} materia${n === 1 ? "" : "s"}` : "Vacío"}</span>
                        </span>
                      </button>
                      <button type="button" onClick={() => { setEditing(s.id); setDraft(s.name) }} aria-label={`Renombrar ${s.name}`} title="Renombrar"
                        className="tap grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-foreground/[0.06] hover:text-foreground">
                        <Pencil className="size-4" />
                      </button>
                      {!isActive && (
                        <button type="button" onClick={() => setConfirmDel(s.id)} aria-label={`Borrar ${s.name}`} title="Borrar"
                          className="tap grid size-9 shrink-0 place-items-center rounded-lg text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive">
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {creating ? (
            <form onSubmit={(e) => { e.preventDefault(); create() }} className="animate-rise space-y-3 rounded-xl border bg-muted/30 p-3">
              <div className="space-y-1.5">
                <label htmlFor="new-semester" className="text-sm font-medium">Nombre del nuevo semestre</label>
                <Input id="new-semester" autoFocus={autoFocusText()} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej. 2027-1" maxLength={24} />
              </div>
              <p className="text-sm text-muted-foreground">Empieza vacío, pero tus planes y citas personales que vienen pasan contigo. Lo de {active.name} queda guardado: vuelves a verlo desde aquí cuando quieras.</p>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>Cancelar</Button>
                <Button type="submit" size="sm" disabled={!newName.trim()}>Crear y empezar</Button>
              </div>
            </form>
          ) : (
            <Button type="button" variant="outline" onClick={() => setCreating(true)} className="h-11 w-full gap-2 pointer-coarse:h-12">
              <Plus className="size-4" />Empezar un semestre nuevo
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
