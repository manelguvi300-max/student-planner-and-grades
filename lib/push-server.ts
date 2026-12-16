import { desc, eq, inArray, sql } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { friendGroup, plannerData, pushDevice } from "@/lib/db/schema"
import { DAYS, SETTINGS_ACCOUNT_KEY, minutesToLabel } from "@/lib/horario-data"
import { pushKeys, sendPush, type PushTarget } from "@/lib/push"
import { dateOf, weekdayOf } from "@/lib/social"
import { membersOf, peopleOf } from "@/lib/social-server"
import { SITE_URL, fmtDate } from "@/lib/utils"

const MAX_DEVICES = 10

export const appKeys = async () => pushKeys((await auth.$context).secret)

export async function saveDevice(userId: string, d: PushTarget) {
  await db.insert(pushDevice).values({ ...d, userId }).onConflictDoUpdate({ target: pushDevice.endpoint, set: { userId, p256dh: d.p256dh, auth: d.auth } })
  const old = await db.select({ endpoint: pushDevice.endpoint }).from(pushDevice).where(eq(pushDevice.userId, userId)).orderBy(desc(pushDevice.createdAt)).offset(MAX_DEVICES)
  if (old.length) await db.delete(pushDevice).where(inArray(pushDevice.endpoint, old.map((o) => o.endpoint)))
}

type Message = { title: string; body: string; tag: string }

/** Envía a todos los dispositivos de esas personas y olvida los que ya no existen. */
async function send(devices: (typeof pushDevice.$inferSelect)[], message: (userId: string) => Message) {
  const keys = await appKeys()
  const results = await Promise.allSettled(devices.map((d) => sendPush(d, { ...message(d.userId), url: "/?tab=amigos" }, keys, SITE_URL)))
  const gone = devices.filter((_, i) => { const r = results[i]; return r.status === "fulfilled" && r.value === "gone" }).map((d) => d.endpoint)
  if (gone.length) await db.delete(pushDevice).where(inArray(pushDevice.endpoint, gone))
}
const devicesOf = async (ids: string[]) => (ids.length ? db.select().from(pushDevice).where(inArray(pushDevice.userId, ids)) : [])

// Los avisos nunca lanzan: lo que los causó ya quedó guardado.

export async function notifyRequest(from: string, to: string) {
  try {
    const devices = await devicesOf([to])
    if (!devices.length) return
    const name = (await peopleOf([from]))[from]?.name ?? "Alguien"
    await send(devices, () => ({ title: `${name} te envió una solicitud de amistad`, body: "Toca para responder.", tag: `amigo-${from}` }))
  } catch (e) { console.error("aviso de solicitud", e) }
}

type NewPlan = { createdBy: string; withId?: string; groupId?: string; title: string; place: string; date: string; startTime: number; endTime: number; weekly: boolean }

/** Avisa a los demás del plan. */
export async function notifyPlan(p: NewPlan) {
  try {
    const to = (p.groupId ? (await membersOf(p.groupId)).ids : [p.withId ?? ""]).filter((id) => id && id !== p.createdBy)
    const devices = await devicesOf(to)
    if (!devices.length) return
    const [people, [group], formats] = await Promise.all([
      peopleOf([p.createdBy]),
      p.groupId ? db.select({ name: friendGroup.name }).from(friendGroup).where(eq(friendGroup.id, p.groupId)) : [],
      db.select({ id: plannerData.userId, f: sql<string | null>`${plannerData.subjectConfigs}->${SETTINGS_ACCOUNT_KEY}::text->'settings'->>'timeFormat'` }).from(plannerData).where(inArray(plannerData.userId, to)),
    ])
    const who = people[p.createdBy]?.name.split(/\s+/)[0] ?? "Un amigo"
    const when = p.weekly ? `Cada ${DAYS[weekdayOf(p.date)].toLowerCase()}` : fmtDate(dateOf(p.date)).replace(/^./, (c) => c.toUpperCase())
    await send(devices, (userId) => {
      const label = (m: number) => minutesToLabel(m, formats.find((x) => x.id === userId)?.f === "12h" ? "12h" : "24h") // como la persona lo ve en la app
      return {
        title: `${who} agendó «${p.title}»`,
        body: [`${when}, ${label(p.startTime)} – ${label(p.endTime)}`, p.place, group?.name].filter(Boolean).join(" · "),
        tag: `plan-${p.createdBy}-${p.date}-${p.startTime}`, // el mismo plan vuelto a crear (Deshacer) reemplaza al anterior
      }
    })
  } catch (e) { console.error("aviso de plan", e) }
}
