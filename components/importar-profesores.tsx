"use client"

import { useDeferredValue, useState } from "react"
import { Check, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SwitchRow } from "@/components/ui/switch"
import { Avatar } from "@/components/teacher-parts"
import { importedTeacher, norm, type PastSemester } from "@/lib/profesores"
import type { Teacher } from "@/lib/horario-data"
import { cn } from "@/lib/utils"

const GRAY = { bg: "#e5e7eb", border: "#9ca3af" }

/** Lista para traer profesores de otros semestres: agrupada por semestre, se tocan los que se quieren y se confirma abajo. */
export function ImportarProfesores({ past: every, onImport, onCancel }: { past: PastSemester[]; onImport: (teachers: Teacher[]) => void; onCancel: () => void }) {
  // abre ya con el semestre más reciente; los demás llegan enseguida, sin frenar la ventana en equipos lentos
  const past = useDeferredValue(every, every.slice(0, 1))
  const [picked, setPicked] = useState<string[]>([])
  const [withSlots, setWithSlots] = useState(false)
  const [query, setQuery] = useState("")
  const all = past.flatMap((s) => s.teachers)
  const q = norm(query)
  const shown = past.map((s) => ({ ...s, teachers: s.teachers.filter(({ teacher, subjects }) => norm([teacher.name, ...subjects.map((x) => x.name)].join(" ")).includes(q)) })).filter((s) => s.teachers.length)
  const chosen = all.filter(({ teacher }) => picked.includes(teacher.id)).map((x) => x.teacher)
  const hasSlots = chosen.some((t) => t.slots?.length || t.hours)
  const toggle = (ids: string[], on: boolean) => setPicked((p) => (on ? [...new Set([...p, ...ids])] : p.filter((x) => !ids.includes(x))))

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (chosen.length) onImport(chosen.map((t) => importedTeacher(t, withSlots))) }} className="space-y-5">
      {all.length > 8 && (
        <div className="flex items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault() }} placeholder="Buscar por nombre o materia" aria-label="Buscar profesor o materia"
            className="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden" />
        </div>
      )}

      {shown.map((s) => {
        const ids = s.teachers.map((x) => x.teacher.id), full = ids.every((id) => picked.includes(id))
        return (
          // los semestres que aún no se ven no se dibujan hasta llegar a ellos: con muchos profesores abre igual de rápido
          <fieldset key={s.id} className="min-w-0 [contain-intrinsic-size:auto_24rem] [content-visibility:auto]">
            <legend className="sr-only">Profesores de {s.name}</legend>
            <div className="mb-1 flex min-h-11 items-center justify-between gap-3 px-1">
              <p aria-hidden className="font-semibold">Semestre <span className="num">{s.name}</span></p>
              {ids.length > 1 && <button type="button" onClick={() => toggle(ids, !full)} className="min-h-11 rounded-md px-1 font-medium text-brand underline-offset-4 hover:underline">{full ? "Quitar todos" : "Elegir todos"}<span className="sr-only"> los de {s.name}</span></button>}
            </div>
            <ul className="divide-y overflow-hidden rounded-xl border">
              {s.teachers.map(({ teacher: t, subjects }) => {
                const on = picked.includes(t.id)
                return (
                  <li key={t.id}>
                    <label className={cn("flex min-h-16 cursor-pointer items-center gap-3 px-3 py-2 transition-colors has-focus-visible:bg-muted", on ? "bg-brand/10" : "hover:bg-muted/60")}>
                      <Avatar name={t.name} color={subjects[0] ?? GRAY} size="size-10" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-base font-medium">{t.name}</span>
                        <span className="block truncate text-muted-foreground">{subjects.map((x) => x.name).join(", ") || t.email || "Sin materia"}</span>
                      </span>
                      <input type="checkbox" checked={on} onChange={() => toggle([t.id], !on)} className="sr-only" />
                      <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors", on ? "border-brand bg-brand text-brand-foreground" : "border-input")}>{on && <Check className="size-4 animate-pop" strokeWidth={3} />}</span>
                    </label>
                  </li>
                )
              })}
            </ul>
          </fieldset>
        )
      })}
      {!shown.length && <p className="rounded-xl border border-dashed p-6 text-center text-muted-foreground">Nadie coincide con «{query.trim()}».</p>}

      {hasSlots && <SwitchRow className="animate-fade-in rounded-xl border px-4 py-3" title="Traer también sus asesorías" note="Revísalas después: el horario suele cambiar cada semestre." checked={withSlots} onChange={setWithSlots} />}

      <div className="sheet-actions flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>
        <Button type="submit" disabled={!chosen.length}>{chosen.length ? `Importar ${chosen.length} ${chosen.length === 1 ? "profesor" : "profesores"}` : "Elige a quién importar"}</Button>
      </div>
    </form>
  )
}
