import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto"

/* Notificaciones push del navegador (Web Push) solo con node:crypto: el mensaje viaja cifrado (RFC 8291) y firmado con la
 * llave de la app (VAPID, RFC 8292). Google, Apple, Mozilla o Microsoft lo entregan, pero no pueden leerlo. */

export type PushTarget = { endpoint: string; p256dh: string; auth: string }

const b64 = (b: Buffer) => b.toString("base64url")
const raw = (s: string) => Buffer.from(s, "base64url")
const hkdf = (salt: Buffer, key: Buffer, info: Buffer | string, size: number) => Buffer.from(hkdfSync("sha256", key, salt, info, size))

/** Solo los servicios de los navegadores: la dirección llega del cliente y el servidor le hace una petición. */
export function isPushEndpoint(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1000) return false
  try {
    const u = new URL(v)
    return u.protocol === "https:" && !u.port && !u.username && /^(fcm\.googleapis\.com|.+\.push\.services\.mozilla\.com|.+\.push\.apple\.com|.+\.notify\.windows\.com)$/.test(u.hostname)
  } catch { return false }
}

/** Llave de la app. Sale del secreto de la cuenta (siempre la misma), así no hay otra clave que configurar en Vercel. */
export function pushKeys(secret: string) {
  const ec = createECDH("prime256v1")
  ec.setPrivateKey(hkdf(Buffer.alloc(0), Buffer.from(secret), "mi-semestre web push", 32))
  const pub = ec.getPublicKey()
  return { public: b64(pub), key: createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", d: b64(ec.getPrivateKey()), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) } }) }
}

/** Cifra el mensaje para un dispositivo (aes128gcm). `salt` y `own` solo se pasan en la prueba. */
export function encrypt(text: string, to: Pick<PushTarget, "p256dh" | "auth">, salt = randomBytes(16), own?: Buffer) {
  const ec = createECDH("prime256v1")
  if (own) ec.setPrivateKey(own); else ec.generateKeys()
  const theirs = raw(to.p256dh), mine = ec.getPublicKey()
  const ikm = hkdf(raw(to.auth), ec.computeSecret(theirs), Buffer.concat([Buffer.from("WebPush: info\0"), theirs, mine]), 32)
  const c = createCipheriv("aes-128-gcm", hkdf(salt, ikm, "Content-Encoding: aes128gcm\0", 16), hkdf(salt, ikm, "Content-Encoding: nonce\0", 12))
  const size = Buffer.alloc(5)
  size.writeUInt32BE(4096); size[4] = mine.length
  return Buffer.concat([salt, size, mine, c.update(text), c.update(Buffer.from([2])), c.final(), c.getAuthTag()])
}

/** Envía a un dispositivo. "gone" = ya no existe (desinstaló, quitó el permiso o cerró sesión): hay que olvidarlo. */
export async function sendPush(to: PushTarget, message: object, keys: ReturnType<typeof pushKeys>, site: string): Promise<"ok" | "gone" | "error"> {
  const part = (o: object) => b64(Buffer.from(JSON.stringify(o)))
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(to.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site })}`
  const jwt = `${head}.${b64(sign("sha256", Buffer.from(head), { key: keys.key, dsaEncoding: "ieee-p1363" }))}`
  const r = await fetch(to.endpoint, {
    method: "POST",
    headers: { Authorization: `vapid t=${jwt}, k=${keys.public}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: String(3 * 86400), Urgency: "high" },
    body: new Uint8Array(encrypt(JSON.stringify(message), to)),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  })
  if (r.ok) return "ok"
  if (r.status === 404 || r.status === 410) return "gone"
  console.error("push", new URL(to.endpoint).hostname, r.status, (await r.text()).slice(0, 200))
  return "error"
}
