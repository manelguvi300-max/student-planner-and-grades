import { and, eq, sql } from "drizzle-orm"
import { json } from "@/lib/api-server"
import { db } from "@/lib/db"
import { plannerData } from "@/lib/db/schema"
import { cuentaDe } from "@/lib/widget-claves"

/** POST /api/widget/hecho { id, hecho }: marca (o desmarca) un evento de la agenda desde el widget Tareas. Con la clave del celular,
 *  como /api/widget/datos. Cambia solo ese campo, en una sola orden: no puede pisar otra cosa que se guarde al mismo tiempo. */
export async function POST(req: Request) {
  try {
    const u = await cuentaDe(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "")
    if (!u) return json({ error: "Conecta los widgets de nuevo desde la app." }, 401)
    const b = await req.json().catch(() => null)
    if (typeof b?.id !== "string" || !b.id || b.id.length > 100 || typeof b.hecho !== "boolean") return json({ error: "Datos incompletos." }, 400)
    await db.update(plannerData).set({
      exams: sql`(select jsonb_agg(case when e->>'id' = ${b.id} then e || jsonb_build_object('done', ${b.hecho}::boolean) else e end order by n) from jsonb_array_elements(${plannerData.exams}) with ordinality as t(e, n))`,
      updatedAt: new Date(),
    }).where(and(eq(plannerData.userId, u.id), sql`${plannerData.exams} @> ${JSON.stringify([{ id: b.id }])}::jsonb`))
    return json({ ok: true }) // si ya no existe no hay nada que marcar, y el widget no tiene que reintentar
  } catch (e) {
    console.error("widget hecho", e)
    return json({ error: "Algo falló en el servidor. Inténtalo de nuevo." }, 500)
  }
}
