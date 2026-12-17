import { createHash, randomBytes, randomUUID } from "node:crypto"
import { and, desc, eq, gt, inArray, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { user, verification } from "@/lib/db/schema"

/* Claves de los widgets de Android: una por celular y solo para /api/widget: leer lo que muestran y marcar un evento como hecho.
 * Aquí queda su huella, nunca la clave. Viven en la tabla `verification` de Better Auth (identificador → valor con vencimiento),
 * que sirve tal cual y evita una tabla más. */
const PRE = "widget:"
const ANIOS = 2
const MAX = 5 // celulares a la vez; al conectar otro, el más viejo deja de actualizarse
const huella = (clave: string) => PRE + createHash("sha256").update(clave).digest("hex")
const mias = (userId: string) => and(eq(verification.value, userId), like(verification.identifier, `${PRE}%`))

export async function crearClave(userId: string) {
  const clave = randomBytes(32).toString("base64url"), id = randomUUID()
  await db.insert(verification).values({ id, identifier: huella(clave), value: userId, expiresAt: new Date(Date.now() + ANIOS * 365 * 864e5), createdAt: new Date() })
  const viejas = await db.select({ id: verification.id }).from(verification).where(mias(userId)).orderBy(desc(verification.createdAt)).offset(MAX)
  if (viejas.length) await db.delete(verification).where(inArray(verification.id, viejas.map((v) => v.id)))
  return { id, clave }
}

/** Quita la de un celular (por su id) o todas. */
export const quitarClaves = (userId: string, id?: string) => db.delete(verification).where(id ? and(mias(userId), eq(verification.id, id)) : mias(userId))

export async function cuentaDe(clave: string) {
  if (!/^[\w-]{43}$/.test(clave)) return null
  const [row] = await db.select({ id: user.id, name: user.name }).from(verification).innerJoin(user, eq(user.id, verification.value))
    .where(and(eq(verification.identifier, huella(clave)), gt(verification.expiresAt, new Date()))).limit(1)
  return row ?? null
}
