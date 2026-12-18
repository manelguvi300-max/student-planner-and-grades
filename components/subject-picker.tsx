"use client"

import { useId, useRef, useState } from "react"
import { Check, ChevronsUpDown, Plus, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { BARE } from "@/components/ui/field-group"
import { cn } from "@/lib/utils"
import type { Subject } from "@/lib/horario-data"

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
const Dot = ({ s }: { s?: Subject }) => s
  ? <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.bg, boxShadow: `0 0 0 1.5px ${s.border}` }} />
  : <span aria-hidden className="size-3 shrink-0 rounded-full border border-dashed border-foreground/40" />

/**
 * Materia: un campo normal donde se escribe; la lista aparece debajo mientras se busca (flechas + Enter, o tocar).
 * Sin materia elegida, la lista se muestra de entrada; con una ya elegida, solo al tocar el campo o escribir.
 */
export function SubjectPicker({ id, subjects, value, onChange, invalid, hint, noneLabel, onCreate, bare }: {
  /** Para un <Label htmlFor>; sin él, el campo se llama «Materia» */
  id?: string
  subjects: Subject[]
  value: string
  onChange: (id: string) => void
  invalid?: boolean
  /** Texto secundario de cada fila (p. ej. «2 clases») */
  hint?: (s: Subject) => string
  /** Si se da, «ninguna materia» (value = "") es una opción válida con este texto */
  noneLabel?: string
  /** Si se da, al final de la lista está «Crear «lo escrito»» */
  onCreate?: (name: string) => void
  /** Dentro de una fila de FieldGroup: sin borde ni icono propio (la fila ya lo tiene) */
  bare?: boolean
}) {
  const selected = subjects.find((s) => s.id === value)
  const none = noneLabel !== undefined && value === ""
  const [open, setOpen] = useState(!selected && !none && subjects.length > 0)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const uid = useId()
  const field = useRef<HTMLInputElement>(null)

  const q = norm(query.trim())
  const matches = subjects.filter((s) => norm(s.name).includes(q))
  const showNone = noneLabel !== undefined && !q
  const first = showNone ? 1 : 0
  const count = first + matches.length + (onCreate ? 1 : 0)
  const act = Math.min(active, count - 1)
  const optId = (i: number) => `${uid}-o${i}`

  const close = () => { setOpen(false); setQuery(""); setActive(0) }
  const choose = (sid: string) => { onChange(sid); close() }
  const create = () => { onCreate?.(query.trim()); close() }
  function pickAt(i: number) {
    if (showNone && i === 0) return choose("")
    if (i - first < matches.length) return choose(matches[i - first].id)
    create()
  }
  function move(step: number) {
    if (!count) return
    const i = (act + step + count) % count
    setOpen(true); setActive(i)
    requestAnimationFrame(() => document.getElementById(optId(i))?.scrollIntoView({ block: "nearest" }))
  }

  const row = (i: number, on: boolean) => cn("flex min-h-11 w-full items-center gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted", act === i && "bg-muted", on && "font-medium")

  return (
    <div className="space-y-2">
      <div className="relative">
        {bare ? null : selected && !open
          ? <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 rounded-full" style={{ backgroundColor: selected.bg, boxShadow: `0 0 0 1.5px ${selected.border}` }} />
          : <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />}
        <Input ref={field} id={id} aria-label={id ? undefined : "Materia"} role="combobox" aria-expanded={open} aria-controls={`${uid}-list`} aria-autocomplete="list"
          aria-activedescendant={open && count ? optId(act) : undefined} aria-invalid={invalid || undefined} enterKeyHint="done" autoComplete="off"
          value={open ? query : selected?.name ?? ""}
          placeholder={selected?.name ?? (none ? noneLabel : onCreate ? "Escribe para buscar o crear" : "Escribe para buscar")}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true) }}
          onBlur={() => { if (selected || none) close() }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); move(1) }
            else if (e.key === "ArrowUp") { e.preventDefault(); move(-1) }
            else if (e.key === "Enter" && open) { e.preventDefault(); if (count) pickAt(act) }
            else if (e.key === "Escape" && open && (selected || none)) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close(); field.current?.blur() }
          }}
          className={cn(bare ? BARE : "pl-9", selected && !open && "pr-9 font-medium text-ellipsis", invalid && bare && "text-destructive placeholder:text-destructive")} />
        {selected && !open && <ChevronsUpDown aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />}
      </div>

      {open && (
        // tocar la lista no le quita el foco al campo (así no se cierra antes de elegir)
        <div className={cn("animate-fade-in overflow-hidden rounded-lg border bg-card", bare && "mb-3")} onMouseDown={(e) => e.preventDefault()}>
          <ul id={`${uid}-list`} role="listbox" aria-label="Materias" className={cn("max-h-56 overflow-y-auto p-1", onCreate && "pb-0")}>
            {showNone && (
              <li role="none"><button id={optId(0)} type="button" role="option" aria-selected={none} tabIndex={-1} onClick={() => choose("")} className={cn(row(0, none), "text-muted-foreground")}>
                <Dot /><span className="min-w-0 flex-1 truncate">{noneLabel}</span>
                {none && <Check aria-hidden className="size-4 shrink-0 text-brand" />}
              </button></li>
            )}
            {matches.map((s, k) => (
              <li key={s.id} role="none"><button id={optId(first + k)} type="button" role="option" aria-selected={s.id === value} tabIndex={-1} onClick={() => choose(s.id)} className={row(first + k, s.id === value)}>
                <Dot s={s} /><span className="line-clamp-2 min-w-0 flex-1 leading-snug">{s.name}</span>
                {hint && <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{hint(s)}</span>}
                {s.id === value && <Check aria-hidden className="size-4 shrink-0 text-brand" />}
              </button></li>
            ))}
            {matches.length === 0 && (q || !onCreate) && (
              <li role="none" className="px-3 py-3 text-center text-muted-foreground">
                {subjects.length ? `Ninguna materia se llama «${query.trim()}».` : "Aún no hay materias: créalas en Materias."}
              </li>
            )}
            {onCreate && (
              <li role="none" className="sticky bottom-0 -mx-1 border-t bg-card p-1">
                <button id={optId(count - 1)} type="button" role="option" aria-selected={false} tabIndex={-1} onClick={create} className={row(count - 1, true)}>
                  <Plus aria-hidden className="size-4 shrink-0" />{query.trim() ? <>Crear «{query.trim()}»</> : "Nueva materia"}
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  )
}
