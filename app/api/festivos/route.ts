import { json } from "@/lib/api-server"

type Holiday = { date: string; localName: string }

/** GET /api/festivos?anio=2026: festivos de Colombia. Consume la API pública Nager.Date (sin clave ni datos de nadie) y
 *  guarda la respuesta un día. No pide sesión: es información pública. */
export async function GET(req: Request) {
  const anio = new URL(req.url).searchParams.get("anio") ?? String(new Date().getFullYear())
  if (!/^20[0-4]\d$/.test(anio)) return json({ error: "El año debe estar entre 2000 y 2049." }, 400)
  try {
    const r = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${anio}/CO`, { next: { revalidate: 86_400 }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw new Error(`Nager.Date ${r.status}`)
    const list = (await r.json()) as Holiday[]
    return json({ anio: Number(anio), total: list.length, festivos: list.map((h) => ({ fecha: h.date, nombre: h.localName })) })
  } catch (e) {
    console.error("festivos", e)
    return json({ error: "El servicio de festivos no responde. Inténtalo más tarde." }, 502)
  }
}
