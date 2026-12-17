import { and, asc, desc, eq, gt, lt, lte, sql } from "drizzle-orm"
import { json, withUser } from "@/lib/api-server"
import { db } from "@/lib/db"
import { xapiStatement as T } from "@/lib/db/schema"
import { MAX_STATEMENTS, UUID, XAPI_VERSION, actorOf, readStatement, type Statement } from "@/lib/xapi"

/* LRS (xAPI 1.0.3): cada quien guarda y lee solo lo suyo, con un identificador anónimo. Ver docs/api.md */

const run = (req: Request, handler: (actor: string, q: URLSearchParams) => Promise<Response>) => withUser(async (me) => {
  const v = req.headers.get("X-Experience-API-Version") // sin ella se acepta, para poder abrirla en el navegador
  const r = v && !/^1\.0(\.\d+)?$/.test(v) ? json({ error: `Este LRS usa xAPI ${XAPI_VERSION}.` }, 400) : await handler(actorOf(me), new URL(req.url).searchParams)
  r.headers.set("X-Experience-API-Version", XAPI_VERSION)
  return r
})

async function save(req: Request, actor: string, only?: string): Promise<Response | string[]> {
  const text = await req.text()
  if (text.length > 200_000) return json({ error: "Demasiados datos en una sola petición." }, 413)
  let body: unknown
  try { body = JSON.parse(text) } catch { return json({ error: "El cuerpo no es JSON válido." }, 400) }
  const list = Array.isArray(body) && !only ? body : [body]
  if (!list.length || list.length > MAX_STATEMENTS) return json({ error: `Envía entre 1 y ${MAX_STATEMENTS} declaraciones.` }, 400)
  const now = new Date(), good: Statement[] = []
  for (const raw of list) {
    const s = readStatement(only && raw && typeof raw === "object" ? { id: only, ...raw } : raw, actor, now)
    if (typeof s === "string") return json({ error: s }, 400)
    if (only && s.id !== only) return json({ error: "El «id» no coincide con «statementId»." }, 400)
    good.push(s)
  }
  // enviar dos veces la misma (se cortó la red y se reintentó) no la duplica
  await db.insert(T).values(good.map((s) => ({ actor, id: s.id, statement: s, stored: now }))).onConflictDoNothing()
  return good.map((s) => s.id)
}

/** POST /api/xapi/statements: guarda una declaración o una lista. Responde con sus ids. */
export const POST = (req: Request) => run(req, async (actor) => {
  const r = await save(req, actor)
  return r instanceof Response ? r : json(r)
})

/** PUT /api/xapi/statements?statementId=…: guarda una con el id que tú elijas. */
export const PUT = (req: Request) => run(req, async (actor, q) => {
  const id = q.get("statementId")?.toLowerCase() ?? ""
  if (!UUID.test(id)) return json({ error: "Falta «statementId» (un UUID)." }, 400)
  const r = await save(req, actor, id)
  return r instanceof Response ? r : new Response(null, { status: 204 })
})

const PARAMS = ["statementId", "verb", "activity", "since", "until", "limit", "ascending", "desde"]

/** GET /api/xapi/statements: lo registrado, lo más nuevo primero. Filtros: verb, activity, since, until, limit, ascending. */
export const GET = (req: Request) => run(req, async (actor, q) => {
  const extra = [...q.keys()].find((k) => !PARAMS.includes(k))
  if (extra) return json({ error: `No se puede filtrar por «${extra.slice(0, 40)}».` }, 400)
  const id = q.get("statementId")
  if (id !== null) {
    const [row] = UUID.test(id) ? await db.select({ s: T.statement }).from(T).where(and(eq(T.actor, actor), eq(T.id, id.toLowerCase()))).limit(1) : []
    return row ? json(row.s) : json({ error: "No existe esa declaración." }, 404)
  }
  const date = (k: string) => (q.has(k) ? new Date(q.get(k)!) : null)
  const since = date("since"), until = date("until")
  if ([since, until].some((d) => d && isNaN(+d))) return json({ error: "«since» y «until» deben ser fechas ISO 8601." }, 400)
  const n = Number(q.get("limit") ?? 0), limit = Number.isInteger(n) && n > 0 && n < MAX_STATEMENTS ? n : MAX_STATEMENTS
  const up = q.get("ascending") === "true", from = Number(q.get("desde") ?? 0), verb = q.get("verb"), activity = q.get("activity")
  const rows = await db.select({ seq: T.seq, s: T.statement }).from(T).where(and(
    eq(T.actor, actor),
    since ? gt(T.stored, since) : undefined, until ? lte(T.stored, until) : undefined,
    verb ? sql`${T.statement}->'verb'->>'id' = ${verb}` : undefined, activity ? sql`${T.statement}->'object'->>'id' = ${activity}` : undefined,
    Number.isSafeInteger(from) && from > 0 ? (up ? gt : lt)(T.seq, from) : undefined,
  )).orderBy((up ? asc : desc)(T.seq)).limit(limit + 1)
  const page = rows.slice(0, limit)
  if (rows.length > limit) q.set("desde", String(page[page.length - 1].seq))
  return json({ statements: page.map((r) => r.s), more: rows.length > limit ? `/api/xapi/statements?${q}` : "" })
})
