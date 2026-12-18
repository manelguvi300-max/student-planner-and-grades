import { createHash, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { user } from "@/lib/db/schema"
import { loadPlanner } from "@/lib/planner-server"
import { activeSemester, enVacaciones, findKind, getSubject, kindsFromConfigs, minutesToTime, semestersFromConfigs, withTimes } from "@/lib/horario-data"

// Ruta de solo lectura para el widget del celular: lo pendiente de hoy de UNA sola cuenta,
// la que se pone en la variable de entorno WIDGET_EMAIL de Vercel. Ninguna otra cuenta se puede leer por aquí.
// Solo sale lo básico: materia, hora, salón, título y tipo. Nada de notas, faltas, profesores ni apuntes.
export const dynamic = "force-dynamic"

const ZONA = "America/Bogota"

/** Fecha (AAAA-MM-DD), día (0 = lunes) y minutos de ahora, en hora de Colombia */
function ahora() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  )
  const dias = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
  return { fecha: `${p.year}-${p.month}-${p.day}`, dia: dias.indexOf(p.weekday), minutos: Number(p.hour) * 60 + Number(p.minute) }
}

/** Suma días a una fecha AAAA-MM-DD */
function masDias(fecha: string, n: number) {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const huella = (s: string) => createHash("sha256").update(s).digest()

/** GET /api/widget/hoy?clave=…: la clave es la variable WIDGET_KEY de Vercel. Sin ella puesta, la ruta queda cerrada. */
export async function GET(req: Request) {
  const clave = process.env.WIDGET_KEY
  if (!clave || !timingSafeEqual(huella(clave), huella(new URL(req.url).searchParams.get("clave") ?? ""))) {
    return NextResponse.json({ error: "Clave incorrecta" }, { status: 401, headers: { "Cache-Control": "no-store" } })
  }
  const email = process.env.WIDGET_EMAIL
  if (!email) return NextResponse.json({ error: "Falta WIDGET_EMAIL" }, { status: 500 })

  const rows = await db.select({ id: user.id }).from(user).where(eq(user.email, email.toLowerCase())).limit(1)
  if (rows.length === 0) return NextResponse.json({ error: "Cuenta no encontrada" }, { status: 404 })

  const p = await loadPlanner(rows[0].id)
  const { fecha, dia, minutos } = ahora()
  const hasta = masDias(fecha, 7)
  const kinds = kindsFromConfigs(p.subjectConfigs)
  const nombre = (id: string) => getSubject(p.subjects, id)?.name ?? ""
  const color = (id: string) => getSubject(p.subjects, id)?.border ?? null

  // Clases de hoy, en orden
  const clases = withTimes(enVacaciones(activeSemester(semestersFromConfigs(p.subjectConfigs)), fecha) ? [] : p.classes)
    .filter((c) => c.day === dia && getSubject(p.subjects, c.subjectId))
    .sort((a, b) => a.startTime - b.startTime)
    .map((c) => ({ id: c.id, materia: nombre(c.subjectId), color: color(c.subjectId), inicio: minutesToTime(c.startTime), fin: minutesToTime(c.endTime), salon: c.room || "" }))

  // Agenda sin hacer: lo atrasado y lo de hoy hasta dentro de 7 días
  const agenda = p.exams
    .filter((e) => !e.done && e.date <= hasta && (e.subjectId === "" || getSubject(p.subjects, e.subjectId)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? "99").localeCompare(b.time ?? "99"))
    .slice(0, 40)
    .map((e) => ({
      id: e.id,
      titulo: e.title || nombre(e.subjectId) || findKind(kinds, e.kind).name,
      materia: e.title ? nombre(e.subjectId) : "",
      color: color(e.subjectId),
      tipo: findKind(kinds, e.kind).name,
      fecha: e.date,
      hora: e.time ?? "",
    }))

  return NextResponse.json(
    { fecha, minutos, clases, agenda },
    { headers: { "Cache-Control": "no-store" } },
  )
}
