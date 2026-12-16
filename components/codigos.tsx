"use client"

import { useEffect, useState } from "react"
import { Check, Copy, Loader2, Send, Share2 } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PersonAvatar, colorsOf, firstName } from "@/components/amigos-parts"
import { friendSchedule, lookupCode, myCode, requestFriend, sendSchedule, shareSchedule, type Found } from "@/app/actions/social"
import { CODE_RE, cleanCode, dateOf, showCode, ymd, type SchedulePack } from "@/lib/social"
import type { SocialApi } from "@/lib/use-social"
import { useSheetBack } from "@/lib/use-sheet-back"
import { cn, fmtDate } from "@/lib/utils"

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const packText = (p: SchedulePack) =>
  [plural(p.subjects.length, "materia", "materias"), plural(p.classes.length, "clase", "clases"), p.teachers.length ? plural(p.teachers.length, "profesor", "profesores") : ""].filter(Boolean).join(", ").replace(/, ([^,]*)$/, " y $1")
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
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={!code} onClick={() => copy(showCode(code!))}>
          {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />}<span aria-live="polite">{copied ? "Copiado" : "Copiar"}</span>
        </Button>
        <Button type="button" className="flex-1" disabled={!code} onClick={share}><Share2 className="size-4" />Enviar enlace</Button>
      </div>
    </div>
  )
}

export type ImportSchedule = (pack: SchedulePack, mode: "add" | "replace", from: string) => void

/** Lo que trae un horario compartido y cómo sumarlo al tuyo. */
function CopySchedule({ found, hasClasses, onImport }: { found: Extract<Found, { kind: "horario" }>; hasClasses: boolean; onImport: ImportSchedule }) {
  const [mode, setMode] = useState<"add" | "replace">("add")
  const { pack, from } = found
  const name = firstName(from.name)
  if (!pack.classes.length) return <p className="rounded-xl bg-muted p-4 text-muted-foreground">{name} todavía no tiene clases en su horario.</p>
  return (
    <div className="animate-fade-in space-y-4">
      <div>
        <p className="font-semibold">Horario de {from.name}</p>
        <p className="text-muted-foreground">{packText(pack)}. Sin sus notas, faltas ni agenda.</p>
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {pack.subjects.map((s) => (
          <li key={s.id} className="subject-fill max-w-full truncate rounded-md border px-2 py-0.5 text-xs font-medium" style={{ "--sbg": s.bg, "--sb": s.border } as React.CSSProperties}>{s.name}</li>
        ))}
      </ul>
      {hasClasses && (
        <div role="radiogroup" aria-label="Cómo copiarlo" className="divide-y overflow-hidden rounded-xl border">
          {([["add", "Sumarlo al mío", "Conservas tus clases y se agregan las que no tienes."], ["replace", "Reemplazar mis clases", "Tus materias, notas y faltas no se borran."]] as const).map(([v, title, sub]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)} className="flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/60">
              <span aria-hidden className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", mode === v ? "border-brand" : "border-input")}>{mode === v && <span className="size-2.5 animate-pop rounded-full bg-brand" />}</span>
              <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-xs text-muted-foreground">{sub}</span></span>
            </button>
          ))}
        </div>
      )}
      <Button type="button" className="h-11 w-full" onClick={() => onImport(pack, hasClasses ? mode : "replace", name)}>Copiar a mi horario</Button>
    </div>
  )
}

/**
 * «Tengo un código»: un solo campo para los dos tipos. La app reconoce si es de una persona o de un horario, así nadie
 * tiene que saber cuál le pasaron.
 */
function Redeem({ initialCode, initialFound, api, hasClasses, onImport, onDone, label }: {
  initialCode?: string
  initialFound?: () => Promise<Found | { error: string }>
  api: SocialApi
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

  if (found?.kind === "horario") return <CopySchedule found={found} hasClasses={hasClasses} onImport={onImport} />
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
export function AddFriend(props: { api: SocialApi; hasClasses: boolean; onImport: ImportSchedule; onDone: () => void }) {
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
  compartir: ["Compartir mi horario", "Quien tenga este código puede copiar tus materias, clases y profesores."],
  codigo: ["Tengo un código", "Sirve para agregar a un amigo o copiar un horario."],
  copiar: ["Copiar horario", "Pasa sus materias y clases a tu horario."],
}

/** Las ventanas de códigos. Se abren desde Amigos, desde Horario o con un enlace. */
export function CodeDialogs({ open, window: w, onClose, onImport, ...rest }: {
  open: boolean
  window: CodeWindow
  onClose: () => void
  api: SocialApi
  hasClasses: boolean
  onImport: ImportSchedule
}) {
  useSheetBack(open, onClose)
  // con el código ya puesto (un enlace o un envío) no hay nada que escribir
  const [title, description] = w.kind === "codigo" && w.code ? ["Código de un amigo", "Mira qué te compartió antes de aceptarlo."] : TITLES[w.kind]
  const props = { ...rest, onImport, onDone: onClose }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] gap-5 overflow-y-auto sm:max-w-md">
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
