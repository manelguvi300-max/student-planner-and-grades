// Amigos, grupos y planes: tipos y cálculos puros (sin base de datos ni React). Prueba: lib/social.check.ts
import type { ClassSession, ColorSwatch, Subject, Teacher } from "@/lib/horario-data"

export type Person = { id: string; name: string; image?: string }
export type Group = { id: string; name: string; ownerId: string; memberIds: string[] }
export type Answer = "si" | "no"
export type Plan = {
  id: string
  title: string
  place: string
  date: string // AAAA-MM-DD; si se repite, la primera vez
  start: number // minutos desde medianoche
  end: number
  weekly: boolean
  by: string // quién lo creó
  withId?: string // plan entre dos amigos
  groupId?: string // plan de un grupo
  answers: Record<string, Answer>
}
/** Horario que un amigo te envió y aún no has abierto o descartado. */
export type Received = { code: string; from: string; subjects: number }

export type Social = {
  me: string
  people: Record<string, Person>
  friends: string[]
  incoming: string[] // te pidieron ser amigos
  outgoing: string[] // se lo pediste tú
  groups: Group[]
  plans: Plan[]
  received: Received[]
}

/** Un rato ocupado de alguien. Sin `name`: está en tu grupo pero no es tu amigo, así que solo se sabe que está ocupado. */
export type Block = { day: number; start: number; end: number; name?: string; room?: string; group?: string }

/** Lo que viaja al compartir un horario: materias, clases y profesores. Nunca notas, faltas ni agenda. */
export type SchedulePack = { subjects: Subject[]; classes: ClassSession[]; teachers: Teacher[] }

/* ───────────── Fechas ───────────── */

export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
export const dateOf = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d) }
/** Suma días a una fecha AAAA-MM-DD */
export const addDays = (s: string, n: number) => { const d = dateOf(s); d.setDate(d.getDate() + n); return ymd(d) }
/** 0 = lunes … 6 = domingo */
export const weekdayOf = (s: string) => (dateOf(s).getDay() + 6) % 7
export const mondayOf = (s: string) => addDays(s, -weekdayOf(s))
/** Un espacio libre de la semana que se ve, sin caer en el pasado: si ya pasó, el de la semana siguiente; si va en curso, lo que queda. */
export function upcoming(date: string, start: number, end: number, today: string, min: number): { date: string; start: number; end: number } {
  const next = Math.ceil(min / 30) * 30
  if (date < today || (date === today && end - next < 30)) return { date: addDays(date, 7), start, end }
  return { date, start: date === today ? Math.max(start, next) : start, end }
}

/* ───────────── Planes ───────────── */

/** Con quién es un plan (sin ti), para mostrarlo: el grupo o la otra persona. */
export function planWith(p: Plan, s: Social): string {
  if (p.groupId) return s.groups.find((g) => g.id === p.groupId)?.name ?? "Grupo"
  return s.people[p.by === s.me ? p.withId ?? "" : p.by]?.name ?? "Un amigo"
}
export const planPeople = (p: Plan, s: Social): string[] =>
  p.groupId ? s.groups.find((g) => g.id === p.groupId)?.memberIds ?? [] : [p.by, p.withId ?? ""].filter(Boolean)

/** Planes que todavía no has respondido (los tuyos no se preguntan; los de un solo día que ya pasaron tampoco). */
export const unanswered = (s: Social, today: string) =>
  s.plans.filter((p) => p.by !== s.me && !p.answers[s.me] && (p.weekly || p.date >= today))

/** Cosas de Amigos por atender: es el número que sale en el menú. */
export const pendingCount = (s: Social, today: string) => s.incoming.length + s.received.length + unanswered(s, today).length

/** Lo que llegó desde la última vez que se miró, en una frase para el aviso. null si nada te toca a ti. */
export function news(prev: Social, next: Social, today: string): string | null {
  const first = (id: string) => next.people[id]?.name.trim().split(/\s+/)[0] || "Un amigo"
  const had = new Set(unanswered(prev, today).map((p) => p.id)), codes = new Set(prev.received.map((r) => r.code)), groups = new Set(prev.groups.map((g) => g.id))
  const list = [
    ...next.incoming.filter((id) => !prev.incoming.includes(id)).map((id) => `${first(id)} te envió una solicitud de amistad.`),
    ...next.friends.filter((id) => prev.outgoing.includes(id)).map((id) => `${first(id)} aceptó tu solicitud.`),
    ...next.groups.filter((g) => !groups.has(g.id) && g.ownerId !== next.me).map((g) => `${first(g.ownerId)} te agregó a «${g.name}».`),
    ...unanswered(next, today).filter((p) => !had.has(p.id) && groups.has(p.groupId ?? "") === !!p.groupId).map((p) => `${first(p.by)} agendó «${p.title}».`),
    ...next.received.filter((r) => !codes.has(r.code)).map((r) => `${first(r.from)} te envió su horario.`),
  ]
  return list.length > 1 ? `Tienes ${list.length} novedades en Amigos.` : list[0] ?? null
}

export type Occurrence = { plan: Plan; date: string }
/** Cada vez que ocurre un plan entre dos fechas (incluidas), en orden. */
export function occurrences(plans: Plan[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = []
  for (const plan of plans) {
    if (!plan.weekly) { if (plan.date >= from && plan.date <= to) out.push({ plan, date: plan.date }); continue }
    let d = plan.date
    if (d < from) d = addDays(from, (weekdayOf(plan.date) - weekdayOf(from) + 7) % 7)
    for (; d <= to; d = addDays(d, 7)) out.push({ plan, date: d })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.plan.start - b.plan.start)
}

/* ───────────── Comparar horarios ───────────── */

/** Franja en la que se buscan ratos libres: de 7 a 20 h. Antes o después casi nadie queda en la universidad. */
export const FREE_FROM = 7 * 60
export const FREE_TO = 20 * 60
/** Menos de esto no alcanza para verse (cubre los 10–15 min entre clase y clase). */
const MIN_GAP = 45

export type Span = { start: number; end: number }
/** Ratos en que nadie tiene nada: lo que queda de la franja al quitar lo ocupado de todos. */
export function freeSpans(busy: Span[], from = FREE_FROM, to = FREE_TO, min = MIN_GAP): Span[] {
  const out: Span[] = []
  let at = from
  for (const b of [...busy].sort((a, c) => a.start - c.start)) {
    if (Math.min(b.start, to) - at >= min) out.push({ start: at, end: Math.min(b.start, to) })
    at = Math.max(at, b.end)
  }
  if (to - at >= min) out.push({ start: at, end: to })
  return out
}

export const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim()

/** ¿Están en la misma clase? Misma materia y se cruzan en el tiempo; si los dos anotaron el grupo, tiene que ser el mismo. */
export function sameClass(a: Block, b: Block) {
  if (!a.name || !b.name || a.day !== b.day || a.start >= b.end || b.start >= a.end || norm(a.name) !== norm(b.name)) return false
  return !a.group || !b.group || norm(a.group) === norm(b.group)
}

export type Placed = Span & {
  /** Una clase… */ block?: Block
  /** …o un plan */ plan?: Plan
  /** Posición (en la lista de personas) de quienes están en esa clase */ who: number[]
  /** Columna, cuántas tiene su grupo de cruces y cuántas ocupa esta. Sin cruces: 0, 1 y 1 (todo el ancho) */
  col: number; cols: number; span: number
}
/**
 * Acomoda lo de todos en un día. Cada cosa ocupa todo el ancho, como en tu horario; solo lo que se cruza se reparte el
 * espacio, y ahí cada persona conserva su lado. Una clase que comparten varios es un solo bloque.
 */
export function placeDay(people: Block[][], day: number, plans: Plan[] = []): Placed[] {
  const lanes = people.map((list) => list.filter((b) => b.day === day))
  const used = new Set<Block>()
  const items: Placed[] = plans.map((plan) => ({ plan, start: plan.start, end: plan.end, who: [], col: 0, cols: 1, span: 1 }))
  lanes.forEach((list, lane) => list.forEach((block) => {
    if (used.has(block)) return
    const it: Placed = { block, start: block.start, end: block.end, who: [lane], col: 0, cols: 1, span: 1 }
    for (let next = lane + 1; next < lanes.length; next++) {
      const match = lanes[next].find((b) => !used.has(b) && sameClass(block, b))
      if (!match) continue
      used.add(match); it.who.push(next); it.start = Math.min(it.start, match.start); it.end = Math.max(it.end, match.end)
    }
    items.push(it)
  }))
  const owner = (p: Placed) => p.who[0] ?? people.length // los planes, al final
  const cross = (a: Span, b: Span) => a.start < b.end && b.start < a.end
  items.sort((a, b) => a.start - b.start || owner(a) - owner(b))

  let group: Placed[] = [], ends: number[] = [], groupEnd = -1
  const close = () => {
    if (group.length > 1) {
      const owners = [...new Set(group.map(owner))].sort((a, b) => a - b)
      const sided = owners.length === ends.length && !group.some((a) => group.some((b) => a !== b && owner(a) === owner(b) && cross(a, b)))
      for (const p of group) { p.cols = ends.length; if (sided) p.col = owners.indexOf(owner(p)) }
      // con tres o más, quien tenga hueco al lado lo aprovecha
      for (const p of group) {
        const open = (c: number) => c >= 0 && c < p.cols && !group.some((q) => q !== p && cross(p, q) && c >= q.col && c < q.col + q.span)
        while (open(p.col + p.span)) p.span++
        while (open(p.col - 1)) { p.col--; p.span++ }
      }
    }
    group = []; ends = []
  }
  for (const p of items) {
    if (group.length && p.start >= groupEnd) close()
    const at = ends.findIndex((e) => e <= p.start)
    p.col = at < 0 ? ends.length : at
    ends[p.col] = p.end
    group.push(p)
    groupEnd = Math.max(group.length > 1 ? groupEnd : -1, p.end)
  }
  close()
  return items
}

/** Cuántas clases de la semana comparten todos (dos o más personas en la misma clase cuentan una vez). */
export function togetherCount(people: Block[][]): number {
  const seen: Block[] = []
  people.forEach((list, i) => list.forEach((b) => {
    if (seen.some((s) => sameClass(s, b))) return
    if (people.some((other, j) => j !== i && other.some((o) => sameClass(b, o)))) seen.push(b)
  }))
  return seen.length
}

/** Qué está haciendo alguien ahora, según sus clases de hoy. */
export function statusNow(blocks: Block[], day: number, now: number): { busy: boolean; until?: number; none?: boolean } {
  const today = blocks.filter((b) => b.day === day).sort((a, b) => a.start - b.start)
  if (!today.length) return { busy: false, none: true }
  let cur = today.find((b) => b.start <= now && now < b.end)
  if (!cur) return { busy: false, until: today.find((b) => b.start > now)?.start }
  // clases seguidas (o con el descanso de siempre): ocupado hasta la última
  for (const b of today) if (b.start >= cur.start && b.start <= cur.end + 15 && b.end > cur.end) cur = { ...cur, end: b.end }
  return { busy: true, until: cur.end }
}

/** Un color por persona: siempre el mismo para ella (sale de su id) y distinto dentro de lo que se está viendo. */
export function personColors<T>(ids: string[], palette: T[]): Record<string, T> {
  const taken = new Set<number>()
  const out: Record<string, T> = {}
  for (const id of ids) {
    let h = 0
    for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0
    let i = h % palette.length
    for (let k = 0; k < palette.length && taken.has(i); k++) i = (i + 5) % palette.length // 5 y no 1: tonos alejados (12 colores)
    taken.add(i)
    if (taken.size === palette.length) taken.clear()
    out[id] = palette[i]
  }
  return out
}

/* ───────────── Copiar un horario ───────────── */

/**
 * Qué es cada materia recibida en tu horario: el id de una tuya (equivalentes, aunque se llamen distinto), "new" para
 * crearla o "skip" para no traerla.
 */
export type Links = Record<string, string>
/** Para empezar: equivalen las que se llaman igual; el resto son nuevas. */
export const matchSubjects = (mine: SchedulePack["subjects"], got: SchedulePack["subjects"]): Links =>
  Object.fromEntries(got.map((s) => [s.id, mine.find((x) => norm(x.name) === norm(s.name))?.id ?? "new"]))

/**
 * Suma un horario recibido al tuyo. Las equivalentes conservan su nombre, notas y faltas, y toman las horas recibidas; las
 * nuevas se crean. "replace" quita todas tus clases; "add" conserva las de tus otras materias y no repite las iguales.
 */
export function mergeSchedule(mine: SchedulePack, got: SchedulePack, mode: "add" | "replace", palette: ColorSwatch[], links: Links = matchSubjects(mine.subjects, got.subjects)): SchedulePack {
  const teachers = [...mine.teachers], subjects = [...mine.subjects]
  const teacherId = new Map<string, string>(), subjectId = new Map<string, string>()
  const wanted = got.subjects.filter((s) => links[s.id] !== "skip")
  const used = new Set([...wanted.flatMap((s) => s.teacherIds ?? []), ...got.classes.filter((c) => links[c.subjectId] !== "skip").map((c) => c.teacherId)])
  for (const t of got.teachers.filter((t) => used.has(t.id))) {
    const same = teachers.find((x) => norm(x.name) === norm(t.name))
    if (same) { teacherId.set(t.id, same.id); continue }
    const id = crypto.randomUUID()
    teachers.push({ ...t, id }); teacherId.set(t.id, id)
  }
  for (const s of wanted) {
    const ids = (s.teacherIds ?? []).map((t) => teacherId.get(t)).filter((t): t is string => !!t)
    const i = subjects.findIndex((x) => x.id === links[s.id])
    if (i >= 0) {
      subjectId.set(s.id, subjects[i].id)
      if (ids.length) subjects[i] = { ...subjects[i], teacherIds: [...new Set([...(subjects[i].teacherIds ?? []), ...ids])] }
      continue
    }
    const id = crypto.randomUUID()
    const free = subjects.some((x) => x.bg === s.bg) ? palette.find((c) => !subjects.some((x) => x.bg === c.bg)) : undefined
    subjects.push({ ...s, id, bg: free?.bg ?? s.bg, border: free?.border ?? s.border, teacherIds: ids })
    subjectId.set(s.id, id)
  }
  const same = (a: ClassSession, b: ClassSession) => a.subjectId === b.subjectId && a.day === b.day && a.startTime === b.startTime && a.endTime === b.endTime
  const incoming = got.classes.flatMap((c) => {
    const sid = subjectId.get(c.subjectId)
    return sid ? [{ ...c, id: crypto.randomUUID(), subjectId: sid, teacherId: c.teacherId ? teacherId.get(c.teacherId) : undefined }] : []
  })
  // de una equivalente solo quedan las clases que coinciden: sus otras horas las cambia el horario recibido
  const classes = mode === "replace" ? [] : mine.classes.filter((c) => !incoming.some((x) => x.subjectId === c.subjectId) || incoming.some((x) => same(x, c)))
  for (const c of incoming) if (!classes.some((x) => same(x, c))) classes.push(c)
  return { subjects, classes, teachers }
}

/* ───────────── Códigos ───────────── */

/** "k7mq 4xp2" → "K7MQ4XP2"; también acepta el enlace completo. Sin 0/O ni 1/I, que se confunden al copiarlos a mano. */
export function cleanCode(raw: string): string {
  const inLink = /[?&]codigo=([^&\s]+)/i.exec(raw)?.[1]
  return (inLink ?? raw).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)
}
export const CODE_RE = /^[A-HJ-NP-Z2-9]{8}$/
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`
