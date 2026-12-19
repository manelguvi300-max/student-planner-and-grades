"use client"

import { useEffect, useState } from "react"
import { Check, ChevronDown, Copy, Equal, Loader2, Minus, Plus, Send, Share2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PersonAvatar, colorsOf, firstName } from "@/components/amigos-parts"
import { SubjectPicker } from "@/components/subject-picker"
import { friendSchedule, lookupCode, myCode, requestFriend, sendSchedule, shareSchedule, type Found } from "@/app/actions/social"
import { CODE_RE, cleanCode, dateOf, matchSubjects, showCode, ymd, type Links, type SchedulePack } from "@/lib/social"
import type { SocialApi } from "@/lib/use-social"
import { DAYS, DAY_SHORT, clashColumns, hourLabel, minutesToLabel, nextSemesterName, subjectVars, visibleDays, type SemestersMeta, type Subject } from "@/lib/horario-data"
import { useSettings } from "@/lib/settings"
import { useSheetBack } from "@/lib/use-sheet-back"
import { cn, fmtDate } from "@/lib/utils"

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const packText = (p: SchedulePack) =>
  `${plural(p.subjects.length, "materia", "materias")} y ${plural(p.classes.length, "clase", "clases")}`
const WAIT = "No se pudo conectar. Revisa tu internet e inténtalo de nuevo."

/** Un código grande con sus dos salidas: copiarlo o mandar el enlace por donde quieras (WhatsApp, etc.). */
function CodeBox({ code, message }: { code: string | null; message: string }) {
  const [copied, setCopied] = useState(false)
  const url = code ? `${window.location.origin}/?tab=amigos&codigo=${code}` : ""
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* sin portapapeles: el código se ve y se puede escribir */ } }
  async function share() {
    if (!navigator.share) return copy(`${message} ${url}`)
    try { await navigator.share({ text: message, url }) } catch { /* cerró el menú de compartir */ }
  }
  return (
    <div className="space-y-3 rounded-xl bg-muted p-4">
      {code
        ? <p className="num select-all text-center text-2xl font-semibold tracking-wide">{showCode(code)}</p>
        : <div className="skeleton mx-auto h-8 w-44 rounded-md" role="status" aria-label="Preparando el código" />}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={!code} onClick={() => copy(showCode(code!))}>
          {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}<span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
        </Button>
        <Button type="button" className="flex-1" disabled={!code} onClick={share}><Share2 className="size-4" />Enviar enlace</Button>
      </div>
    </div>
  )
}

/** "clean" es "replace" y además borra tus materias que no vienen en el horario recibido, con sus notas, faltas y eventos. */
export type ImportSchedule = (pack: SchedulePack, mode: "add" | "replace" | "clean", from: string, links: Links, /** Crea este semestre y lo pone ahí, sin tocar el actual */ semester?: string) => void

const PX = 30 // alto de una hora: una semana corriente cabe sin desplazarse
/** La semana del horario recibido, con sus horas a escala. Tocar una clase muestra sus datos completos debajo. */
function WeekPreview({ pack, name }: { pack: SchedulePack; name: string }) {
  const { settings } = useSettings()
  const label = (m: number) => minutesToLabel(m, settings.timeFormat)
  const [picked, setPicked] = useState<string | null>(null)
  const subject = new Map(pack.subjects.map((s) => [s.id, s]))
  const classes = [...pack.classes].sort((a, b) => a.startTime - b.startTime)
  const days = visibleDays(classes.map((c) => c.day), settings.semana === "7")
  const from = Math.floor(classes[0].startTime / 60), to = Math.ceil(Math.max(...classes.map((c) => c.endTime)) / 60)
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const top = (m: number) => (m / 60 - from) * PX + 10
  const about = (c: (typeof classes)[number]) =>
    [`${DAYS[c.day]}, ${label(c.startTime)} – ${label(c.endTime)}`, c.room && `Salón ${c.room}`, c.group && `Grupo ${c.group}`].filter(Boolean).join(" · ")
  const sel = classes.find((c) => c.id === picked)

  return (
    <div data-week role="group" aria-label={`Semana de ${name}`} className="overflow-hidden rounded-xl border bg-card">
      <div className="flex border-b py-1.5 pl-12 text-center text-xs font-semibold text-muted-foreground">
        {days.map((d) => <span key={d} className="flex-1">{DAY_SHORT[d]}</span>)}
      </div>
      <div className="relative flex pl-12" style={{ height: top(to * 60) + 10 }}>
        {hours.map((h) => (
          <div key={h} aria-hidden className="absolute inset-x-0 flex h-4 -translate-y-1/2 items-center" style={{ top: top(h * 60) }}>
            <span className="num w-12 shrink-0 pr-1.5 text-right text-xs text-muted-foreground">{hourLabel(h, settings.timeFormat)}</span>
            <span className="flex-1 border-t border-border/60" />
          </div>
        ))}
        {days.map((d) => {
          const list = classes.filter((c) => c.day === d), pos = clashColumns(list)
          return (
            <div key={d} className="relative min-w-0 flex-1 border-l border-border/60">
              {list.map((c) => {
                const s = subject.get(c.subjectId), { col, cols } = pos.get(c.id)!
                const h = Math.max(((c.endTime - c.startTime) / 60) * PX - 2, 18)
                return (
                  <button key={c.id} type="button" aria-pressed={picked === c.id} aria-label={`${s?.name ?? "Clase"}, ${about(c)}`} title={s?.name}
                    onClick={() => setPicked(picked === c.id ? null : c.id)}
                    className={cn("subject-fill absolute overflow-hidden rounded-md border px-1 text-left text-xs font-semibold leading-tight hyphens-auto [overflow-wrap:anywhere] transition-[filter] hover:brightness-95 dark:hover:brightness-110",
                      cols > 1 && "grid place-items-center px-0", picked === c.id && "ring-2 ring-foreground")}
                    style={{ ...subjectVars(s), top: top(c.startTime) + 1, height: h, left: `calc(${col} * (100% - 4px) / ${cols} + 2px)`, width: `calc((100% - 4px) / ${cols} - ${col + 1 < cols ? 2 : 0}px)` }}>
                    {cols > 1 // se cruza con otra: tan angosta que el nombre se lee de lado
                      ? <span className="max-h-full truncate [writing-mode:vertical-rl]">{s?.name}</span>
                      : <span lang="es" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((h - 2) / 16.25)), overflow: "hidden" }}>{s?.name}</span>}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      {/* alto fijo: al tocar una clase nada se mueve de sitio */}
      <div aria-live="polite" className="min-h-16 border-t px-3 py-2.5">
        {sel
          ? <><p className="truncate font-semibold">{subject.get(sel.subjectId)?.name}</p><p className="text-xs text-muted-foreground">{about(sel)}</p></>
          : <p className="text-xs text-muted-foreground">Toca una clase para ver su nombre completo, hora y salón.</p>}
      </div>
    </div>
  )
}

const Dot = ({ s }: { s: Pick<Subject, "bg" | "border"> }) => <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.bg, boxShadow: `0 0 0 1.5px ${s.border}` }} />

/** Cada materia recibida y cuál es en tu horario. Cerrada si no hay nada que decidir (todas coinciden o no te queda ninguna libre). */
function Equivalences({ pack, subjects, links, setLinks }: { pack: SchedulePack; subjects: Subject[]; links: Links; setLinks: (l: Links) => void }) {
  const [open] = useState(() => Object.values(links).includes("new") && subjects.some((s) => !Object.values(links).includes(s.id)))
  const [editing, setEditing] = useState<string | null>(null) // una a la vez
  const all = pack.subjects.map((s) => links[s.id])
  const fresh = all.filter((v) => v === "new").length, skip = all.filter((v) => v === "skip").length, same = all.length - fresh - skip
  return (
    <details open={open} className="group rounded-xl border">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-medium">Equivalencias</span>
          <span aria-live="polite" className="block text-xs text-muted-foreground">{[same && `${same} ya ${same === 1 ? "la" : "las"} tienes`, fresh && plural(fresh, "nueva", "nuevas"), skip && `${skip} sin copiar`].filter(Boolean).join(" · ")}</span>
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t px-3 py-2.5">
        <p className="text-xs text-muted-foreground">¿Alguna es la misma con otro nombre? Tócala y elige la tuya: conserva su nombre, notas y faltas, y toma estas horas.</p>
        <ul className="mt-1.5 divide-y">
          {pack.subjects.map((s) => {
            const v = links[s.id], mine = subjects.find((x) => x.id === v), on = editing === s.id
            const choose = (to: string) => { setLinks({ ...links, [s.id]: to }); setEditing(null); document.getElementById(`eq-${s.id}`)?.focus({ preventScroll: true }) }
            return (
              <li key={s.id}>
                <button id={`eq-${s.id}`} type="button" aria-expanded={on} onClick={() => setEditing(on ? null : s.id)} className="flex min-h-15 w-full items-center gap-3 rounded-md px-1 py-2 text-left transition-colors hover:bg-muted">
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex items-baseline gap-2.5"><Dot s={s} /><span className={cn("min-w-0 font-medium leading-tight [overflow-wrap:anywhere]", v === "skip" && "text-muted-foreground line-through")}>{s.name}</span></span>
                    <span className="flex items-baseline gap-2.5 text-sm leading-tight text-muted-foreground">
                      <span aria-hidden className="grid w-3 shrink-0 place-items-center self-center">{mine ? <Equal className="size-3.5" /> : v === "new" ? <Plus className="size-3.5" /> : <Minus className="size-3.5" />}</span>
                      {mine ? <><span className="sr-only">Es la misma que </span><Dot s={mine} /><span className="min-w-0 text-foreground [overflow-wrap:anywhere]">{mine.name}</span></> : v === "new" ? "Se agrega como nueva" : "No se copia"}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-brand">{on ? "Cerrar" : "Cambiar"}</span>
                </button>
                {on && (
                  // Escape cierra solo esta materia, no la ventana
                  <div className="animate-fade-in space-y-3 pb-3 pt-1" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); choose(v) } }}>
                    <div className="grid grid-cols-2 gap-2">
                      {([["new", "Es nueva", Plus], ["skip", "No copiar", Minus]] as const).map(([to, text, Icon]) => (
                        <Button key={to} type="button" variant={v === to ? "default" : "outline"} aria-pressed={v === to} onClick={() => choose(to)}><Icon className="size-4" />{text}</Button>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor={`eq-buscar-${s.id}`} className="block text-sm font-medium">O es la misma que esta tuya:</label>
                      {/* sin valor: así la lista sale abierta de una vez, sin esperar a que se toque el campo */}
                      <SubjectPicker id={`eq-buscar-${s.id}`} subjects={subjects} value="" onChange={choose} hint={(x) => (x.id === v ? "Elegida" : "")} />
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </details>
  )
}

/** Lo que trae un horario compartido y cómo sumarlo al tuyo. */
function CopySchedule({ found, subjects, semesters, hasClasses, onImport }: { found: Extract<Found, { kind: "horario" }>; subjects: Subject[]; semesters: SemestersMeta; hasClasses: boolean; onImport: ImportSchedule }) {
  const [mode, setMode] = useState<"add" | "replace" | "new">("add")
  const [semester, setSemester] = useState(() => {
    const names = semesters.list.map((s) => s.name)
    let next = nextSemesterName(names[names.length - 1] ?? "")
    while (names.includes(next)) next = nextSemesterName(next)
    return next
  })
  const { pack, from } = found
  const [links, setLinks] = useState(() => matchSubjects(subjects, pack.subjects))
  const [asking, setAsking] = useState(false)
  const others = subjects.filter((s) => !Object.values(links).includes(s.id)) // tus materias que no vienen en este horario
  const name = firstName(from.name)
  if (!pack.classes.length) return <p className="rounded-xl bg-muted p-4 text-muted-foreground">{name} todavía no tiene clases en su horario.</p>
  const loose = pack.subjects.filter((s) => !pack.classes.some((c) => c.subjectId === s.id))
  const current = semesters.list.find((s) => s.id === semesters.activeId)?.name ?? "tu semestre"
  const modes = [
    ["add", `Sumarlo a ${current}`, "Las materias que ya tienes toman estas horas y las nuevas se agregan. Lo demás no cambia."],
    ...(hasClasses ? [["replace", `Reemplazar mis clases de ${current}`, others.length ? "Te preguntamos qué hacer con las materias que ya tenías." : "Tus notas y faltas no se borran."] as const] : []),
    ["new", "Agregarlo como semestre nuevo", `${current} queda guardado como está y puedes volver cuando quieras.`],
  ] as const
  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (mode === "new") onImport(pack, "replace", name, links, semester.trim())
    else if (mode === "replace" && others.length) setAsking(true)
    else onImport(pack, mode, name, links)
  }
  return (
    <form onSubmit={submit} className="animate-fade-in space-y-4">
      <div>
        <p className="font-semibold">Horario de {from.name}</p>
        <p className="text-muted-foreground">{packText(pack)}. Sin sus notas, faltas ni agenda.</p>
      </div>
      <WeekPreview pack={pack} name={name} />
      {loose.length > 0 && <p className="text-xs text-muted-foreground">También trae, sin clases en la semana: {loose.map((s) => s.name).join(", ")}.</p>}
      {subjects.length > 0 && (
        <div role="radiogroup" aria-label="Cómo copiarlo" className="divide-y overflow-hidden rounded-xl border">
          {modes.map(([v, title, sub]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => { setMode(v); setAsking(false) }} className="flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60">
              <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", mode === v ? "border-brand" : "border-input")}>{mode === v && <span className="size-2.5 animate-pop rounded-full bg-brand" />}</span>
              <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-xs text-muted-foreground">{sub}</span></span>
            </button>
          ))}
        </div>
      )}
      {mode === "new"
        ? <div className="animate-rise space-y-1.5">
            <label htmlFor="copy-semester" className="font-medium">Nombre del semestre</label>
            <Input id="copy-semester" value={semester} onChange={(e) => setSemester(e.target.value)} placeholder="Ej. 2027-1" maxLength={24} autoComplete="off" enterKeyHint="done" />
          </div>
        : subjects.length > 0 && <Equivalences pack={pack} subjects={subjects} links={links} setLinks={setLinks} />}
      <div className="sheet-actions">
        {asking && others.length > 0 ? (
          <div role="group" aria-labelledby="copy-ask" className="animate-fade-in space-y-3">
            <div>
              <p id="copy-ask" className="font-semibold">{others.length === 1 ? `¿Borrar también ${others[0].name}?` : `¿Borrar también tus otras ${others.length} materias?`}</p>
              <p className="text-sm text-muted-foreground">{others.length > 1 && `${others.slice(0, 3).map((s) => s.name).join(", ")}${others.length > 3 ? ` y ${others.length - 3} más` : ""}. `}Si {others.length === 1 ? "la borras, se va" : "las borras, se van"} con sus notas, faltas y eventos.</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {/* el foco pasa a la opción que no borra nada */}
              <Button type="button" autoFocus className="h-11" onClick={() => onImport(pack, "replace", name, links)}>No, conservar{others.length === 1 ? "la" : "las"}</Button>
              <Button type="button" variant="destructive" className="h-11" onClick={() => onImport(pack, "clean", name, links)}>Sí, borrar{others.length === 1 ? "la" : "las"}</Button>
              <Button type="button" variant="ghost" className="h-11 sm:col-span-2" onClick={() => setAsking(false)}>Cancelar</Button>
            </div>
          </div>
        ) : <Button type="submit" className="h-11 w-full" disabled={mode === "new" ? !semester.trim() : Object.values(links).every((v) => v === "skip")}>{mode === "new" ? "Crear semestre" : "Copiar a mi horario"}</Button>}
      </div>
    </form>
  )
}

/**
 * «Tengo un código»: un solo campo para los dos tipos. La app reconoce si es de una persona o de un horario, así nadie
 * tiene que saber cuál le pasaron.
 */
function Redeem({ initialCode, initialFound, api, subjects, semesters, hasClasses, onImport, onDone, label }: {
  initialCode?: string
  initialFound?: () => Promise<Found | { error: string }>
  api: SocialApi
  subjects: Subject[]
  semesters: SemestersMeta
  hasClasses: boolean
  onImport: ImportSchedule
  onDone: () => void
  label: string
}) {
  const [value, setValue] = useState(initialCode ? showCode(initialCode) : "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [found, setFound] = useState<Found | null>(null)
  const [sent, setSent] = useState(false)

  async function find(get: () => Promise<Found | { error: string }>) {
    setBusy(true); setError("")
    try {
      const r = await get()
      if ("error" in r) setError(r.error)
      else setFound(r)
    } catch { setError(WAIT) }
    setBusy(false)
  }
  // abierta desde un enlace, un envío o el menú de un amigo: se busca sola
  useEffect(() => {
    if (initialFound) void find(initialFound)
    else if (initialCode) void find(() => lookupCode(initialCode))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function change(raw: string) {
    const code = cleanCode(raw)
    // al pegarlo completo (o el enlace entero) se busca sin tocar nada más
    setValue(code.length > 4 ? showCode(code) : code)
    setError("")
    if (CODE_RE.test(code) && code !== cleanCode(value)) void find(() => lookupCode(code))
  }

  async function ask(code: string) {
    setBusy(true)
    const e = await api.run(() => requestFriend({ code }))
    setBusy(false)
    if (e) setError(e)
    else setSent(true)
  }

  if (found?.kind === "horario") return <CopySchedule found={found} subjects={subjects} semesters={semesters} hasClasses={hasClasses} onImport={onImport} />
  if (found) {
    const { person, relation } = found
    const friends = relation === "amigo" || (sent && relation === "recibida")
    const text = relation === "yo" ? "Este es tu propio código. Envíaselo a un amigo."
      : friends ? "Ya son amigos. Puedes comparar sus horarios."
      : sent || relation === "enviada" ? `Solicitud enviada. Cuando ${firstName(person.name)} la acepte, podrán ver sus horarios.`
      : relation === "recibida" ? "Te pidió ser tu amigo." : "Al aceptar, los dos verán el horario del otro. Nunca notas ni faltas."
    const asking = !sent && (relation === "nuevo" || relation === "recibida")
    return (
      <div className="animate-fade-in space-y-4">
        <div className="flex items-center gap-3">
          <PersonAvatar person={person} color={colorsOf([person.id])[person.id]} className="size-12" />
          <div className="min-w-0" role="status">
            <p className="truncate font-semibold">{person.name}</p>
            <p className="text-sm text-muted-foreground">{text}</p>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          {asking && <Button type="button" variant="ghost" onClick={() => { setFound(null); setValue("") }}>Usar otro código</Button>}
          {asking
            ? <Button type="button" disabled={busy} onClick={() => ask(cleanCode(value))}>{relation === "recibida" ? "Aceptar" : "Enviar solicitud"}</Button>
            : <Button type="button" onClick={onDone}>Listo</Button>}
        </div>
      </div>
    )
  }
  if (initialFound) return busy
    ? <div className="skeleton h-28 rounded-xl" role="status" aria-label="Cargando el horario" />
    : <p role="alert" className="text-destructive">{error}</p>
  return (
    <form onSubmit={(e) => { e.preventDefault(); void find(() => lookupCode(value)) }} className="space-y-1.5">
      <label htmlFor="codigo" className="font-medium">{label}</label>
      <div className="flex gap-2">
        {/* sin maxLength: también se puede pegar el enlace completo */}
        <Input id="codigo" value={value} onChange={(e) => change(e.target.value)} placeholder="Ej.: K7MQ-4XP2" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          aria-invalid={Boolean(error)} aria-describedby={error ? "codigo-error" : undefined} className="num uppercase placeholder:normal-case" />
        <Button type="submit" variant="outline" disabled={busy || cleanCode(value).length < 8}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}Buscar</Button>
      </div>
      {error && <p id="codigo-error" role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  )
}

/** Ventana con tu horario para compartir: un código para cualquiera o directo a un amigo. */
function ShareSchedule({ api }: { api: SocialApi }) {
  const [info, setInfo] = useState<{ code: string; expires: string } | null>(null)
  const [error, setError] = useState("")
  const [sent, setSent] = useState<Record<string, "busy" | "ok">>({})
  useEffect(() => {
    shareSchedule().then((r) => ("error" in r ? setError(r.error) : setInfo(r))).catch(() => setError(WAIT))
  }, [])
  async function send(id: string) {
    setSent((p) => ({ ...p, [id]: "busy" })); setError("")
    const r = await sendSchedule(id).catch(() => ({ error: WAIT }))
    if ("error" in r) { setError(r.error); setSent(({ [id]: _, ...rest }) => rest) } else setSent((p) => ({ ...p, [id]: "ok" }))
  }
  const s = api.social
  const colors = colorsOf(s?.friends ?? [])
  if (error && !info) return <p role="alert" className="rounded-xl bg-muted p-4">{error}</p>
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <CodeBox code={info?.code ?? null} message={`Copia mi horario en Mi semestre con el código ${info ? showCode(info.code) : ""}.`} />
        <p className="min-h-4.5 text-xs text-muted-foreground">{info && `Sirve hasta el ${fmtDate(dateOf(ymd(new Date(info.expires))))}. Lleva tu horario como está ahora.`}</p>
      </div>
      {!!s?.friends.length && (
        <section className="space-y-2">
          <h3 className="font-semibold">O envíaselo a un amigo</h3>
          <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
            {s.friends.map((id) => (
              <li key={id} className="flex min-h-14 items-center gap-3 px-3 py-1.5">
                <PersonAvatar person={s.people[id]} color={colors[id]} className="size-9" />
                <span className="min-w-0 flex-1 truncate font-medium">{s.people[id].name}</span>
                {sent[id] === "ok"
                  ? <span role="status" className="flex items-center gap-1 px-2 text-sm font-medium text-success"><Check aria-hidden className="size-4 animate-pop" />Enviado</span>
                  : <Button type="button" size="sm" variant="outline" disabled={sent[id] === "busy"} onClick={() => send(id)} aria-label={`Enviar mi horario a ${s.people[id].name}`}><Send className="size-4" />Enviar</Button>}
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </section>
      )}
    </div>
  )
}

function MyCode() {
  const [code, setCode] = useState<string | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => { myCode().then(setCode).catch(() => setError(true)) }, [])
  if (error) return <p role="alert" className="rounded-xl bg-muted p-4">{WAIT}</p>
  return <CodeBox code={code} message={`Agrégame en Mi semestre con el código ${code ? showCode(code) : ""} y comparamos horarios.`} />
}

/** Tu código y el campo para el de tu amigo. Es la ventana «Agregar amigo» y también la pantalla de Amigos cuando aún no tienes. */
export function AddFriend(props: { api: SocialApi; subjects: Subject[]; semesters: SemestersMeta; hasClasses: boolean; onImport: ImportSchedule; onDone: () => void }) {
  return (
    <div className="space-y-5">
      <section className="space-y-2">
        <h3 className="font-medium">Tu código</h3>
        <MyCode />
      </section>
      <Redeem {...props} label="¿Te pasaron un código?" />
    </div>
  )
}

export type CodeWindow = { kind: "agregar" } | { kind: "compartir" } | { kind: "codigo"; code?: string } | { kind: "copiar"; friendId: string; name: string }

const TITLES: Record<CodeWindow["kind"], [string, string]> = {
  agregar: ["Agregar amigo", "Envíale tu código o escribe el suyo."],
  compartir: ["Compartir mi horario", "Quien tenga este código puede copiar tus materias y clases. Los datos de tus profesores no se comparten."],
  codigo: ["Tengo un código", "Sirve para agregar a un amigo o copiar un horario."],
  copiar: ["Copiar horario", "Pasa sus materias y clases a tu horario."],
}

/** Las ventanas de códigos. Se abren desde Amigos, desde Horario o con un enlace. */
export function CodeDialogs({ open, window: w, onClose, onImport, ...rest }: {
  open: boolean
  window: CodeWindow
  onClose: () => void
  api: SocialApi
  subjects: Subject[]
  semesters: SemestersMeta
  hasClasses: boolean
  onImport: ImportSchedule
}) {
  useSheetBack(open, onClose)
  // con el código ya puesto (un enlace o un envío) no hay nada que escribir
  const [title, description] = w.kind === "codigo" && w.code ? ["Código de un amigo", "Mira qué te compartió antes de aceptarlo."] : TITLES[w.kind]
  const props = { ...rest, onImport, onDone: onClose }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-md sm:has-[[data-week]]:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {w.kind === "agregar" ? <AddFriend {...props} />
          : w.kind === "compartir" ? <ShareSchedule api={rest.api} />
          : w.kind === "copiar" ? <Redeem {...props} label="" initialFound={() => friendSchedule(w.friendId)} />
          : <Redeem key={w.code} {...props} initialCode={w.code} label="Código" />}
      </DialogContent>
    </Dialog>
  )
}
