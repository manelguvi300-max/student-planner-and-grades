"use server"

import { randomBytes, randomUUID } from "node:crypto"
import { and, count, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm"
import { headers } from "next/headers"
import { after } from "next/server"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { friendGroup, friendGroupMember, friendship, shareCode, sharedPlan } from "@/lib/db/schema"
import { deletePair, findPair, loadSchedules, loadSocial, membersOf, packOf, pairOf, peopleOf } from "@/lib/social-server"
import { notifyPlan, notifyRequest } from "@/lib/push-server"
import { withTimes } from "@/lib/horario-data"
import { CODE_RE, cleanCode, packed, type Answer, type Block, type Person, type SchedulePack, type Social } from "@/lib/social"

/* Todo lo que llega aquí viene del navegador: se valida otra vez y se comprueba que quien lo pide tenga permiso.
 * Cada cambio devuelve el estado completo, así la pantalla queda igual que la base. Los errores esperados vuelven como
 * texto (en producción Next oculta el mensaje de los que se lanzan). */

type Fail = { error: string }
export type Result = { social: Social } | Fail

const MAX_FRIENDS = 200, MAX_GROUPS = 30, MAX_MEMBERS = 30, MAX_PLANS = 200
const GONE: Fail = { error: "Esto ya no existe o cambió. Actualizamos la lista." }

async function userId() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error("Unauthorized")
  return session.user.id
}
const done = async (me: string): Promise<Result> => ({ social: await loadSocial(me) })
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "")
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100

export async function refreshSocial(): Promise<Social> {
  return loadSocial(await userId())
}
export async function getSchedules(): Promise<Record<string, Block[]>> {
  return loadSchedules(await userId())
}

/* ───────────── Códigos ───────────── */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 32 letras: 8 posiciones = 40 bits, no se adivina probando
const newCode = () => [...randomBytes(8)].map((b) => ALPHABET[b & 31]).join("")
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000)

/** Tu código de amistad: uno por cuenta, se crea la primera vez que lo pides. */
export async function myCode(): Promise<string> {
  const me = await userId()
  const find = async () => (await db.select({ code: shareCode.code }).from(shareCode)
    .where(and(eq(shareCode.userId, me), eq(shareCode.kind, "amigo"))).orderBy(shareCode.createdAt).limit(1))[0]?.code
  const have = await find()
  if (have) return have
  await db.insert(shareCode).values({ code: newCode(), userId: me, kind: "amigo" })
  return (await find())! // si dos pestañas lo crearon a la vez, las dos ven el más antiguo
}

/** Código con una copia de tu horario de ahora. Vence a los 30 días; si no ha cambiado, se reutiliza el que ya tenías. */
export async function shareSchedule(): Promise<{ code: string; expires: string; subjects: number } | Fail> {
  const me = await userId()
  const data = await packOf(me)
  if (!data.classes.length) return { error: "Todavía no tienes clases para compartir." }
  await db.delete(shareCode).where(and(eq(shareCode.userId, me), lt(shareCode.expiresAt, new Date())))
  const [last] = await db.select({ code: shareCode.code, expiresAt: shareCode.expiresAt }).from(shareCode)
    .where(and(eq(shareCode.userId, me), eq(shareCode.kind, "horario"), isNull(shareCode.toUserId), gt(shareCode.expiresAt, inDays(14)), sql`${shareCode.data} = ${JSON.stringify(data)}::jsonb`))
    .orderBy(desc(shareCode.createdAt)).limit(1)
  if (last) return { code: last.code, expires: last.expiresAt!.toISOString(), subjects: data.subjects.length }
  const code = newCode(), expiresAt = inDays(30)
  await db.insert(shareCode).values({ code, userId: me, kind: "horario", data, expiresAt })
  return { code, expires: expiresAt.toISOString(), subjects: data.subjects.length }
}

/** Le deja tu horario a un amigo en su sección de Amigos, listo para copiarlo. Enviarlo otra vez reemplaza el anterior. */
export async function sendSchedule(friendId: string): Promise<Fail | { ok: true }> {
  const me = await userId()
  if (!isId(friendId) || !(await findPair(me, friendId))?.accepted) return { error: "Solo puedes enviárselo a tus amigos." }
  const data = await packOf(me)
  if (!data.classes.length) return { error: "Todavía no tienes clases para compartir." }
  await db.transaction(async (tx) => {
    await tx.delete(shareCode).where(and(eq(shareCode.userId, me), eq(shareCode.toUserId, friendId)))
    await tx.insert(shareCode).values({ code: newCode(), userId: me, kind: "horario", toUserId: friendId, data, expiresAt: inDays(30) })
  })
  return { ok: true }
}

export async function dismissShare(code: string): Promise<Result> {
  const me = await userId()
  if (isId(code)) await db.delete(shareCode).where(and(eq(shareCode.code, code), eq(shareCode.toUserId, me)))
  return done(me)
}

export type Found =
  | { kind: "amigo"; person: Person; relation: "nuevo" | "amigo" | "enviada" | "recibida" | "yo" }
  | { kind: "horario"; from: Person; pack: SchedulePack }

/** Qué hay detrás de un código: una persona para agregar o un horario para copiar. */
export async function lookupCode(raw: string): Promise<Found | Fail> {
  const me = await userId()
  const code = cleanCode(String(raw ?? ""))
  if (!CODE_RE.test(code)) return { error: "El código tiene 8 letras y números. Revisa que esté completo." }
  const [row] = await db.select().from(shareCode).where(eq(shareCode.code, code)).limit(1)
  // un horario enviado a alguien solo lo abre esa persona
  if (!row || (row.toUserId && row.toUserId !== me)) return { error: "No encontramos ese código. Pídele a tu amigo que te lo envíe otra vez." }
  if (row.expiresAt && row.expiresAt < new Date()) return { error: "Ese código ya venció. Pídele a tu amigo uno nuevo." }
  const person = (await peopleOf([row.userId]))[row.userId]
  const pack = row.data as SchedulePack
  if (row.kind === "horario") return { kind: "horario", from: person, pack: packed(pack.subjects, withTimes(pack.classes)) } // los códigos viejos traían profesores
  if (row.userId === me) return { kind: "amigo", person, relation: "yo" }
  const pair = await findPair(me, row.userId)
  return { kind: "amigo", person, relation: !pair ? "nuevo" : pair.accepted ? "amigo" : pair.requestedBy === me ? "enviada" : "recibida" }
}

/** El horario de un amigo, para copiarlo. */
export async function friendSchedule(friendId: string): Promise<Found | Fail> {
  const me = await userId()
  if (!isId(friendId) || !(await findPair(me, friendId))?.accepted) return { error: "Solo puedes copiar el horario de tus amigos." }
  return { kind: "horario", from: (await peopleOf([friendId]))[friendId], pack: await packOf(friendId) }
}

/* ───────────── Amigos ───────────── */

/** Pide ser amigos con un código o, si están en el mismo grupo, con su id. Si esa persona ya te lo había pedido, quedan de una. */
export async function requestFriend(to: { code: string } | { mateId: string }): Promise<Result> {
  const me = await userId()
  let other: string | undefined
  if ("code" in to) {
    const code = cleanCode(String(to.code ?? ""))
    other = (await db.select({ id: shareCode.userId }).from(shareCode).where(and(eq(shareCode.code, code), eq(shareCode.kind, "amigo"))).limit(1))[0]?.id
  } else if (isId(to.mateId)) {
    const mine = db.select({ id: friendGroupMember.groupId }).from(friendGroupMember).where(eq(friendGroupMember.userId, me))
    other = (await db.select({ id: friendGroupMember.userId }).from(friendGroupMember)
      .where(and(eq(friendGroupMember.userId, to.mateId), inArray(friendGroupMember.groupId, mine))).limit(1))[0]?.id
  }
  if (!other || other === me) return GONE
  const [{ n }] = await db.select({ n: count() }).from(friendship).where(or(eq(friendship.a, me), eq(friendship.b, me)))
  if (n >= MAX_FRIENDS) return { error: `Llegaste al máximo de ${MAX_FRIENDS} amigos.` }
  const [row] = await db.insert(friendship).values({ ...pairOf(me, other), requestedBy: me }).onConflictDoUpdate({
    target: [friendship.a, friendship.b],
    set: { accepted: true },
    setWhere: eq(friendship.requestedBy, other), // ya te lo había pedido: aceptas. Si la pediste tú antes, no cambia nada
  }).returning({ accepted: friendship.accepted })
  if (row && !row.accepted) { const to = other; after(() => notifyRequest(me, to)) } // repetir la misma solicitud no vuelve a avisar
  return done(me)
}

export async function acceptFriend(id: string): Promise<Result> {
  const me = await userId()
  if (!isId(id)) return GONE
  const { a, b } = pairOf(me, id)
  await db.update(friendship).set({ accepted: true }).where(and(eq(friendship.a, a), eq(friendship.b, b), eq(friendship.requestedBy, id)))
  return done(me)
}

/** Quita a un amigo, rechaza su solicitud o cancela la tuya. */
export async function removeFriend(id: string): Promise<Result> {
  const me = await userId()
  if (isId(id)) await deletePair(me, id)
  return done(me)
}

/* ───────────── Grupos ───────────── */

/** Crea un grupo con tus amigos (a ellos les aparece de una) o, si eres quien lo administra, cambia su nombre y su gente. */
export async function saveGroup(g: { id?: string; name: string; memberIds: string[] }): Promise<Result & { id?: string }> {
  const me = await userId()
  const name = text(g?.name, 40)
  const wanted = [...new Set(Array.isArray(g?.memberIds) ? g.memberIds.filter(isId) : [])].filter((id) => id !== me)
  if (!name) return { error: "Ponle un nombre al grupo." }
  if (!wanted.length) return { error: "Elige al menos a una persona." }
  if (wanted.length >= MAX_MEMBERS) return { error: `Un grupo puede tener hasta ${MAX_MEMBERS} personas.` }

  const current = g.id ? (isId(g.id) ? await membersOf(g.id) : null) : { ids: [] as string[], owner: me }
  if (!current || current.owner !== me) return { error: "Solo quien administra el grupo puede cambiarlo." }
  // quien ya está se puede quedar aunque no sea tu amigo; para sumar a alguien nuevo, tiene que serlo
  const friends = new Set((await db.select({ a: friendship.a, b: friendship.b }).from(friendship)
    .where(and(friendship.accepted, or(eq(friendship.a, me), eq(friendship.b, me))))).map((p) => (p.a === me ? p.b : p.a)))
  const members = wanted.filter((id) => current.ids.includes(id) || friends.has(id))
  if (!members.length) return { error: "Elige al menos a una persona que ya sea tu amiga." }

  if (!g.id) {
    const [{ n }] = await db.select({ n: count() }).from(friendGroupMember).where(eq(friendGroupMember.userId, me))
    if (n >= MAX_GROUPS) return { error: `Puedes estar en ${MAX_GROUPS} grupos como máximo.` }
  }
  const id = g.id ?? randomUUID()
  await db.transaction(async (tx) => {
    if (g.id) await tx.update(friendGroup).set({ name, ownerId: me }).where(eq(friendGroup.id, id))
    else {
      await tx.insert(friendGroup).values({ id, name, ownerId: me })
      await tx.insert(friendGroupMember).values({ groupId: id, userId: me })
    }
    const out = current.ids.filter((x) => x !== me && !members.includes(x))
    const add = members.filter((x) => !current.ids.includes(x))
    if (out.length) {
      await tx.delete(friendGroupMember).where(and(eq(friendGroupMember.groupId, id), inArray(friendGroupMember.userId, out)))
      await passPlans(tx, id, out, me)
    }
    if (add.length) await tx.insert(friendGroupMember).values(add.map((userId) => ({ groupId: id, userId }))).onConflictDoNothing()
  })
  return { ...(await done(me)), id }
}

/** Los planes que creó quien ya no está en el grupo pasan a otra persona: si no, nadie podría cambiarlos ni borrarlos. */
const passPlans = (tx: Pick<typeof db, "update">, groupId: string, from: string[], to: string) =>
  tx.update(sharedPlan).set({ createdBy: to, answers: sql`${sharedPlan.answers} - ${to}::text` }).where(and(eq(sharedPlan.groupId, groupId), inArray(sharedPlan.createdBy, from)))

/** Salir de un grupo (si eras quien lo administraba, pasa a ser quien lleve más tiempo) o, si lo administras, borrarlo para todos. */
export async function leaveGroup(id: string, forAll = false): Promise<Result> {
  const me = await userId()
  if (!isId(id)) return GONE
  const { ids, owner } = await membersOf(id)
  if (!ids.includes(me)) return done(me)
  if (forAll && owner !== me) return { error: "Solo quien administra el grupo puede eliminarlo." }
  if (forAll || ids.length === 1) await db.delete(friendGroup).where(eq(friendGroup.id, id))
  else await db.transaction(async (tx) => {
    await tx.delete(friendGroupMember).where(and(eq(friendGroupMember.groupId, id), eq(friendGroupMember.userId, me)))
    await passPlans(tx, id, [me], owner !== me ? owner : ids.find((x) => x !== me)!)
  })
  return done(me)
}

/* ───────────── Planes ───────────── */

export type PlanInput = { id?: string; title: string; place: string; date: string; start: number; end: number; weekly: boolean; withId?: string; groupId?: string }

export async function savePlan(p: PlanInput): Promise<Result> {
  const me = await userId()
  const title = text(p?.title, 60), place = text(p?.place, 60)
  const validDate = typeof p?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && !isNaN(+new Date(`${p.date}T12:00:00Z`)) && new Date(`${p.date}T12:00:00Z`).toISOString().startsWith(p.date)
  const validTime = Number.isInteger(p?.start) && Number.isInteger(p?.end) && p.start >= 0 && p.end <= 24 * 60 && p.start < p.end
  if (!title) return { error: "Ponle un nombre al plan." }
  if (!validDate) return { error: "Elige una fecha." }
  if (!validTime) return { error: "La hora de fin debe ser después de la de inicio." }
  const data = { title, place, date: p.date, startTime: p.start, endTime: p.end, weekly: p.weekly === true }

  if (p.id) {
    const [old] = isId(p.id) ? await db.select().from(sharedPlan).where(and(eq(sharedPlan.id, p.id), eq(sharedPlan.createdBy, me))).limit(1) : []
    if (!old) return { error: "Solo quien creó el plan puede cambiarlo." }
    // si cambia cuándo es, lo que habían respondido ya no vale: se vuelve a preguntar
    const moved = old.date !== data.date || old.startTime !== data.startTime || old.endTime !== data.endTime || old.weekly !== data.weekly
    await db.update(sharedPlan).set({ ...data, ...(moved ? { answers: {} } : {}) }).where(eq(sharedPlan.id, p.id))
    return done(me)
  }

  const groupId = isId(p.groupId) ? p.groupId : undefined
  const withId = !groupId && isId(p.withId) ? p.withId : undefined
  const allowed = groupId ? (await membersOf(groupId)).ids.includes(me) : !!withId && !!(await findPair(me, withId))?.accepted
  if (!allowed) return GONE
  const [{ n }] = await db.select({ n: count() }).from(sharedPlan).where(eq(sharedPlan.createdBy, me))
  if (n >= MAX_PLANS) {
    // se hace espacio con los tuyos de un solo día que ya pasaron
    await db.delete(sharedPlan).where(and(eq(sharedPlan.createdBy, me), eq(sharedPlan.weekly, false), lt(sharedPlan.date, inDays(-30).toISOString().slice(0, 10))))
    const [{ left }] = await db.select({ left: count() }).from(sharedPlan).where(eq(sharedPlan.createdBy, me))
    if (left >= MAX_PLANS) return { error: "Tienes demasiados planes. Elimina los que ya no necesites." }
  }
  await db.insert(sharedPlan).values({ id: randomUUID(), createdBy: me, withId, groupId, ...data })
  after(() => notifyPlan({ createdBy: me, withId, groupId, ...data })) // después de responder: quien agenda no espera
  return done(me)
}

export async function deletePlan(id: string): Promise<Result> {
  const me = await userId()
  if (isId(id)) await db.delete(sharedPlan).where(and(eq(sharedPlan.id, id), eq(sharedPlan.createdBy, me)))
  return done(me)
}

/** «Voy» o «No puedo». En una sola instrucción: si dos personas responden a la vez, no se pisan. */
export async function answerPlan(id: string, answer: Answer): Promise<Result> {
  const me = await userId()
  if (!isId(id) || (answer !== "si" && answer !== "no")) return GONE
  const [plan] = await db.select().from(sharedPlan).where(eq(sharedPlan.id, id)).limit(1)
  const mine = plan && (plan.groupId ? (await membersOf(plan.groupId)).ids.includes(me) : plan.withId === me)
  if (mine) await db.update(sharedPlan).set({ answers: sql`${sharedPlan.answers} || jsonb_build_object(${me}::text, ${answer}::text)` }).where(eq(sharedPlan.id, id))
  return done(me)
}
