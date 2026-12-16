"use server"

import { and, eq } from "drizzle-orm"
import { headers } from "next/headers"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { pushDevice } from "@/lib/db/schema"
import { isPushEndpoint } from "@/lib/push"
import { appKeys, saveDevice } from "@/lib/push-server"

async function userId() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) throw new Error("Unauthorized")
  return session.user.id
}

/** Llave pública con la que el navegador se suscribe. */
export async function pushKey(): Promise<string> {
  await userId()
  return (await appKeys()).public
}

export async function saveAvisos(sub: PushSubscriptionJSON): Promise<boolean> {
  const me = await userId()
  const p256dh = sub?.keys?.p256dh, secret = sub?.keys?.auth
  const size = (v: unknown) => (typeof v === "string" && /^[\w-]+=*$/.test(v) ? Buffer.from(v, "base64url").length : 0)
  if (!isPushEndpoint(sub?.endpoint) || size(p256dh) !== 65 || size(secret) !== 16) return false
  await saveDevice(me, { endpoint: sub.endpoint, p256dh: p256dh!, auth: secret! })
  return true
}

export async function removeAvisos(endpoint: string): Promise<void> {
  const me = await userId()
  if (isPushEndpoint(endpoint)) await db.delete(pushDevice).where(and(eq(pushDevice.endpoint, endpoint), eq(pushDevice.userId, me)))
}
