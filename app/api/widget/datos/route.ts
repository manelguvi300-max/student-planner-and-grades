import { json } from "@/lib/api-server"
import { loadPlanner } from "@/lib/planner-server"
import { loadSchedules, loadSocial } from "@/lib/social-server"
import { cuentaDe } from "@/lib/widget-claves"
import { datosWidget, horaDe } from "@/lib/widget-datos"

/** GET /api/widget/datos?tz=-300: lo que muestran los widgets de Android. La clave del celular va en la cabecera Authorization
 *  (nunca en la dirección, que queda en registros). `tz`: minutos al este de UTC del celular. */
export async function GET(req: Request) {
  try {
    const u = await cuentaDe(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "")
    if (!u) return json({ error: "Conecta los widgets de nuevo desde la app." }, 401)
    const tz = Number(new URL(req.url).searchParams.get("tz") ?? -300)
    const [p, social, horarios] = await Promise.all([loadPlanner(u.id), loadSocial(u.id).catch(() => null), loadSchedules(u.id).catch(() => null)])
    return json(datosWidget(p, social, u.name, horaDe(Number.isFinite(tz) && Math.abs(tz) <= 840 ? tz : -300), horarios))
  } catch (e) {
    console.error("widget", e)
    return json({ error: "Algo falló en el servidor. Inténtalo de nuevo." }, 500)
  }
}
