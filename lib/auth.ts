import { betterAuth } from "better-auth"
import { eq } from "drizzle-orm"
import { db, pool } from "@/lib/db"
import { plannerData, xapiStatement } from "@/lib/db/schema"
import { actorOf } from "@/lib/xapi"
import { quitarClaves } from "@/lib/widget-claves"

// Los datos académicos (planner_data) y el registro de actividad no cuelgan de la cuenta con una llave foránea: se borran a mano con ella.
const deletePlanner = async (u: { id: string }) => {
  await db.delete(plannerData).where(eq(plannerData.userId, u.id))
  await db.delete(xapiStatement).where(eq(xapiStatement.actor, actorOf(u.id)))
  await quitarClaves(u.id) // los widgets de sus celulares
}

export const auth = betterAuth({
  database: pool,
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : process.env.V0_RUNTIME_URL),
  // Correo y contraseña, igual que en Mi Espacio y Mis finanzas (la tabla account ya tiene la columna password)
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    },
  },
  trustedOrigins: [
    // Previews de v0 (el iframe corre en *.vusercontent.net): solo en desarrollo. En producción cualquiera puede
    // publicar en esos dominios, y un origen de confianza puede recibir la redirección después de iniciar sesión.
    ...(process.env.NODE_ENV === "development" ? ["https://*.vusercontent.net", "https://*.v0.app"] : []),
    ...(process.env.V0_RUNTIME_URL ? [process.env.V0_RUNTIME_URL] : []),
    ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
    ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
      : []),
  ],
  // Ajustes → Eliminar cuenta. Con contraseña se verifica; sin ella (Google), Better Auth exige haber entrado hace menos de un día.
  // Los datos se borran antes y otra vez después, por si un guardado en camino llega mientras se elimina la cuenta.
  user: { deleteUser: { enabled: true, beforeDelete: deletePlanner, afterDelete: deletePlanner } },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // 1 day
  },
  ...(process.env.NODE_ENV === "development"
    ? {
        advanced: {
          // En dev (iframe del preview de v0), forzamos cookies cross-site
          // para que el navegador almacene la cookie de sesión.
          defaultCookieAttributes: {
            sameSite: "none" as const,
            secure: true,
          },
        },
      }
    : {}),
})
