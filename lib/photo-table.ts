/* ───────────── Entender la oferta de una foto ─────────────
 * Recibe los textos ya derechos (lib/ocr.ts) y arma las materias. Cada universidad publica la oferta a su manera, así que no
 * se supone ningún formato: se prueban varias formas de leerla (tabla con líneas, tabla separada por espacios, horario de la
 * semana y fichas) y se queda la que entiende más grupos completos. Lo que se repite en la oferta corrige letras sueltas, y lo
 * que no cuadra queda marcado con «check» para que la persona lo mire. */

import type { Sheet, Word } from "./ocr"
import type { PCourse, PdfItem, PGroup, PSession } from "./schedule-planner"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { PX, lineHits, rules } from "./ocr.ts"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { finish, franja, letters, looksCode, parseCards, parseRanges, parseSchedule } from "./schedule-planner.ts"

export type PhotoPage = { id: string; words: Word[]; sheet?: Sheet }

/* ───────────── Texto ───────────── */

const bare = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0
/** Letras que hay que cambiar para pasar de una palabra a otra. */
function edits(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))); row = next }
  return row[b.length]
}
const DAYS = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"], DAYS_OUT = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"]
const TO_DIGIT: Record<string, string> = { O: "0", o: "0", Q: "0", D: "0", I: "1", l: "1", "|": "1", i: "1", "!": "1", Z: "2", S: "5", s: "5", G: "6", B: "8" }
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "5": "S", "8": "B", "2": "Z", "6": "G" }
const digits = (t: string) => t.replace(/[OoQIl|!ZSsB]/g, (c) => TO_DIGIT[c])

/** Corrige lo que se suele confundir al leer: «O8:0O - 1O:OO», «7:008:50», «Viermes». */
export function fixCell(t: string): string {
  let s = t.replace(/[—–−~_]/g, "-").replace(/[：;]/g, ":").replace(/(?<=\d)[.:]{2,}(?=\d)/g, ":").replace(/\s+/g, " ").trim()
    .replace(/(?<![\p{L}\d])(?=\S*\d)[\doOIl]{1,2}[:.][\doOIlS]{2}(?![\p{L}\d])/gu, digits).replace(/(?<![\p{L}\d])[\doOIl]{1,2}:[oO]{2}(?![\p{L}\d])/gu, digits).replace(/(?<=\d\s?)([ap])\s?[.,]?\s?m\s?[.,]?(?!\p{L})/giu, "$1.m.")
  const timeish = s.replace(/([ap])\.?\s?[mnr]\.?(?!\p{L})/giu, "").replace(/\ba\b/g, "-")
  if (!/^[A-NP-Z]{2}/.test(s) && /^[\dOoQIl|!ZSsB:.,\s-]+$/.test(timeish) && (timeish.match(/\d/g) ?? []).length >= 2 && /[-:]/.test(timeish)) {
    const v = digits(s.replace(/([ap])\.?\s?[mnr]\.?(?!\p{L})/giu, "\u0001$1")).replace(/\u0001(.)/g, " $1m").replace(/(\d)[,.](\d\d)(?!\d)/g, "$1:$2").replace(/\s+/g, " ")
      .replace(/(\d{1,2}:\d{2}(?: [ap]m)?) ?(?=\d{1,2}:\d{2})/gi, "$1 - ")
    if (clock(v).some((k) => k.s !== undefined)) s = v // «B-205» se parece a una hora, pero no lo es
  }
  s = s.replace(/(lunes|martes|mi[eé]rcoles|jueves|viernes)([ay])(?!\p{L})/giu, "$1 $2").replace(/(lunes|martes|mi[eé]rcoles|jueves) [eco3](?![\p{L}\d:.])/giu, "$1 a")
  return s.replace(/\p{L}{5,}/gu, (w) => { const b = bare(w), i = DAYS.findIndex((d) => (Math.abs(d.length - b.length) < 2 && edits(b, d) <= (d.length > 6 ? 2 : 1)) || edits(b.replace(/rn/g, "m"), d.replace("rn", "m")) < 2); return i < 0 || b === DAYS[i] ? w : DAYS_OUT[i] })
}

type Tok = { d?: number[]; s?: number; e?: number; y?: number } // días, franja (s y e) u hora suelta (solo s)
const DAY_RE = String.raw`(?<!\p{L})(?:lun(?:es)?|mar(?:tes)?|mi[eé](?:r(?:c(?:oles)?)?)?|jue(?:v(?:es)?)?|vie(?:r(?:nes)?)?|s[aá]b(?:ado)?|dom(?:ingo)?|lu|ma|mi|mc|mr|ju|jv|vi|vn|sa|sb|do)(?!\p{L})\.?`
const COMPACT = String.raw`(?<![\p{L}\d])(?:(?:L|MI|Mi|MA|Ma|M|W|X|I|J|V|S)[\s,\-/y]{0,3}){1,6}(?!\p{L})`
const AP = String.raw`(?:\s?[ap]\.?\s?m\.?(?!\p{L}))`
const HOUR = String.raw`(?:\d{1,2}[:.h]\d{2}|\d{4}|\d{1,2})`
const DAY_G = new RegExp(DAY_RE, "giu"), DAY_SEP = String.raw`\s*(?:,|/|-|y|e|[aàá]|al|hasta)\s*`
const TOKENS = new RegExp(`(?<days>${DAY_RE}(?:(?:${DAY_SEP}|\\s+)${DAY_RE})*)|(?<range>(?<!\\d)${HOUR}${AP}?\\s*(?:-|a|al|hasta|to)\\s*${HOUR}${AP}?(?!\\d))|(?<hour>(?<!\\d)(?:\\d{1,2}[:.h]\\d{2}${AP}?|\\d{1,2}${AP}|\\d{4}(?!\\d)))`, "giu")
const dayNo = (w: string) => { const b = bare(w); return b[0] === "l" ? 0 : b[0] === "j" ? 3 : b[0] === "v" ? 4 : b[0] === "s" ? 5 : b[0] === "d" ? 6 : /^m[icr]|^[wxi]/.test(b) ? 2 : 1 }
/** «Lunes a Viernes» son cinco días; «Lunes y Viernes», dos. */
const between = (list: number[], t: string) => (list.length === 2 && list[0] < list[1] && (/\p{L}\.?\s+([aàá]|al|hasta)\s+\p{L}/iu.test(t) || /^l\p{L}*\.?\s*-\s*[vs]\p{L}*\.?$/iu.test(t.trim())) ? Array.from({ length: list[1] - list[0] + 1 }, (_, i) => list[0] + i) : list)

/** Días y horas de un texto, en orden: «Lunes a Viernes 7-9», «LMV 0700-0850», «Mc. 10 a 12 m». */
export function clock(text: string): Tok[] {
  const t = text.replace(/\d{1,4}[/-]\d{1,2}[/-]\d{2,4}|(?<!\d)20[2-3]\d\s*-\s*[I1l]{1,3}(?!\p{L}|\d)|(?<!\d)202\d(?!\d)/gu, " ") // fechas y periodos («10/06/2026», «2026-1»)
    .replace(/(\d{1,2}:\d{2}):\d{2}/g, "$1").replace(/(?<!\d)(1[3-9]|2[0-3])((?:[:.]\d{2})?)\s?[ap]\.?\s?m\.?/gi, "$1$2").replace(/(?<!\d)12((?:[:.]\d{2})?)\s?p?\.?\s?m\.?(?!\p{L})/giu, (_, m) => "12" + (m || ":00"))
  const out: Tok[] = []
  for (const { 0: all, groups: g } of t.matchAll(TOKENS)) {
    if (g!.days) out.push({ d: between([...all.matchAll(DAY_G)].map((x) => dayNo(x[0])), all) })
    else if (g!.range) { const r = parseRanges(all)[0]; if (r) out.push({ s: r[0], e: r[1] }) }
    else {
      const m = /^(\d{1,2})(?:[:.h](\d{2}))?\s*([ap])?/i.exec(/^\d{4}$/.test(all) ? `${all.slice(0, 2)}:${all.slice(2)}` : all.replace(/^(\d{1,2})(?=\s?[ap])/i, "$1:00"))!, h = +m[1] + (/p/i.test(m[3] ?? "") && +m[1] < 12 ? 12 : 0), mm = +(m[2] ?? 0)
      if (h < 24 && mm < 60) out.push({ s: h * 60 + mm })
    }
  }
  // días con una sola letra («LMV», «M-J»): solo si casi no hay más palabras
  if (!out.some((x) => x.d) && letters(t.replace(TOKENS, " ")) <= 6) {
    const c = new RegExp(COMPACT, "u").exec(t.replace(/(?<=\d\s?)[ap]\.?\s?m\b\.?/gi, (x) => " ".repeat(x.length)))
    if (c) {
      const list = [...c[0].matchAll(/MI|Mi|MA|Ma|[LMWXIJVS]/g)].map((x) => dayNo(x[0])), days = { d: between([...new Set(list.map((d, i) => (d === 1 && list[i - 1] === 1 ? 2 : d)))], c[0]) }
      if (/\d/.test(t.slice(0, c.index))) out.push(days); else out.unshift(days)
    }
  }
  return out
}

/* ───────────── Encabezado ───────────── */

type Kind = "code" | "name" | "group" | "room" | "teacher" | "mod" | "day" | "time" | "start" | "end" | "other"
type Cell = { t: string; x0: number; x1: number; y: number; q: number }
type Head = { kind: Kind; x: number; x0: number; x1: number; rank: number; d?: number }
const mid = (c: { x0: number; x1: number }) => (c.x0 + c.x1) / 2
// El orden importa: gana la primera que coincida. El número desempata cuando dos columnas parecen lo mismo.
const HEADS: [RegExp, Kind, number][] = [
  [/docente|profesor|instructor|catedratico|maestro/, "teacher", 1],
  [/aula|salon|^sala\b|lugar|ubicacion|espacio/, "room", 1],
  [/^hora\s*(de\s*)?(ini|entr)|^inicio$|^desde$|^h\.? ?ini/, "start", 1], [/^hora\s*(de\s*)?(fin|sal|term)|^fin(al)?$|^hasta$|^h\.? ?fin/, "end", 1],
  [/fecha|periodo|^cr(e|$)|^uc$|cupo|capacidad|inscrit|matricul|disponib|^tip|^niv|semestre|^sem\b|jornada|^sede|campus|facultad|departamento|^depto|programa\b|escuela|carrera|descripc|contenido|observ|valor|semanal|total|intensidad|^no\.?$|^#$|^item|estado|^plan|^p$|actividad|componente/, "other", 0],
  [/^(cod|clave|sigla|id\b|id\.|catalogo)/, "code", 2], [/^(nrc|crn)/, "code", 1],
  [/^(gpr|grupos?|gru|grp?|gr\.?|secc?(ion)?\.?|paralelo|par\.?|sec\.?|comision|g)$/, "group", 2],
  [/asignatura|materia/, "name", 3], [/nombre/, "name", 2], [/^cursos?$/, "name", 1],
  [/^(m|mod(alidad|o)?\.?)$|^turno$/, "mod", 1], [/^dias?$/, "day", 1], [/^(dias? y horas?|horarios?|horas?|franja|dia\/hora)$/, "time", 1],
]
const HEAD_WORDS = ["codigo", "nombre", "asignatura", "materia", "curso", "grupo", "seccion", "docente", "profesor", "horario", "salon", "lugar", "aula", "modalidad", "creditos", "cupos", "inicio", "hasta", "desde", "paralelo", "departamento", "actividad", "facultad", "periodo"]
function headKind(text: string): { kind: Kind; rank: number; d?: number } | null {
  text = text.replace(/^(\p{L}{2,9}\.?),?\s+\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?$/u, "$1") // «Lun 1/02»: el día, sin la fecha
  if (text.length > 42 || clock(text).some((k) => k.s !== undefined)) return null
  // una letra mal leída («Asignatuna») se entiende igual
  const b = bare(fixCell(text.replace(/(?<=\p{L})[01](?=\p{L}|$)/gu, (c) => TO_LETTER[c]))).replace(/[*:()]/g, " ").replace(/\s+/g, " ").trim().replace(/\p{L}{5,}/gu, (w) => (HEAD_WORDS.includes(w) ? w : HEAD_WORDS.find((h) => h.length > 4 && edits(w, h) === 1) ?? w))
  const d = /^(lu|lun|lunes|ma|mar|martes|mi|mie|mier|miercoles|ju|jue|jueves|vi|vie|viernes|sa|sab|sabado)\.?( \d{1,2})?$/.exec(b)
  if (d) return { kind: "day", rank: 3, d: dayNo(d[1]) }
  for (const [re, kind, rank] of HEADS) if (re.test(b)) return { kind, rank }
  return null
}

/** Los textos de una foto, por renglones. Un encabezado con varias columnas pegadas («LUNES MARTES») se separa. */
function rowsOf(words: Word[]): Cell[][] {
  const rows = new Map<number, Cell[]>()
  for (const w of words) {
    const parts = w.t.split(" "), kinds = parts.length > 1 ? parts.map(headKind) : [], cells: Cell[] = []
    if (kinds.length && kinds.every(Boolean)) {
      const k = (w.x1 - w.x0) / w.t.length
      let at = 0
      parts.forEach((p, i) => {
        const x0 = w.x0 + at * k, l = cells.at(-1)
        at += p.length + 1
        if (l && kinds[i]!.d === undefined && (kinds[i]!.kind === kinds[i - 1]!.kind || /^(nombre|hora|fecha|id\.?|tipo)$/i.test(parts[i - 1]))) { l.t += " " + p; l.x1 = x0 + p.length * k } else cells.push({ t: p, x0, x1: x0 + p.length * k, y: w.y, q: w.q })
      })
    } else cells.push({ t: w.t, x0: w.x0, x1: w.x1, y: w.y, q: w.q })
    rows.set(w.y, [...(rows.get(w.y) ?? []), ...cells])
  }
  return [...rows].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x0 - b.x0))
}

/** «L M MI J V S»: días de una letra, aunque alguna se haya leído mal. */
function daySeq(r: Cell[]): Map<Cell, number> | null {
  const one = r.filter((c) => /^[\p{L}\d|]{1,2}\.?$/u.test(c.t)), want = [/^[L1I|]$/i, /^MA?$/i, /^(M|MI|X|W|I|MC|1)$/i, /^J$/i, /^V$/i, /^S$/i]
  let n = 0, at = 0
  for (let s = 0; s + 4 < one.length; s++) { const m = want.filter((re, i) => one[s + i] && re.test(one[s + i].t.replace(".", ""))).length; if (m > n) { n = m; at = s } }
  return n >= 4 ? new Map(one.slice(at, at + 6).map((c, i) => [c, i])) : null
}

type Header = { cols: Head[]; y: number; top: number }
/** El encabezado de la tabla: el renglón con más columnas conocidas, con lo que tenga encima o debajo en la misma celda. */
function headOf(rows: Cell[][]): Header | null {
  let at = -1, cols: Head[] = [], best = 2
  rows.forEach((r, i) => {
    const seq = daySeq(r), list = r.map((c): Head => { const d = seq?.get(c), k = d !== undefined ? { kind: "day" as Kind, rank: 3, d } : headKind(c.t); return { kind: "other", rank: -1, ...k, x: mid(c), x0: c.x0, x1: c.x1 } })
    const known = list.filter((c) => c.rank >= 0), n = new Set(known.map((c) => c.kind + (c.d ?? ""))).size
    if (n > best && known.length >= list.length * 0.5) { at = i; cols = list; best = n }
  })
  if (at < 0) return null
  const y = rows[at][0].y
  let low = y, top = y
  for (const r of rows) {
    const dy = r[0].y - y
    if (!dy || Math.abs(dy) > 15 || r.some((c) => /\d/.test(c.t) || looksCode(c.t))) continue
    for (const c of r) {
      const over = cols.filter((h) => Math.min(h.x1, c.x1) - Math.max(h.x0, c.x0) > 0)
      if (over.length > 1) continue
      const [h] = over, own = h && rows[at].find((o) => mid(o) === h.x)
      if (!h) { const k = headKind(c.t); if (!k) continue; cols.push({ ...k, x: mid(c), x0: c.x0, x1: c.x1 }) }
      else {
        if (!own || h.d !== undefined || Math.abs(dy) > 12.5) continue
        const k = headKind(dy > 0 ? `${c.t} ${own.t}` : `${own.t} ${c.t}`)
        if (k && (k.kind !== h.kind || h.rank < 0)) Object.assign(h, k)
      }
      low = Math.min(low, r[0].y); top = Math.max(top, r[0].y)
    }
  }
  cols.sort((a, b) => a.x - b.x)
  for (const kind of ["name", "code", "group", "day", "time"] as Kind[]) // dos columnas para lo mismo: gana la de nombre más claro
    for (const c of cols.filter((c) => c.kind === kind && c.d === undefined).sort((a, b) => b.rank - a.rank).slice(1)) c.kind = (kind === "name" || kind === "code") && c.rank === 1 && !cols.some((x) => x.kind === "group") ? "group" : "other"
  return { cols, y: low, top }
}

/* ───────────── Tabla ───────────── */

type Col = Head & { a: number; b: number } // a, b: dónde empieza y termina la columna
type Block = { id: string; y0: number; y1: number; lines: Cell[] } // una celda, con sus renglones
type Slice = { y0: number; y1: number; at: Map<Col, Block> }
const inCol = (c: Cell, k: { a: number; b: number }) => mid(c) > k.a && mid(c) <= k.b

/** Columnas: por las líneas de la tabla, por los espacios en blanco y, si un texto los tapa, por donde menos estorbe. */
function columnsOf(raw: Cell[], head: Head[], vs: number[]): { cols: Col[]; cells: Cell[] } {
  let cells = raw
  const x0 = Math.min(...cells.map((c) => c.x0), ...head.map((h) => h.x0)) - 3, x1 = Math.max(...cells.map((c) => c.x1), ...head.map((h) => h.x1)) + 3, n = Math.ceil(x1 - x0) + 1, cover = new Float32Array(n)
  for (const c of cells) for (let i = Math.max(0, Math.floor(c.x0 - x0 + 0.5)); i < Math.min(n, c.x1 - x0 - 0.5); i++) cover[i]++
  const cuts = [x0, ...vs.filter((v) => v > x0 + 3 && v < x1 - 3), x1], ok = Math.floor(new Set(cells.map((c) => c.y)).size * 0.02)
  const cut = (x: number) => { cuts.push(x); cuts.sort((p, q) => p - q) }
  for (let i = 0; i < n; i++) {
    if (cover[i] > ok) continue
    let e = i
    while (e < n && cover[e] <= ok) e++
    const m = x0 + (i + e) / 2, L = Math.max(x0, ...cuts.filter((c) => c <= m)), R = Math.min(x1, ...cuts.filter((c) => c > m))
    const boxed = vs.includes(L) && vs.includes(R) && head.filter((h) => h.x > L && h.x < R).length < 2
    if (e - i >= 2 && m - L >= 3 && R - m >= 3 && !boxed) cut(m)
    i = e
  }
  for (let i = 1; i < head.length; i++) {
    const p = head[i - 1], q = head[i]
    if (cuts.some((c) => c > p.x && c < q.x)) continue
    let best = -Infinity, at = q.x0 - 2
    for (let x = Math.ceil(p.x); x < q.x; x++) { const v = -(cover[Math.round(x - x0)] ?? 0) - (x > p.x1 && x < q.x0 ? 0 : 0.5); if (v > best) { best = v; at = x } }
    cut(at)
  }
  cells = raw.flatMap((c) => splitAt(c, cuts))
  let cols = cuts.slice(1).map((b, i): Col => { const a = cuts[i]; return { kind: "other", rank: -2, x: (a + b) / 2, x0: a, x1: b, ...head.find((h) => h.x > a && h.x <= b), a, b } })
  const has = (c: Col) => cells.some((w) => inCol(w, c))
  // un encabezado sin datos debajo y, al lado, datos sin encabezado: son la misma columna
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i]
    if (c.rank === -2 || has(c)) continue
    const j = [i + 1, i - 1].filter((j) => cols[j]?.rank === -2 && has(cols[j])).sort((p, q) => Math.abs(cols[p].x - c.x) - Math.abs(cols[q].x - c.x))[0]
    if (j === undefined) continue
    cols[i] = { ...c, a: Math.min(c.a, cols[j].a), b: Math.max(c.b, cols[j].b) }
    cols = cols.filter((_, k) => k !== j); i = -1
  }
  // un encabezado sin datos y los suyos metidos en la columna de al lado («Cálculo Diferencial 01»): se parte por donde menos estorbe
  for (const [i, c] of cols.entries()) for (const n of [cols[i - 1], cols[i + 1]]) {
    if (c.rank < 0 || !n || n.rank < 0 || has(c) || !has(n)) continue
    const right = n.a < c.a, from = Math.ceil(right ? n.x : n.a + 2), to = right ? n.b - 2 : n.x
    let best = Infinity, at = 0
    for (let x = from; x < to; x++) { const v = cover[Math.round(x - x0)] - (right ? 1 : -1) * x * 1e-4; if (v < best) { best = v; at = x } }
    const split = cells.flatMap((w) => splitAt(w, [at])), mine = { ...c, a: right ? at : c.a, b: right ? c.b : at }
    if (best < 2 && fits(split, mine, c.kind)) { cells = split; if (right) n.b = at; else n.a = at; Object.assign(c, mine) }
  }
  return { cols: cols.filter(has), cells }
}

/** Dos columnas leídas de un tirón («01 P») se separan por el espacio más cercano a la línea que las divide. */
function splitAt(c: Cell, cuts: number[]): Cell[] {
  const cut = cuts.find((x) => x > c.x0 + 4 && x < c.x1 - 4), k = (c.x1 - c.x0) / c.t.length
  if (cut === undefined) return [c]
  const want = (cut - c.x0) / k, sp = [...c.t.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0]
  if (sp === undefined || Math.abs(sp - want) > 3.6) return [c]
  return [{ ...c, t: c.t.slice(0, sp), x1: c.x0 + sp * k }, ...splitAt({ ...c, t: c.t.slice(sp + 1), x0: c.x0 + (sp + 1) * k }, cuts)]
}

/** En la columna del código también vale un número corto (NRC «1590»). */
const isCode = (t: string) => looksCode(t) || /^\d{3,}$/.test(t)
const looksGroup = (t: string) => /^[A-Z]{0,2}-?\d{1,4}[A-Z]?$/i.test(t) || /^[A-Z]$/.test(t)
const fixGroup = (t: string) => { const s = t.trim().replace(/\.$/, "").replace(/^(grupo|gr|sec)\.?\s*/i, ""); return /^[\dOoQIl|!]{1,4}$/.test(s) ? digits(s) : s }

/** Filas sin líneas: cada código o grupo marca una, y el corte con la siguiente va por el espacio en blanco más ancho. */
function bandsOf(cells: Cell[], marks: Cell[]): { y0: number; y1: number }[] {
  const at: number[] = []
  for (const y of marks.map((c) => c.y).sort((a, b) => b - a)) if (!at.length || at.at(-1)! - y > 5.5) at.push(y)
  if (!at.length) return []
  const levels = [...new Set(cells.map((c) => c.y))].sort((a, b) => b - a), typical = at.slice(1).map((y, i) => at[i] - y).sort((a, b) => a - b)[(at.length - 1) >> 1] ?? 20
  const centered = levels.some((y) => y > at[0] + 2.5 && y < at[0] + typical)
  const cuts = at.slice(1).map((next, i) => {
    const steps = [at[i], ...levels.filter((y) => y < at[i] - 0.5 && y > next + 0.5), next]
    let best = 0, cut = next + 5
    for (let j = 1; j < steps.length; j++) {
      const gap = steps[j - 1] - steps[j], m = (steps[j - 1] + steps[j]) / 2
      // empate: en tablas alineadas arriba, lo que sigue es de la fila anterior; en las centradas, gana el corte del medio
      const value = gap * (1 + (centered ? 0.1 * (1 - Math.abs(m - (at[i] + next) / 2) / (at[i] - next)) : (0.1 * j) / steps.length))
      if (value > best) { best = value; cut = m }
    }
    return cut
  })
  // la última fila llega hasta donde siguen renglones seguidos (un nombre en tres renglones no se corta)
  const lead = med(levels.slice(1).map((y, i) => levels[i] - y).filter((g) => g > 4)) || 14
  let end = at.at(-1)!
  for (const y of levels) if (y < end - 0.5) { if (end - y <= lead * 1.4) end = y; else if (y < at.at(-1)!) break }
  const limits = [at[0] + Math.max(typical, 12) * (centered ? 0.9 : 0.45), ...cuts, Math.min(at.at(-1)! - Math.max(typical, 22) * 0.9, end - lead * 0.5)]
  return at.map((_, i) => ({ y1: limits[i], y0: limits[i + 1] }))
}

function marksOf(cells: Cell[], cols: Col[]): Cell[] {
  const of = (k: Kind) => cols.find((c) => c.kind === k), g = of("group"), c = of("code"), n = of("name")
  const groups = g ? cells.filter((w) => inCol(w, g) && looksGroup(fixGroup(w.t))) : [], codes = c ? cells.filter((w) => inCol(w, c) && isCode(w.t) && !w.t.includes("/")) : []
  if (groups.length + codes.length) return groups.length >= codes.length * 0.7 ? [...groups, ...codes] : codes
  return n ? cells.filter((w) => inCol(w, n) && letters(w.t) >= 4) : cells.filter((w) => clock(w.t).some((k) => k.e !== undefined))
}

/** Los trozos de un mismo renglón, juntos. */
function asLines(cells: Cell[]): Cell[] {
  const out: Cell[] = []
  for (const c of [...cells].sort((a, b) => b.y - a.y || a.x0 - b.x0)) { const l = out.at(-1); if (l && Math.abs(l.y - c.y) < 2) out[out.length - 1] = { ...l, t: `${l.t} ${c.t}`, x1: c.x1, q: Math.min(l.q, c.q) }; else out.push(c) }
  return out
}
const sliceOf = (cells: Cell[], cols: Col[], y0: number, y1: number): Slice => ({ y0, y1, at: new Map(cols.map((c) => [c, { id: `${c.a}|${y1}`, y0, y1, lines: asLines(cells.filter((w) => inCol(w, c) && w.y <= y1 && w.y > y0)) }])) })
const slicesByGaps = (cells: Cell[], cols: Col[]): Slice[] => bandsOf(cells, marksOf(cells, cols)).map(({ y0, y1 }) => sliceOf(cells, cols, y0, y1))

/** Filas con líneas: cada columna tiene sus propias celdas, así se entienden las que ocupan varias filas. */
function slicesByLines(cells: Cell[], cols: Col[], s: Sheet, top: number): Slice[] {
  const hits = cols.map((c) => lineHits(s, "h", c.a + 1.5, c.b - 1.5)), words = cols.map((c) => cells.filter((w) => inCol(w, c)))
  // ¿esa columna también tiene la línea? Se mira cerca, sin contar los trazos de las letras
  const has = (i: number, y: number, share = 0.45) => {
    if ((cols[i].b - cols[i].a - 3) * PX < 9) return true // muy angosta para saberlo
    for (let j = Math.round((s.y1 - y) * PX) - 5, e = j + 10; j <= e; j++) if (hits[i][j] > share && (hits[i][j] > 0.85 || !words[i].some((w) => Math.abs(w.y - (s.y1 - j / PX)) < 4.2))) return true
    return false
  }
  const found = cols.flatMap((_, i) => rules(s, "h", hits[i], 0.75).filter((y) => y < top - 4 && !words[i].some((w) => Math.abs(w.y - y) < 3)).map((y) => ({ y, i }))).sort((a, b) => b.y - a.y)
  // la misma línea, vista en varias columnas, puede quedar a alturas un poco distintas si la hoja estaba curva
  const lines: { y: number; own: Map<number, number> }[] = []
  let near = Infinity
  for (const { y, i } of found) { const l = lines.at(-1); if (l && near - y < 3 && !l.own.has(i)) l.own.set(i, y); else lines.push({ y, own: new Map([[i, y]]) }); near = y }
  const real = lines.filter((l) => l.own.size >= Math.min(2, cols.length)).map((l) => ({ ...l, y: med([...l.own.values()]) }))
  if (real.length < 2) return []
  const all = [top, ...real.map((l) => l.y), Math.min(...cells.map((c) => c.y)) - 8]
  const blocks = cols.map((c, i) => {
    const own = [0, ...real.flatMap((l, k) => (l.own.has(i) || has(i, l.y) ? [k + 1] : [])), all.length - 1], at = (k: number) => real[k - 1]?.own.get(i) ?? all[k]
    // una celda que abarca varias filas tiene un solo texto; si casi todas las filas traen el suyo, es que faltó ver las líneas
    for (let n = own.length - 1; n > 0; n--) {
      const text = words[i].filter((w) => w.y <= at(own[n - 1]) && w.y > at(own[n])), inner = all.map((_, k) => k).filter((k) => k > own[n - 1] && k < own[n])
      const full = [own[n - 1], ...inner].filter((k) => text.some((w) => w.y <= all[k] && w.y > all[k + 1])).length
      if (!inner.length || full < 2 || full < (inner.length + 1) * 0.7) continue
      own.splice(n, 0, ...inner.filter((k) => has(i, all[k], 0.2) || Math.min(...text.filter((w) => w.y > all[k]).map((w) => w.y)) - Math.max(...text.filter((w) => w.y <= all[k]).map((w) => w.y)) > 13.5))
    }
    return own.slice(1).map((k, n): Block & { from: number; to: number } => { const y1 = at(own[n]), y0 = at(k); return { id: `${c.a}|${y1}`, y1, y0, from: own[n], to: k, lines: asLines(words[i].filter((w) => w.y <= y1 && w.y > y0)) } })
  })
  const g = cols.find((c) => c.kind === "group"), key = g ?? cols.find((c) => c.kind === "code")
  return all.slice(1).flatMap((y0, k): Slice[] => {
    const y1 = all[k], at = new Map(cols.map((c, i) => [c, blocks[i].find((b) => b.from <= k && b.to > k)!]))
    // un horario no puede ser de dos grupos a la vez: si la celda abarca más que la del grupo, es que faltó ver la línea
    const own = key && blocks[cols.indexOf(key)].find((b) => b.from <= k && b.to > k)!
    if (own) cols.forEach((c, i) => {
      const b = at.get(c)!, y = (k: number) => real[k - 1]?.own.get(i) ?? all[k]
      if ((b.from < own.from || b.to > own.to) && (c.d !== undefined || ["day", "time", "start", "end", "room"].includes(c.kind))) at.set(c, { ...b, lines: b.lines.filter((l) => l.y <= y(own.from) && l.y > y(own.to)) })
    })
    // faltó ver una línea: hay dos grupos distintos en la misma fila
    const inside = cells.filter((w) => w.y <= y1 && w.y > y0), marks = g ? inside.filter((w) => inCol(w, g) && looksGroup(fixGroup(w.t))) : []
    if (marks.length < 2 || at.get(g!)!.lines.length < 2 || at.get(g!)!.y1 > y1 + 1) return [{ y0, y1, at }]
    return bandsOf(inside, marks).map((b, n, l) => sliceOf(inside, cols, n < l.length - 1 ? b.y0 : y0, n ? b.y1 : y1))
  })
}

const ROOM = /\b(aula|sal[oó]n|lab|laboratorio|bloque|sede|virtual|auditorio|edificio|piso|teams|meet|zoom)\b|^[A-Z]{0,3}[\s-]?\d{1,4}([\s-]\d{2,4})?[A-Z]?$/i
const VIRTUAL = /^v$|virtual|remot|online|en l[ií]nea|a distancia/i
/** Une los renglones de una celda; «Il» al final es «II» y «lván» es «Iván». */
const unwrap = (lines: string[]) => lines.join(" ").replace(/(\p{L})- (?=\p{Ll})/gu, "$1").replace(/\s+/g, " ").trim().replace(/(?<=\s)[Il|]{1,3}(?=$|\s)/g, (m) => "I".repeat(m.length))
  .replace(/(?<=(?:^|\s)\p{L}*(?:[íi]sic|[áa]tic|[ée]tic|[íi]stic|[áa]nic|[óo]gic|u[íi]mic|[óo]nic|[íi]tic)[ao])[lI1](?=$|\s)/giu, " I").replace(/(?<=\p{L}{3}[aeoóúíy])[iI1](?=$)/u, " I").replace(/(?<=\p{L}{4})(\d)$/u, " $1").replace(/(?<![\p{L}\d])l(?=[bcdfgmnprstvzV])/gu, "I")

type Found = PSession & { y: number }
type Rec = { code: string; name: string; group: string; teacher: string; virtual: boolean; none: boolean; ses: PSession[]; q: number; y0: number; y1: number; same: string }

/** Junta días y horas que vienen en columnas o renglones distintos. */
function pair(days: Tok[], times: Tok[]): Found[] {
  const out: Found[] = [], add = (d: Tok, r: Tok) => { for (const x of d.d!) if (x < 6 && !out.some((o) => o.d === x && o.s === r.s)) out.push({ d: x, s: r.s!, e: r.e!, y: r.y ?? 0 }) }
  const near = (a: Tok, l: Tok[]) => l.reduce((p, c) => (Math.abs((c.y ?? 0) - (a.y ?? 0)) < Math.abs((p.y ?? 0) - (a.y ?? 0)) ? c : p))
  if (!days.length || !times.length) return out
  if (days.length === times.length) days.forEach((d, i) => add(d, times[i]))
  else if (days.length > times.length) for (const d of days) add(d, near(d, times))
  else for (const r of times) add(near(r, days), r)
  return out
}
/** Días y horas en un mismo texto: los días valen para las horas que siguen (o al revés, «8-10 Lunes»). */
function stream(toks: Tok[]): Found[] {
  const first = toks.findIndex((t) => t.d), back = first > 0 && toks.slice(0, first).some((t) => t.s !== undefined), out: Found[] = []
  let days: Tok[] = [], used = false, open: Tok | null = null
  for (const t of back ? [...toks].reverse() : toks) {
    if (t.d) { if (used) days = []; used = false; days.push(t); continue }
    let r: Tok | null = t
    if (t.e === undefined) { // dos horas sueltas seguidas son una franja
      if (!open) { open = t; continue }
      const f = back ? franja(t.s!, open.s!) : franja(open.s!, t.s!)
      open = null; r = f && { s: f[0], e: f[1], y: t.y }
    }
    if (!r) continue
    for (const d of days) for (const x of pair([d], [r])) if (!out.some((o) => o.d === x.d && o.s === x.s)) out.push(x)
    used = true
  }
  return out
}

/** Una fila → sus datos. */
function readSlice(sl: Slice, cols: Col[]): Rec {
  const r: Rec = { code: "", name: "", group: "", teacher: "", virtual: false, none: false, ses: [], q: 1, y0: sl.y0, y1: sl.y1, same: "" }
  const get = (k: Kind) => { const c = cols.find((c) => c.kind === k && c.d === undefined); return c && sl.at.get(c) }, text = (b?: Block) => unwrap((b?.lines ?? []).map((l) => l.t))
  const note = (b?: Block) => { for (const l of b?.lines ?? []) r.q = Math.min(r.q, l.q) }
  // renglón por renglón, uniendo los partidos («12-» / «14», «Lunes a» / «Viernes»), salvo que el texto completo diga más
  const toks = (b?: Block): Tok[] => {
    const whole: Cell[] = []
    for (const l of b?.lines ?? []) { const p = whole.at(-1); if (p && /(?:[,\-–]|(?<!\p{L})(?:[aàáye]|al))$/iu.test(p.t.trim())) whole[whole.length - 1] = { ...p, t: `${p.t} ${l.t}` }; else whole.push(l) }
    const per = whole.flatMap((l) => clock(fixCell(l.t)).map((t) => ({ ...t, y: l.y }))), all = clock(unwrap((b?.lines ?? []).map((l) => fixCell(l.t)))), size = (l: Tok[]) => l.reduce((s, t) => s + (t.d ? t.d.length : t.e !== undefined ? 2 : 0.5), 0)
    return size(all) > size(per) ? all.map((t, i) => ({ ...t, y: per[Math.min(i, per.length - 1)]?.y ?? b!.lines[0].y })) : per
  }
  const code = get("code"), group = get("group"), codes = (code?.lines ?? []).flatMap((l) => l.t.split(/\s*\/\s*|\s+/)).filter(Boolean)
  r.code = codes.length > 1 && !looksCode(codes[0]) && looksCode(codes.join("")) ? codes.join("") : codes.length > 1 && looksCode(codes[0]) && /^\d{1,3}$/.test(codes[1]) && !text(code).includes("/") ? codes[0] + codes[1] : codes.find((c) => isCode(c)) ?? codes.find((c) => /\d{3}/.test(c)) ?? ""
  r.group = fixGroup(text(group).replace(/(por|sin) (definir|asignar)/gi, "")).slice(0, 24); r.same = r.group ? group!.id : ""
  if (r.group) note(group)
  r.name = unwrap((get("name")?.lines ?? []).map((l) => l.t).filter((l) => !/^(semestre|nivel|ciclo|periodo)\s+\S+$/i.test(l)))
  if (!r.code) { const m = /^([A-Z]{1,5}[\s-]?\d{3,}|\d{5,})\s*-?\s+(.{4,})$/.exec(r.name); if (m) { r.code = m[1]; r.name = m[2] } }
  if (!r.group) { const m = /(?<!\p{L})(?:grupo|gr|secc?i[oó]n|sec)\.?\s*:?\s*([A-Z]?\d{1,4}[A-Z]?)(?![\p{L}\d])/iu.exec(r.name); if (m) { r.group = m[1]; r.name = r.name.replace(m[0], "").replace(/[\s-]+$/, "").trim() } }
  r.teacher = text(get("teacher"))
  r.virtual = VIRTUAL.test(text(get("mod"))); r.none = cols.some((c) => /sin definir|por definir|por asignar|no aplica/i.test(text(sl.at.get(c))))
  let got: Found[] = []
  const week = cols.filter((c) => c.d !== undefined), rooms = get("room")?.lines ?? []
  if (week.length >= 3) for (const c of week) {
    const b = sl.at.get(c)!, list = toks(b), ranges = list.filter((k) => k.e !== undefined), [p, q] = list.filter((k) => k.s !== undefined)
    const dot = /^(\d{1,2})[.:](\d{1,2})$/.exec(text(b)), hours = !ranges.length && p && !q && dot && franja(+dot[1] * 60, +dot[2] * 60)
    if (hours) { ranges.push({ s: hours[0], e: hours[1], y: b.lines[0].y }); r.q = Math.min(r.q, 0.5) } // «11.13» era «11-13»
    if (!ranges.length && p && q) { const f = franja(p.s!, q.s!); if (f) ranges.push({ s: f[0], e: f[1], y: b.lines[0].y }) }
    if (ranges.length) note(b); else if (/\d/.test(text(b))) r.q = Math.min(r.q, 0.3) // había algo ahí y no se entendió
    const room = b.lines.map((l) => l.t).filter((l) => !clock(fixCell(l)).length && /[\p{L}\d]{2}/u.test(l)).join(" ")
    for (const k of ranges) got.push({ d: c.d!, s: k.s!, e: k.e!, y: k.y ?? 0, room: room || undefined })
  } else {
    const start = toks(get("start")).filter((k) => k.s !== undefined), end = toks(get("end")).filter((k) => k.s !== undefined), T = toks(get("time")), D = toks(get("day"))
    for (const k of ["day", "time", "start", "end"] as Kind[]) note(get(k))
    const ranges = [...start.flatMap((s, i): Tok[] => { const f = end[i] && franja(s.s!, end[i].s!); return f ? [{ s: f[0], e: f[1], y: s.y }] : [] }), ...T.filter((k) => k.e !== undefined)], loose = T.filter((k) => k.s !== undefined && k.e === undefined)
    for (let i = 0; i + 1 < loose.length; i += 2) { const f = franja(loose[i].s!, loose[i + 1].s!); if (f) ranges.push({ s: f[0], e: f[1], y: loose[i].y }) }
    got = T.some((k) => k.d) ? stream(T) : D.some((k) => k.s !== undefined) ? stream(D) : pair(D.filter((k) => k.d), ranges)
    // «Lunes / Viernes» con una sola hora: ¿lunes y viernes, o lunes a viernes? Mejor preguntar
    if (D.length === 2 && ranges.length === 1 && D.every((k) => k.d?.length === 1) && D[0].y !== D[1].y) r.q = Math.min(r.q, 0.5)
    if (!got.length && D.length + T.length + start.length) r.q = Math.min(r.q, 0.3)
    else if (!got.length) for (const c of cols) if (c.kind === "other") { const k = toks(sl.at.get(c)); if (k.some((x) => x.d) && k.some((x) => x.s !== undefined)) { got = stream(k); break } }
  }
  const lines = new Set(got.map((s) => s.y)).size
  r.ses = got.map(({ y, room, ...s }) => { const own = !rooms.length ? room : rooms.length >= lines && lines > 1 ? rooms.reduce((a, c) => (Math.abs(c.y - y) < Math.abs(a.y - y) ? c : a)).t : unwrap(rooms.map((l) => l.t)); return own ? { ...s, room: own } : s })
  return r
}

function fits(cells: Cell[], c: Col, k: Kind): boolean {
  const mine = cells.filter((w) => inCol(w, c)).map((w) => fixCell(w.t)), most = (f: (t: string) => boolean) => mine.filter(f).length > mine.length * 0.55
  if (k === "time" || k === "start" || k === "end") return most((t) => clock(t).some((x) => x.s !== undefined))
  if (k === "day") return most((t) => clock(t).length > 0)
  if (k === "code") return most((t) => isCode(t.split(/\s*\/\s*/)[0]))
  if (k === "group") return most((t) => looksGroup(fixGroup(t)))
  return k === "name" || k === "teacher" ? most((t) => letters(t) >= 5) : mine.length > 0
}
/** Un título que no se alcanzó a leer se deduce: al lado del martes, una columna de horas es el lunes; la que trae códigos es la del código. */
function infer(cols: Col[], cells: Cell[]) {
  const hours = (c: Col) => { const n = cells.filter((w) => inCol(w, c)).map((w) => fixCell(w.t)).filter((t) => /\d/.test(t)); return n.filter((t) => clock(t).some((k) => k.e !== undefined)).length > Math.max(1, n.length * 0.15) }
  for (const step of [1, -1]) for (let i = step > 0 ? 0 : cols.length - 1; cols[i]; i += step) {
    const c = cols[i], o = cols[i - step], d = (o?.d ?? -9) + step
    if (c.d === undefined && c.rank < 0 && d >= 0 && d < 6 && !cols.some((x) => x.d === d) && hours(c)) Object.assign(c, { kind: "day", rank: 3, d })
  }
  if (!cols.some((c) => c.kind === "code")) { const c = cols.find((c) => c.rank < 0 && fits(cells, c, "code")); if (c) c.kind = "code" }
  const name = cols.find((c) => c.kind === "name")
  if (name?.rank === 1 && !cols.some((c) => c.kind === "group")) { const c = cols.slice(0, cols.indexOf(name)).find((c) => c.rank < 0 && c.kind === "other" && fits(cells, c, "name")); if (c) { c.kind = "name"; name.kind = "group" } } // «Curso» era el grupo
}
/** Sin encabezado a la vista (una foto que empieza a mitad de la tabla): cada columna se reconoce por lo que contiene. */
function guessHead(cells: Cell[], vs: number[], before: Head[]): Head[] {
  const { cols } = columnsOf(cells, [], vs), want = before.filter((b) => b.rank >= 0)
  // la foto anterior dice qué es cada una: se busca el corrimiento y la escala con que mejor encajan
  let best = 0, k = 1, o = 0
  const ok = want.map((h) => cols.map((c) => fits(cells, c, h.kind))), pairs = want.flatMap((_, i) => cols.flatMap((_, j) => (ok[i][j] ? [[i, j]] : [])))
  for (const [i, j] of pairs) for (const [p, q] of pairs) {
    if (p <= i || q <= j) continue
    const z = (cols[q].x - cols[j].x) / (want[p].x - want[i].x), off = cols[j].x - z * want[i].x
    if (z < 0.7 || z > 1.4) continue
    const v = want.filter((h, n) => cols.some((x, m) => ok[n][m] && z * h.x + off > x.a && z * h.x + off < x.b)).length - Math.abs(z - 1)
    if (v > best) { best = v; k = z; o = off }
  }
  if (want.length && best > want.length * 0.6) return before.map((h) => ({ ...h, x: h.x * k + o, x0: h.x0 * k + o, x1: h.x1 * k + o }))
  const used = new Set<Kind>(["other"])
  return cols.map((c) => { const kind = (["time", "day", "code", "group", "name", "teacher"] as Kind[]).find((x) => !used.has(x) && fits(cells, c, x)) ?? "other"; used.add(kind); return { kind, rank: 0, x: c.x, x0: c.a, x1: c.b } })
}

/* ───────────── De filas a materias ───────────── */

/** El nombre de una materia que se leyó varias veces. Si cambia de una fila a otra («Biología (botánica)», «Biología (zoología)»), lo que tienen en común. */
function nameOf(v: { t: string; q: number }[]) {
  const top = vote(v), start = v.map((x) => x.t).reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i) }).replace(/[^\p{L}\d]*(?:\([^)]*|\s\S{0,2})?$/u, "")
  return v.filter((x) => x.t === top).length * 2 < v.length && letters(start) >= 6 ? start : top
}
/** El valor que más se repite (a igualdad, el leído con más seguridad). */
function vote(v: { t: string; q: number }[]) {
  const n = new Map<string, number>()
  for (const { t, q } of v) n.set(t, (n.get(t) ?? 0) + 1 + q / 10)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
}
/** Corrige códigos y grupos con la forma de los demás: si casi todos son «MAT101», «MATI01» también lo es; entre «T1» y «T2», «TI» es «T1». */
function fixShapes(found: Rec[], key: "code" | "group") {
  const shape = (t: string) => t.replace(/\p{L}/gu, "A").replace(/\d/g, "0"), all = found.filter((f) => f[key]), common = vote(all.map((f) => ({ t: shape(f[key]), q: f.q }))), same = all.filter((f) => shape(f[key]) === common)
  // «T1» en letra muy pequeña se lee «n», «m» o «TI»
  if (key === "group" && all.some((f) => /^T\d$/.test(f.group))) for (const f of all) if (/^(n|m|ti|tl|1i|it|1)$/i.test(f.group)) f.group = "T1"; else if (/^[1i]?[2-9]$/i.test(f.group)) f.group = "T" + f.group.slice(-1)
  if (same.length < all.length * 0.5) return
  // «11310044/» leído «113100447»: le sobra una raya al final
  if (key === "code" && /^0{5,}$/.test(common)) for (const f of all) if (shape(f.code) === common + "0" && /[71]$/.test(f.code)) f.code = f.code.slice(0, -1)
  const letter = [...common].map((_, i) => vote(same.map((f) => ({ t: f[key][i], q: 0 }))))
  for (const f of all) if (f[key].length === common.length && shape(f[key]) !== common) f[key] = [...f[key]].map((c, i) => (common[i] === "0" ? (/\d/.test(c) ? c : TO_DIGIT[c] ?? TO_DIGIT[c.toUpperCase()] ?? (c === "T" ? "1" : c)) : common[i] === "A" ? (/\d/.test(c) ? (key === "group" ? letter[i] : TO_LETTER[c] ?? c) : c) : common[i])).join("")
}
/** Dos códigos que se distinguen en una sola letra y tienen el mismo nombre son el mismo: se quedan con el que más se repite. */
function twins(list: PCourse[]): PCourse[] {
  const out: PCourse[] = []
  for (const c of [...list].sort((a, b) => b.groups.length - a.groups.length)) {
    const o = c.code !== c.name && out.find((o) => edits(o.code, c.code) === 1 && edits(bare(o.name), bare(c.name)) <= 1 && !c.groups.some((g) => o.groups.some((x) => x.g === g.g)))
    if (o) o.groups.push(...c.groups); else out.push(c)
  }
  return list.filter((c) => out.includes(c))
}

const crosses = (a: PSession, b: PSession) => a.d === b.d && a.s < b.e && b.s < a.e
const frac = (p: PhotoPage, y: number) => (p.sheet ? Math.min(1, Math.max(0, ((p.sheet.y1 - y) * PX) / p.sheet.h)) : 0)
type Last = { code: string; name: string } | null
function gather(recs: Rec[], cols: Head[], page: PhotoPage, prev: Last, done: PCourse[]): { list: PCourse[]; last: Last } {
  const list: PCourse[] = [], has = (k: Kind) => cols.some((c) => c.kind === k), names = new Map<string, { t: string; q: number }[]>(), ids = new Map<string, PGroup>()
  fixShapes(recs, "code"); fixShapes(recs, "group")
  for (const f of recs) if (f.code && f.name) names.set(f.code, [...(names.get(f.code) ?? []), { t: f.name, q: f.q }])
  // lo que sale antes del primer código es de la materia de arriba; si las fotos se solapan, la que iba antes de esa
  const first = recs.find((f) => f.code)?.code, seen = done.findIndex((c) => c.code === first)
  let last = seen > 0 ? done[seen - 1] : seen ? prev : null
  const times = cols.filter((c) => c.d !== undefined || ["day", "time", "start"].includes(c.kind)), x = page.sheet && times.length ? Math.min(1, Math.max(0, ((Math.min(...times.map((c) => c.x0)) - page.sheet.x0) * PX) / page.sheet.w)) : undefined
  for (const [i, f] of recs.entries()) {
    if (!i && prev && !f.group && !f.code && has("group") && cols.filter((c) => c.d !== undefined).length >= 3) continue // media fila cortada arriba: está completa en la foto anterior
    if (!i && !f.ses.length && !f.virtual && !f.code && !f.name) continue // el título de la hoja
    if (!f.group && !f.ses.length && !f.virtual && !(f.code && f.name)) continue
    const own = f.code || (f.name ? list.find((c) => edits(bare(c.name), bare(f.name)) <= Math.floor(f.name.length / 14))?.code ?? f.name : "")
    if (own && (f.code || !has("code") || f.group || f.ses.length)) last = { code: own, name: f.code ? (names.has(f.code) ? nameOf(names.get(f.code)!) : "") : f.name }
    if (!last) continue
    let c = list.find((x) => x.code === last!.code)
    if (!c) list.push((c = { code: last.code, name: last.name || last.code, groups: [] }))
    const src: PGroup["src"] = [page.id, frac(page, f.y1), frac(page, f.y0), x], prior = c.groups.at(-1)
    // sin columna de grupo: otra fila de la misma materia es otro día del mismo grupo, salvo que se cruce o ya venga completa
    const follows = prior && !f.group && (!own || (!has("group") && f.ses.length < 2 && !f.ses.some((s) => prior.ses.some((x) => crosses(x, s)))))
    let g = (f.same && ids.get(f.same)) || (f.group ? c.groups.find((x) => x.g === f.group) : follows ? prior : undefined)
    if (!g) c.groups.push((g = { g: f.group || String(c.groups.length + 1), ses: [], src }))
    else if (g.src?.[0] === page.id) g.src = [page.id, Math.min(g.src[1], src[1]), Math.max(g.src[2], src[2]), x]
    if (f.same) ids.set(f.same, g)
    for (const s of f.ses) if (!g.ses.some((x) => x.d === s.d && x.s === s.s && x.e === s.e)) g.ses.push({ ...s })
    if (f.virtual) g.virtual = true
    if (f.teacher) g.teacher = f.teacher
    if (f.q < 0.6 || (!f.group && has("group")) || (!g.ses.length && !f.virtual && !f.none)) g.check = true
  }
  return { list, last }
}

/* ───────────── Horario de la semana ───────────── */

type Hour = { y: number; s: number; e: number }
/** La columna de las horas: «7:00 - 8:00», «7:00» o solo «7»; después del mediodía puede volver a empezar en 1. */
function hoursOf(list: { y: number; t: string }[]): Hour[] {
  const h = list.flatMap((l): Hour[] => {
    const k = clock(fixCell(l.t)).filter((x) => x.s !== undefined), n = /^\D{0,2}(\d{1,2})\D{0,2}$/.exec(l.t)
    return k.length ? [{ y: l.y, s: k[0].s!, e: k[0].e ?? k[1]?.s ?? 0 }] : n ? [{ y: l.y, s: +n[1] * 60, e: 0 }] : []
  })
  // una hora mal leída entre dos que sí («16:00» entre 17 y 19, «3:00» antes de 14 y 15): la que va en la serie
  const hop = (a: Hour, b: Hour) => (((b.s - a.s) % 720) + 720) % 720, put = (x: Hour, s: number) => { x.s = s; if (x.e) x.e = s + 60 }
  h.forEach((x, i) => {
    const a = h[i - 1], c = h[i + 1]
    if (a && c && hop(a, c) === 120 && hop(a, x) !== 60) put(x, a.s + 60)
    else if (!a && c && h[i + 2] && hop(c, h[i + 2]) === 60 && hop(x, c) !== 60) put(x, c.s - 60)
    else if (a && !c && h[i - 2] && hop(h[i - 2], a) === 60 && hop(a, x) !== 60 && hop(a, x) > 180) put(x, a.s + 60)
  })
  h.forEach((x, i) => { if (i && x.s < h[i - 1].s && x.s + 720 > h[i - 1].s) { x.s += 720; if (x.e) x.e += 720 } if (x.e && x.e <= x.s) x.e += 720 })
  h.forEach((x, i) => { if (!x.e) x.e = h[i + 1]?.s > x.s ? h[i + 1].s : x.s + (i ? x.s - h[i - 1].s : 60) })
  return h.filter((x) => x.s >= 300 && x.e <= 1439 && x.e > x.s)
}

/** Dónde cortar entre dos columnas: donde menos texto atraviesa (si hay una raya de la tabla cerca, ahí). Las columnas no tienen
 *  por qué medir lo mismo: muchos portales dejan angostos el sábado y el domingo. */
function cutIn(cells: Cell[], vs: number[], a: number, b: number, at = (a + b) / 2): number {
  if (b <= a) return (a + b) / 2
  const line = vs.filter((v) => v > a && v < b)
  if (line.length) return line.reduce((p, q) => (Math.abs(q - at) < Math.abs(p - at) ? q : p))
  let best = at, n = Infinity
  for (let x = a; x <= b; x += 1) { const k = cells.filter((c) => c.x0 < x && c.x1 > x).length; if (k < n || (k === n && Math.abs(x - at) < Math.abs(best - at))) { n = k; best = x } }
  return best
}

const DATE_LINE = /\d{1,2}\/\d{1,2}\/\d{2,4}/
const TAG = /^(\W|\d\s){0,3}(alternante|presencial|virtual|remot[oa]|h[ií]brid[oa]|semipresencial|sincr[oó]nic[oa]|asincr[oó]nic[oa])\W{0,3}$/i
const TEACHER = /^(docente|profesor(a)?|instructor(a)?|tutor(a)?)\b\s*:?\s*/i
const ROOM_WORD = /\b(aula|sal[oó]n|bloque|edificio|lab|laboratorio|auditorio|piso)\b|^bloque[A-Z0-9]{1,2}$/i
const PLACE = /\b(calle|carrera|cra|cll|avenida|av|diagonal|transversal|v[ií]a|sede|campus|km|kil[oó]metro)\b|\bn[oº°]\.?\s*\d|#\s*\d/i
/** Lo que trae la ficha de una clase, renglón por renglón: fechas y etiquetas («Alternante») se saltan, el código abre el nombre,
 *  y la dirección, el bloque, el aula o el docente lo cierran. */
function readCard(lines: string[]) {
  let code = "", teacher = "", closed = false, place = false
  const rooms: string[] = [], name: string[] = []
  for (const t of lines.map((l) => l.trim()).filter(Boolean)) {
    if ((DATE_LINE.test(t) && letters(t) < 4) || TAG.test(t)) continue
    if (TEACHER.test(t)) { closed = true; place = false; if (!/por asignar|sin asignar|no asignad/i.test(t)) teacher = t.replace(TEACHER, ""); continue }
    if (!code && !name.length && !/\s/.test(t) && looksCode(t)) { code = t; continue }
    if (PLACE.test(t)) { closed = place = true; continue }
    const kw = ROOM_WORD.test(t)
    if (place && !kw) continue // la dirección sigue en el renglón de abajo («Volador», «30 01»)
    place = false
    if (ROOM.test(t) || /^bloque[A-Z0-9]{1,2}$/i.test(t)) { closed = true; rooms.push(t.replace(/\s*:\s*/g, " ").replace(/^(bloque)(?=[A-Z0-9]{1,2}$)/i, "$1 ")); continue }
    if (rooms.length && t.length <= 3) { rooms[rooms.length - 1] += " " + t; continue } // «BLOQUE» / «C» en una columna angosta
    if (!closed) name.push(t)
  }
  return { code, teacher, room: rooms.join(", "), name: unwrap(name) }
}

/** Una semana sin la fila de los días (el pantallazo empezó más abajo): la columna de las horas a la izquierda y, a su derecha,
 *  una columna por día desde el lunes, separadas por las rayas de la tabla o, si no hay, por dónde empiezan las fichas. */
function gridOf(rows: Cell[][], sheet: Sheet | undefined): { head: Header; rows: Cell[][]; vs: number[] } | null {
  const all = rows.flat(), marks = all.filter((c) => /^\d{1,2}(:\d{2})?\s*([ap]\.?\s?m\.?)?(\s*-\s*\d{1,2}(:\d{2})?\s*([ap]\.?\s?m\.?)?)?$/i.test(fixCell(c.t).trim()) && /:|m/i.test(c.t))
  const x0 = med(marks.map((c) => c.x0)), axis = all.filter((c) => Math.abs(c.x0 - x0) < 12 && (marks.includes(c) || /^[\dOoIlzZ:.]{3,5}$/.test(c.t.trim()))).sort((a, b) => b.y - a.y)
  if (hoursOf(axis.map((c) => ({ y: c.y, t: fixCell(c.t) }))).length < 4) return null
  const pitch = med(axis.slice(1).map((c, i) => axis[i].y - c.y)), top = axis[0].y + pitch * 0.6, bottom = axis.at(-1)!.y - pitch * 1.1, right = med(axis.map((c) => c.x1))
  const inner = all.filter((c) => c.y < top && c.y > bottom && c.x0 > right + 1)
  if (inner.length < 3 || all.some((c) => c.y < top && c.y > bottom && c.x1 < x0 - 4 && letters(c.t) > 2)) return null // algo a la izquierda de las horas: no es esto
  // las rayas, solo dentro de la cuadrícula: arriba y abajo suele haber botones y nombres que las cruzan
  const vs = sheet ? rules(sheet, "v", lineHits(sheet, "v", bottom, top), 0.45).filter((x) => inner.filter((c) => c.x0 < x - 3 && c.x1 > x + 3).length < 2) : []
  // cada columna empieza en una raya o donde empiezan sus fichas (las fichas de color tapan la raya); un hueco del ancho de
  // varias columnas son varios días vacíos
  // dónde empiezan las fichas: un borde que comparten al menos tres renglones (un pedazo suelto mal leído no abre columna)
  const starts = [...new Set(inner.map((c) => Math.round(c.x0)))].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 6).filter((x) => inner.filter((c) => c.x0 >= x - 1 && c.x0 < x + 7).length >= 3)
  const marks2 = [...vs.filter((v) => v > right - 4), ...starts.map((x) => x - 3).filter((x) => !vs.some((v) => Math.abs(v - x) < 10))].sort((a, b) => a - b)
  const gaps = marks2.slice(1).map((x, i) => x - marks2[i]).filter((d) => d > 20), w = gaps.length ? med(gaps) : 0
  if (!w || marks2.length < 2) return null
  if (!vs.some((v) => v > Math.max(...inner.map((c) => c.x1)) - 4)) marks2.push(Math.max(marks2.at(-1)! + w, Math.max(...inner.map((c) => c.x1)) + 1))
  const lead = Math.floor((marks2[0] - right) / w + 0.3), cols: [number, number][] = Array.from({ length: lead }, (_, i): [number, number] => [marks2[0] - (lead - i) * w, marks2[0] - (lead - i - 1) * w])
  for (let i = 1; i < marks2.length; i++) { const a = marks2[i - 1], b = marks2[i], n = Math.max(1, Math.round((b - a) / w)); for (let k = 0; k < n; k++) cols.push([a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n]) }
  if (cols.length < 2) return null
  const head: Head[] = cols.slice(0, 6).map(([a, b], d) => ({ kind: "day", rank: 3, d, x: (a + b) / 2, x0: a + 1, x1: b - 1 }))
  return { head: { cols: head, y: top + 1, top: top + 1 }, rows: rows.map((r) => r.filter((c) => c.y > bottom)), vs }
}

/** Las horas van en la primera columna y la materia dentro de cada celda. */
function readWeek(page: PhotoPage, rows: Cell[][], head: Header, vs: number[]): PCourse[] {
  const days = head.cols.filter((c) => c.d !== undefined && c.d < 6), body = rows.flat().filter((c) => c.y < head.y - 1), wide = days[1].x - days[0].x
  const hoursAt = Math.min(...body.map((c) => c.x0)) - 3, inner = body.filter((c) => c.x0 > days[0].x0 - wide * 0.6)
  // el primer corte, pegado al lunes: así no parte la columna de las horas
  const cuts = [cutIn(inner, vs, Math.max(hoursAt + 4, days[0].x0 - wide * 0.6), days[0].x0 + 2, days[0].x0 + 2), ...days.slice(1).map((d, i) => cutIn(inner, vs, days[i].x1, d.x0))]
  // después de la última columna con nombre puede haber más días cuyo título no se leyó (el sábado angosto, en letra pequeña): cada
  // bloque de texto más a la derecha, separado por un hueco, es el día siguiente
  let last = days.at(-1)!.d!
  const extra: Head[] = [], right = (x: number) => body.filter((c) => c.x0 > x)
  let from = days.at(-1)!.x + Math.max(wide * 0.35, (days.at(-1)!.x1 - days.at(-1)!.x0) / 2)
  while (last < 5 && right(from).length) {
    const rest = right(from), x0 = Math.min(...rest.map((c) => c.x0)), end = cutIn(body, vs, x0 - (from - x0 > 0 ? 0 : Math.min(wide * 0.3, x0 - from)), x0)
    const prev = extra.at(-1) ?? days.at(-1)!
    if (body.some((c) => c.x0 < end && c.x1 > end + 2 && c.x0 > prev.x0 - 2)) break // un texto atraviesa: es la misma columna
    cuts.push(end)
    const mine = rest.filter((c) => c.x0 >= end), stop = Math.min(...mine.map((c) => c.x1))
    const col: Head = { kind: "day", rank: 3, d: ++last, x: (x0 + stop) / 2, x0, x1: stop }
    extra.push(col)
    from = Math.max(...mine.filter((c) => c.x0 < stop + wide * 0.2).map((c) => c.x1)) + 1
  }
  cuts.push(Math.max(Math.max(...body.map((c) => c.x1)) + 1, (extra.at(-1) ?? days.at(-1)!).x1 + 1))
  const all = [...days, ...extra], left = hoursAt
  const bounds = all.map((d, i): Col => ({ ...d, a: cuts[i], b: cuts[i + 1] })), hourCol: Col = { kind: "time", rank: 0, x: (left + cuts[0]) / 2, x0: left, x1: cuts[0], a: left, b: cuts[0] }
  const cells = body.flatMap((c) => splitAt(c, cuts)), slices = page.sheet ? slicesByLines(cells, [hourCol, ...bounds], page.sheet, head.y - 4) : [], byBlock = new Map<string, { y: number; t: string }>()
  for (const s of slices) { const b = s.at.get(hourCol)!; if (b.lines.length) byBlock.set(b.id, { y: (b.y0 + b.y1) / 2, t: unwrap(b.lines.map((l) => l.t)) }) }
  const lined = hoursOf([...byBlock.values()]), loose = hoursOf(asLines(cells.filter((c) => inCol(c, hourCol)))), boxed = lined.length >= Math.max(3, loose.length * 0.7), hours = boxed ? lined : loose
  if (hours.length < 2) return []
  const pitch = med(hours.slice(1).map((h, i) => hours[i].y - h.y)), found: { d: number; s: number; e: number; lines: Cell[]; odd: boolean; y0: number; y1: number }[] = [], seen = new Set<string>()
  if (boxed) for (const s of slices) for (const d of bounds) {
    // una ficha de color tapa las rayas de arriba y de abajo, y la celda parece seguir en las filas vacías. Si el texto empieza
    // justo en una raya y termina justo en otra, la ficha es eso (un texto centrado en una celda grande no cae así)
    const b = s.at.get(d)!, lo = Math.min(...b.lines.map((l) => l.y)) - 4.5, hi = Math.max(...b.lines.map((l) => l.y)) + 4.5 // una letra mide 9
    const rowOf = (h: Hour) => slices.find((x) => h.y < x.y1 && h.y > x.y0), all = hours.filter((h) => h.y < b.y1 && h.y > b.y0)
    const mine = all.filter((h) => { const r = rowOf(h); return r && r.y0 < hi && r.y1 > lo }), r0 = mine[0] && rowOf(mine[0]), r1 = mine.at(-1) && rowOf(mine.at(-1)!)
    const on = r0 && r1 && mine.length < all.length && r0.y1 - hi < pitch * 0.25 && lo - r1.y0 < pitch * 0.25 ? mine : all
    if (seen.has(b.id) || !b.lines.length || !on.length) continue
    seen.add(b.id)
    found.push({ d: d.d!, s: on[0].s, e: on.at(-1)!.e, lines: b.lines, odd: false, y0: b.y0, y1: b.y1 })
  }
  else {
    // cada ficha, de arriba abajo: la abre un hueco, una fecha («01/02/2027 – 06/06/2027») o, si las fichas no traen fecha, la cierra el salón
    const blocks: { d: number; lines: Cell[] }[] = []
    for (const d of bounds) {
      const ls = asLines(cells.filter((c) => inCol(c, d))), dated = ls.some((l) => DATE_LINE.test(l.t) && letters(l.t) < 4)
      let cur: Cell[] = [], roomed = false
      const flush = () => { if (cur.length) blocks.push({ d: d.d!, lines: cur }); cur = []; roomed = false }
      for (const c of ls) {
        const opens = dated && DATE_LINE.test(c.t) && letters(c.t) < 4 && cur.some((l) => !DATE_LINE.test(l.t))
        // tras el salón la ficha termina, salvo que siga el salón mismo («BLOQUE» / «C» / «Aula: 302» en una columna angosta) o el docente
        const more = ROOM.test(c.t) || ROOM_WORD.test(c.t) || TEACHER.test(c.t) || c.t.length <= 3
        if (cur.length && (cur.at(-1)!.y - c.y > 13 || opens || (roomed && !more))) flush()
        cur.push(c)
        if (!dated && ROOM.test(c.t) && cur.length > 1) roomed = true
      }
      flush()
    }
    // la hora de cada renglón: la fila en la que cae. Unos portales ponen la hora en medio de la fila y otros arriba; se sabe por
    // dónde empiezan las fichas respecto a su hora
    const nearest = (y: number, shift = 0) => hours.reduce((p, q) => (Math.abs(q.y + shift - y) < Math.abs(p.y + shift - y) ? q : p))
    const o = Math.max(-0.5, Math.min(0.5, med(blocks.map((b) => (b.lines[0].y - nearest(b.lines[0].y).y) / pitch)))), shift = (o - 0.4) * pitch
    for (const b of blocks) {
      const top = b.lines[0].y, bottom = b.lines.at(-1)!.y, h0 = nearest(top, shift), h1 = nearest(bottom, shift)
      const s = Math.min(h0.s, h1.s), e = Math.max(h0.e, h1.e)
      found.push({ d: b.d, s, e, lines: b.lines, odd: Math.abs(top - h0.y - shift) / pitch > 0.75, y0: bottom - 8, y1: top + 8 })
    }
  }
  const title = rows.flat().filter((c) => c.y >= head.y).map((c) => c.t).join(" "), G = /grupo\s*:?\s*([A-Z]?\d{1,3}[A-Z]?)/i.exec(title)?.[1] ?? "1", out: PCourse[] = []
  const label = (l: string) => /^(?:grupo|gr|g|sec|secci[oó]n)\.?\s*:?\s*([A-Z]?\d{1,3}[A-Z]?)$/i.exec(l.trim())?.[1]
  for (const b of found) {
    const card = readCard(b.lines.filter((l) => !label(l.t)).map((l) => l.t)), g = b.lines.map((l) => label(l.t)).find(Boolean) ?? G, name = card.name, room = card.room
    if (letters(name) < 3 || /^(descanso|almuerzo|receso|libre)$/i.test(name)) continue
    const like = (c: PCourse) => edits(bare(c.name).replace(/\s/g, ""), bare(name).replace(/\s/g, "")) <= Math.floor(name.length / 8)
    // el mismo código leído distinto («XRGVO3» y «XRGV03»): una letra de diferencia y el mismo nombre
    let c = out.find((c) => (card.code ? c.code === card.code || (edits(c.code, card.code) === 1 && like(c)) : like(c)))
    if (!c) out.push((c = { code: card.code || name, name, groups: [] }))
    else if (card.code && c.code !== card.code && /\d/.test(card.code.replace(/[^0O1I]/g, "").replace(/[OI]/g, "")) && !/\d/.test(c.code.replace(/[^0O1I]/g, "").replace(/[OI]/g, ""))) Object.assign(c, { code: card.code, name: name.split(" ").length > c.name.split(" ").length ? name : c.name })
    else if (name.split(" ").length > c.name.split(" ").length) c.name = name
    let o = c.groups.find((x) => x.g === g)
    if (!o) c.groups.push((o = { g, ses: [], src: [page.id, frac(page, b.y1), frac(page, b.y0)] }))
    else o.src = [page.id, Math.min(o.src![1], frac(page, b.y1)), Math.max(o.src![2], frac(page, b.y0))]
    if (card.teacher) o.teacher = card.teacher
    const prev = o.ses.find((x) => x.d === b.d && x.e === b.s)
    if (prev) prev.e = b.e; else if (!o.ses.some((x) => x.d === b.d && x.s === b.s)) o.ses.push({ d: b.d, s: b.s, e: b.e, ...(room ? { room } : {}) })
    const key = bare(`${card.code} ${name}`)
    if (b.odd || Math.min(...b.lines.filter((l) => key.includes(bare(l.t))).map((l) => l.q)) < 0.5) o.check = true
  }
  return out
}

/* ───────────── Fichas ───────────── */

/** Sin tabla (pantallazos de una app, listas): se lee de arriba abajo; un código o un nombre abre materia, «Grupo» abre grupo. */
function readFlow(rows: Cell[][], page: PhotoPage): PCourse[] {
  const out: PCourse[] = []
  let c: PCourse | undefined, g: PGroup | undefined, toks: Tok[] = []
  const open = (code: string, name: string) => { c = out.find((x) => (code ? x.code === code : bare(x.name) === bare(name))); if (!c) out.push((c = { code: code || name, name, groups: [] })); g = undefined; toks = [] }
  const group = (n: string, y: number) => { g = c?.groups.find((x) => x.g === n); if (!g) c?.groups.push((g = { g: n, ses: [], src: [page.id, frac(page, y + 8), frac(page, y - 8)] })); toks = [] }
  for (const r of rows) {
    const line = r.map((x) => fixCell(x.t)).join(" "), y = r[0].y, k = clock(line), label = /^(asignatura|materia|curso|nombre|docente|profesora?|aula|sal[oó]n|lugar|horario|d[ií]as?)\s*:\s*(.+)$/i.exec(line), what = label ? bare(label[1]) : "", rest = label?.[2] ?? line
    const gm = /(?<!\p{L})(?:grupo|gr|secc?i[oó]n|sec|paralelo)\.?\s*:?\s*([A-Z]?\d{1,4}[A-Z]?)(?![\p{L}\d])/iu.exec(line), code = /^(?:(?:c[oó]digo|nrc)\s*:?\s*)?([A-Z]{1,5}[\s-]?\d{3,}|\d{5,})(?:\s*[-:]?\s+(.*))?$/u.exec(line)
    if (code) open(code[1], (code[2] ?? "").replace(gm?.[0] ?? "\u0001", "").trim())
    else if (/asig|mate|curs|nomb/.test(what)) { if (c && !c.name) c.name = rest; else open("", rest) }
    if (gm && c) group(gm[1], y)
    if (k.some((x) => x.s !== undefined)) {
      if (!c) continue
      if (!g) group(String(c.groups.length + 1), y)
      toks.push(...k)
      for (const { d, s, e } of stream(toks)) if (!g!.ses.some((x) => x.d === d && x.s === s)) g!.ses.push({ d, s, e })
      g!.src![2] = frac(page, y - 8)
      if (Math.min(...r.map((x) => x.q)) < 0.6) g!.check = true
    } else if (k.length && letters(line) < 40) toks.push(...k)
    else if (/doce|prof/.test(what)) { if (g) g.teacher = rest }
    else if (/aula|salo|luga/.test(what)) { for (const x of g?.ses ?? []) x.room ??= rest }
    else if (!code && !gm && !label && letters(line) >= 5) { if (c && !c.name) c.name = line; else if ((!c || c.groups.some((x) => x.ses.length)) && letters(line) > line.length * 0.7) open("", line) }
  }
  return out.filter((x) => x.name && x.groups.some((o) => o.ses.length))
}

/* ───────────── Todo junto ───────────── */

/** Cuánto se entendió: suma cada grupo con horario, y más si la materia tiene nombre y no hay nada dudoso. */
const worth = (list: PCourse[]) => list.reduce((s, c) => s + c.groups.reduce((t, g) => t + (g.ses.length ? (g.check ? 0.6 : 1) : g.virtual ? 0.3 : -0.2) * (letters(c.name) >= 4 ? 1 : 0.4), 0), 0)

/** Fotos ya leídas y enderezadas → materias, con lo dudoso marcado en «check». */
export function parsePhotos(pages: PhotoPage[]): PCourse[] {
  const out: PCourse[] = []
  let before: Head[] = [], last: Last = null
  for (const page of pages) {
    // sin las notas al pie («* Este horario está sujeto a…»)
    const rows = rowsOf(page.words).filter((r, i, l) => ((i && i < l.length - 1) || med(r.map((c) => c.q)) > 0.5) && !/^\*/.test([...r].sort((a, b) => a.x0 - b.x0)[0]?.t ?? "")), seen = headOf(rows), body = rows.flat().filter((c) => !seen || c.y < seen.y - 1), s = page.sheet
    if (!body.length) continue
    const ys = body.map((c) => c.y), tries: { list: PCourse[]; last: Last; head: Head[]; bySession: boolean }[] = []
    const vs = s ? rules(s, "v", lineHits(s, "v", Math.min(...ys) - 3, seen ? seen.top : Math.max(...ys) + 3), 0.45).filter((x) => body.filter((c) => c.x0 < x - 3 && c.x1 > x + 3).length < Math.max(2, rows.length * 0.12)) : []
    if (seen && seen.cols.filter((c) => c.d !== undefined).length >= 3 && !seen.cols.some((c) => ["code", "name", "group"].includes(c.kind))) tries.push({ list: readWeek(page, rows, seen, vs), last: null, head: seen.cols, bySession: false })
    else {
      const grid = seen?.cols.some((c) => c.d !== undefined) ? null : gridOf(rows, s)
      if (grid) tries.push({ list: readWeek(page, grid.rows, grid.head, grid.vs), last: null, head: [], bySession: false })
      const head = seen?.cols ?? guessHead(body, vs, before), inside = body.filter((c) => head.filter((h) => h.x > c.x0 && h.x < c.x1).length < 3)
      if (inside.length) {
        const { cols, cells } = columnsOf(inside, head, vs)
        if (seen) infer(cols, cells)
        const bySession = cols.filter((c) => c.d !== undefined).length < 3
        for (const slices of [s ? slicesByLines(cells, cols, s, seen ? seen.y - 4 : Math.max(...ys) + 8) : [], slicesByGaps(cells, cols)]) tries.push({ ...gather(slices.map((x) => readSlice(x, cols)), cols, page, last, out), head, bySession })
      }
      if (!seen || !tries.some((t) => worth(t.list) > 0)) tries.push({ list: readFlow(rows, page), last: null, head: [], bySession: false })
    }
    const best = tries.reduce((a, b) => (worth(b.list) > worth(a.list) * 1.15 + 0.01 ? b : a)) // a igualdad gana la de las líneas, que va de primera
    if (s && seen) for (const c of best.list) for (const g of c.groups) if (g.src) g.src = [g.src[0], g.src[1], g.src[2], g.src[3], [frac(page, seen.top + 8), frac(page, seen.y - 7)]]
    join(out, best.list, best.bySession)
    last = best.last
    if (best.head.length) before = best.head
  }
  for (const c of out) for (const g of c.groups) g.ses.sort((a, b) => a.d - b.d || a.s - b.s)
  return finish(flagOdd(byName(twins(out))).filter((c) => c.groups.length && letters(c.name) >= 2 && c.name.length < 150))
}

/** Un PDF con texto: el lector de siempre (lib/schedule-planner.ts), este, o el de fichas de un horario ya armado: el que entienda bastantes más grupos. */
export function parsePdf(pages: PdfItem[][]): PCourse[] {
  const good = (l: PCourse[]) => l.reduce((s, c) => s + c.groups.filter((g) => g.ses.length).length * (looksCode(c.code) && letters(c.name) >= 4 ? 1 : 0.2), 0)
  const usual = parseSchedule(pages), other = parseItems(pages), cards = parseCards(pages)
  const best = good(other) > Math.max(1, good(usual) * 1.2) ? other : usual
  return good(cards) > Math.max(1, good(best) * 1.2) ? cards : best
}
const parseItems = (pages: PdfItem[][]): PCourse[] => {
  const k = 9 / (med(pages.flat().map((i) => i.h)) || 9)
  return parsePhotos(pages.map((p, n) => ({ id: `p${n}`, words: p.map((i) => ({ t: i.t, x0: i.x0 * k, x1: i.x1 * k, y: i.y * k, h: i.h * k, q: 1 })) }))).map((c) => ({ ...c, groups: c.groups.map(({ src: _, ...g }) => g) }))
}

/** Suma fotos nuevas a una oferta que ya se estaba usando: lo que la persona ya tiene (y corrigió) no se toca, salvo lo dudoso. */
export function addPhotos(old: PCourse[], fresh: PCourse[]): PCourse[] {
  const out = old.map((c) => ({ ...c, groups: [...c.groups] }))
  for (const c of fresh) {
    const o = out.find((x) => x.code === c.code)
    if (!o) { out.push(c); continue }
    for (const g of c.groups) { const i = o.groups.findIndex((x) => x.g === g.g); if (i < 0) o.groups.push(g); else if (o.groups[i].check) o.groups[i] = g }
  }
  return out
}

/** Si el código es de cada grupo (NRC) y no de la materia, los grupos de una misma materia se juntan por su nombre. */
function byName(list: PCourse[]): PCourse[] {
  const names = new Map<string, PCourse[]>()
  for (const c of list) names.set(bare(c.name), [...(names.get(bare(c.name)) ?? []), c])
  if (names.size > list.length * 0.8 || list.some((c) => c.groups.length > 1)) return list
  return [...names.values()].map((same) => (same.length < 2 ? same[0] : { ...same[0], groups: same.flatMap((c) => c.groups.map((g) => ({ ...g, g: same.filter((o) => o.groups[0]?.g === g.g).length > 1 ? c.code : g.g }))) }))
}

/** Marca lo que se sale de lo normal en esta misma oferta: una duración o un minuto de inicio que no tiene nadie más. */
function flagOdd(list: PCourse[]): PCourse[] {
  const all = list.flatMap((c) => c.groups.flatMap((g) => g.ses)), times = (f: (s: PSession) => number) => { const n = new Map<number, number>(); for (const s of all) n.set(f(s), (n.get(f(s)) ?? 0) + 1); return (s: PSession) => n.get(f(s))! }
  const long = times((s) => s.e - s.s), min = times((s) => s.s % 60), few = Math.max(1, all.length * 0.02), odd = (s: PSession) => all.length > 12 && (long(s) <= few || min(s) <= few)
  for (const c of list) for (const g of c.groups) { if (g.ses.some((s, i) => odd(s) || g.ses.some((x, j) => j > i && crosses(x, s)))) g.check = true; if (!g.check) delete g.check }
  return list
}

/** Suma lo de otra foto. Si un grupo sale en las dos, se queda la lectura más completa, y si no coinciden se marca. */
function join(out: PCourse[], more: PCourse[], bySession: boolean) {
  for (const c of more) {
    const o = out.find((x) => x.code === c.code)
    if (!o) { out.push(c); continue }
    for (const g of c.groups) {
      const p = o.groups.find((x) => x.g === g.g)
      if (!p) { o.groups.push(g); continue }
      const has = (a: PGroup, s: PSession) => a.ses.some((x) => x.d === s.d && x.s === s.s && x.e === s.e)
      const clash = g.ses.some((s) => !has(p, s) && p.ses.some((x) => x.d === s.d)), news = g.ses.filter((s) => !has(p, s))
      if (!news.length) { if (!g.check) p.check = undefined; continue }
      if (bySession && !clash) { p.ses.push(...news); continue } // una fila por sesión: la otra foto trae las que faltaban
      if ((p.check && !g.check) || g.ses.length > p.ses.length) Object.assign(p, { check: undefined }, g)
      if (clash) p.check = true
    }
  }
}
