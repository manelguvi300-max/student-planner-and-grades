import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { db } from "@/lib/db"
import { friendGroup, friendGroupMember, friendship, plannerData, shareCode, sharedPlan, user } from "@/lib/db/schema"
import { migrateTeachers, teachersFromConfigs, withTimes, TEACHERS_KEY, type ClassSession, type Subject, type SubjectConfig } from "@/lib/horario-data"
import { addDays, ymd, type Answer, type Block, type Person, type SchedulePack, type Social } from "@/lib/social"

/** Todo lo de Amigos de una cuenta: amistades, grupos, planes y horarios recibidos (sin los horarios, que pesan más). */
export async function loadSocial(me: string): Promise<Social> {
  const mine = alias(friendGroupMember, "mine")
  const myGroups = db.select({ id: friendGroupMember.groupId }).from(friendGroupMember).where(eq(friendGroupMember.userId, me))
  // los de un solo día se quedan un mes en «Ya hechos» y después dejan de viajar
  const since = addDays(ymd(new Date()), -30)
  const [pairs, members, plans, shares] = await Promise.all([
    db.select().from(friendship).where(or(eq(friendship.a, me), eq(friendship.b, me))).orderBy(friendship.createdAt),
    db.select({ groupId: friendGroup.id, name: friendGroup.name, ownerId: friendGroup.ownerId, userId: friendGroupMember.userId })
      .from(mine)
      .innerJoin(friendGroup, eq(friendGroup.id, mine.groupId))
      .innerJoin(friendGroupMember, eq(friendGroupMember.groupId, mine.groupId))
      .where(eq(mine.userId, me))
      .orderBy(friendGroup.createdAt, friendGroupMember.createdAt),
    db.select().from(sharedPlan).where(and(
      or(sharedPlan.weekly, gte(sharedPlan.date, since)),
      or(and(isNull(sharedPlan.groupId), or(eq(sharedPlan.createdBy, me), eq(sharedPlan.withId, me))), inArray(sharedPlan.groupId, myGroups)),
    )).orderBy(sharedPlan.createdAt),
    db.select({ code: shareCode.code, from: shareCode.userId, subjects: sql<number>`jsonb_array_length(${shareCode.data}->'subjects')` })
      .from(shareCode).where(and(eq(shareCode.toUserId, me), gt(shareCode.expiresAt, new Date()))).orderBy(desc(shareCode.createdAt)),
  ])

  const other = (p: { a: string; b: string }) => (p.a === me ? p.b : p.a)
  const groups: Social["groups"] = []
  for (const m of members) {
    let g = groups.find((x) => x.id === m.groupId)
    if (!g) groups.push((g = { id: m.groupId, name: m.name, ownerId: m.ownerId ?? "", memberIds: [] }))
    g.memberIds.push(m.userId)
  }
  for (const g of groups) if (!g.memberIds.includes(g.ownerId)) g.ownerId = g.memberIds[0]

  const ids = new Set([me, ...pairs.map(other), ...members.map((m) => m.userId), ...plans.flatMap((p) => [p.createdBy, p.withId ?? me]), ...shares.map((s) => s.from)])
  return {
    me,
    people: await peopleOf([...ids]),
    friends: pairs.filter((p) => p.accepted).map(other),
    incoming: pairs.filter((p) => !p.accepted && p.requestedBy !== me).map(other),
    outgoing: pairs.filter((p) => !p.accepted && p.requestedBy === me).map(other),
    groups,
    plans: plans.map((p) => ({
      id: p.id, title: p.title, place: p.place, date: p.date, start: p.startTime, end: p.endTime, weekly: p.weekly,
      by: p.createdBy, withId: p.withId ?? undefined, groupId: p.groupId ?? undefined, answers: p.answers as Record<string, Answer>,
    })),
    received: shares,
  }
}

/** Nombre y foto, nada más: el correo de otra persona no sale nunca del servidor. */
export async function peopleOf(ids: string[]): Promise<Record<string, Person>> {
  if (!ids.length) return {}
  const rows = await db.select({ id: user.id, name: user.name, image: user.image }).from(user).where(inArray(user.id, ids))
  return Object.fromEntries(rows.map((r) => [r.id, { id: r.id, name: r.name.trim() || "Sin nombre", image: r.image ?? undefined }]))
}

export const pairOf = (x: string, y: string) => (x < y ? { a: x, b: y } : { a: y, b: x })
const samePair = (x: string, y: string) => { const p = pairOf(x, y); return and(eq(friendship.a, p.a), eq(friendship.b, p.b)) }

export async function findPair(x: string, y: string) {
  return (await db.select().from(friendship).where(samePair(x, y)).limit(1))[0]
}
export const deletePair = (x: string, y: string) => db.transaction(async (tx) => {
  await tx.delete(friendship).where(samePair(x, y))
  // al dejar de ser amigos se van también sus planes de a dos y los horarios que se hubieran enviado
  const both = (from: typeof sharedPlan.createdBy | typeof shareCode.userId, to: typeof sharedPlan.withId | typeof shareCode.toUserId) =>
    or(and(eq(from, x), eq(to, y)), and(eq(from, y), eq(to, x)))
  await tx.delete(sharedPlan).where(and(isNull(sharedPlan.groupId), both(sharedPlan.createdBy, sharedPlan.withId)))
  await tx.delete(shareCode).where(and(isNotNull(shareCode.toUserId), both(shareCode.userId, shareCode.toUserId)))
})

export async function membersOf(groupId: string) {
  const rows = await db.select({ userId: friendGroupMember.userId, ownerId: friendGroup.ownerId })
    .from(friendGroupMember).innerJoin(friendGroup, eq(friendGroup.id, friendGroupMember.groupId))
    .where(eq(friendGroupMember.groupId, groupId)).orderBy(friendGroupMember.createdAt)
  const ids = rows.map((r) => r.userId)
  return { ids, owner: ids.includes(rows[0]?.ownerId ?? "") ? rows[0].ownerId! : ids[0] }
}

/**
 * Horarios de tus amigos y de la gente de tus grupos, listos para comparar. De quien está en un grupo contigo pero no es
 * tu amigo solo salen las horas ocupadas: ni el nombre de la clase ni el salón.
 */
export async function loadSchedules(me: string): Promise<Record<string, Block[]>> {
  const other = alias(friendGroupMember, "other")
  const [pairs, mates] = await Promise.all([
    db.select({ a: friendship.a, b: friendship.b }).from(friendship).where(and(friendship.accepted, or(eq(friendship.a, me), eq(friendship.b, me)))),
    db.selectDistinct({ id: other.userId }).from(friendGroupMember)
      .innerJoin(other, eq(other.groupId, friendGroupMember.groupId)).where(eq(friendGroupMember.userId, me)),
  ])
  const friends = new Set(pairs.map((p) => (p.a === me ? p.b : p.a)))
  const ids = [...new Set([...friends, ...mates.map((m) => m.id)])].filter((id) => id !== me)
  if (!ids.length) return {}
  const rows = await db.select({ id: plannerData.userId, subjects: plannerData.subjects, classes: plannerData.classes })
    .from(plannerData).where(inArray(plannerData.userId, ids))
  return Object.fromEntries(rows.map((r) => {
    const names = new Map((r.subjects as Subject[]).map((s) => [s.id, s.name]))
    const blocks = withTimes(r.classes as ClassSession[]).filter((c) => names.has(c.subjectId)).map((c): Block => {
      const when = { day: c.day, start: c.startTime, end: c.endTime }
      return friends.has(r.id) ? { ...when, name: names.get(c.subjectId), room: c.room || undefined, group: c.group || undefined } : when
    })
    return [r.id, blocks]
  }))
}

/** El horario de alguien para copiarlo: materias, clases y profesores (sin el teléfono de nadie). */
export async function packOf(userId: string): Promise<SchedulePack> {
  const [row] = await db.select({
    subjects: plannerData.subjects, classes: plannerData.classes,
    teachers: sql<unknown>`${plannerData.subjectConfigs}->${TEACHERS_KEY}::text`,
  }).from(plannerData).where(eq(plannerData.userId, userId)).limit(1)
  if (!row) return { subjects: [], classes: [], teachers: [] }
  // cuentas viejas con los profesores dentro de la materia: se pasan primero al directorio
  const mig = migrateTeachers((row.subjects as Subject[]) ?? [], { [TEACHERS_KEY]: (row.teachers as SubjectConfig) ?? {} })
  const classes = withTimes(row.classes as ClassSession[]).filter((c) => mig.subjects.some((s) => s.id === c.subjectId))
  const used = new Set([...mig.subjects.flatMap((s) => s.teacherIds ?? []), ...classes.map((c) => c.teacherId)])
  return {
    subjects: mig.subjects.map(({ id, name, bg, border, credits, teacherIds }) => ({ id, name, bg, border, credits, teacherIds })),
    classes: classes.map(({ id, subjectId, day, startTime, endTime, group, room, teacherId }) => ({ id, subjectId, day, startTime, endTime, group, room, teacherId })),
    teachers: teachersFromConfigs(mig.configs).filter((t) => used.has(t.id)).map(({ phone: _phone, ...t }) => t),
  }
}
