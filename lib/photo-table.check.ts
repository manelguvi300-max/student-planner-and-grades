// Comprobación del lector de fotos de la oferta: node --experimental-strip-types lib/photo-table.check.ts
import assert from "node:assert/strict"
// @ts-expect-error -- Node pide la extensión
import { addPhotos, clock, fixCell, parsePdf, parsePhotos } from "./photo-table.ts"
// @ts-expect-error -- Node pide la extensión
import { parseSchedule } from "./schedule-planner.ts"

type W = { t: string; x0: number; x1: number; y: number; h: number; q: number }
/** Una hoja hecha a mano: cada fila es [texto, dónde empieza] y baja 20 por renglón. «q» es la confianza con que se leyó. */
const sheet = (rows: [string, number, number?][][]): W[] => rows.flatMap((r, i) => r.map(([t, x, q = 1]) => ({ t, x0: x, x1: x + t.length * 5, y: 1000 - i * 20, h: 9, q })))
const week = (courses: ReturnType<typeof parsePhotos>, code: string, g: string) => {
  const x = courses.find((c: { code: string }) => c.code === code)?.groups.find((y: { g: string }) => y.g === g)
  assert.ok(x, `falta ${code}/${g}`)
  return x.ses.map((s: { d: number; s: number; e: number }) => `${s.d} ${s.s / 60}-${s.e / 60}`).join(", ")
}

// 1. una columna por día
const days = sheet([
  [["Código", 0], ["Asignatura", 70], ["Grupo", 200], ["Lunes", 240], ["Martes", 300], ["Miércoles", 360], ["Jueves", 420], ["Viernes", 480]],
  [["1001", 0], ["Cálculo Diferencial", 70], ["1", 200], ["07:00-09:00", 240], ["07:00-09:00", 360]],
  [["1001", 0], ["Cálculo Diferencial", 70], ["2", 200], ["14:00-16:00", 300], ["14:00-16:00", 420]],
  [["1002", 0], ["Física Mecánica", 70], ["1", 200], ["09:00-11:00", 240], ["09:00-11:00", 480]],
])
const a = parsePhotos([{ id: "a", words: days }])
assert.deepEqual(a.map((c: { code: string; name: string }) => [c.code, c.name]), [["1001", "Cálculo Diferencial"], ["1002", "Física Mecánica"]])
assert.equal(week(a, "1001", "1"), "0 7-9, 2 7-9")
assert.equal(week(a, "1001", "2"), "1 14-16, 3 14-16")
assert.equal(week(a, "1002", "1"), "0 9-11, 4 9-11")

// 2. día y hora en columnas aparte, una fila por clase, y la tabla sigue en otra foto sin encabezado
const b = parsePhotos([
  { id: "b", words: sheet([
    [["NRC", 0], ["Materia", 60], ["Día", 220], ["Hora", 290], ["Salón", 380]],
    [["20115", 0], ["Química General", 60], ["Lunes", 220], ["8:00 - 10:00", 290], ["B-201", 380]],
    [["20116", 0], ["Química General", 60], ["Martes", 220], ["8:00 - 10:00", 290], ["B-202", 380]],
  ]) },
  { id: "c", words: sheet([
    [["20117", 0], ["Biología Celular", 60], ["Jueves", 220], ["16:00 - 18:00", 290], ["B-203", 380]],
    [["20118", 0], ["Biología Celular", 60], ["Viernes", 220], ["16:00 - 18:00", 290], ["B-204", 380]],
  ]) },
])
assert.deepEqual(b.map((c: { name: string }) => c.name).sort(), ["Biología Celular", "Química General"])
assert.deepEqual(b.flatMap((c: { groups: { ses: { d: number; s: number }[] }[] }) => c.groups.map((g) => [g.ses[0].d, g.ses[0].s / 60])).sort(), [[0, 8], [1, 8], [3, 16], [4, 16]])

// 3. lo que se leyó con poca confianza queda marcado para revisar; lo claro, no
const c = parsePhotos([{ id: "d", words: days.map((w) => (w.t === "14:00-16:00" && w.x0 === 300 ? { ...w, q: 0.4 } : w)) }])
const flag = (code: string, g: string) => !!c.find((x: { code: string }) => x.code === code)!.groups.find((y: { g: string }) => y.g === g)!.check
assert.equal(flag("1001", "2"), true)
assert.equal(flag("1002", "1"), false)

// 4. fotos que no son una oferta
assert.deepEqual(parsePhotos([{ id: "e", words: sheet([[["Feliz cumpleaños", 0]], [["Nos vemos el sábado", 0]]]) }]), [])
assert.deepEqual(parsePhotos([{ id: "e", words: [] }]), [])

// 5. horas como las confunde un lector, y fechas que no son horas
for (const t of ["7:00 a 9:00", "07:00-09:00", "7:00 am - 9:00 am"]) assert.equal(clock(t).length > 0, true, t)
assert.equal(clock("10/06/2026").length, 0)
assert.equal(clock("2026-1").length, 0)
assert.equal(typeof fixCell("O7:OO-O9:OO"), "string")

// 6. sumar fotos no toca lo que la persona ya corrigió; lo dudoso sí se reemplaza
const g = (n: string, d: number, check?: boolean) => ({ g: n, ses: [{ d, s: 420, e: 540 }], ...(check ? { check } : {}) })
const sum = addPhotos([{ code: "1", name: "A", groups: [g("1", 0), g("2", 1, true)] }], [{ code: "1", name: "A", groups: [g("1", 4), g("2", 4), g("3", 4)] }, { code: "2", name: "B", groups: [g("1", 4)] }])
assert.deepEqual(sum.map((x: { groups: { ses: { d: number }[] }[] }) => x.groups.map((y) => y.ses[0].d)), [[0, 4, 4], [4]])

// 7. un PDF que el lector de siempre ya entiende se sigue leyendo con ese
const items = [days.map(({ t, x0, x1, y, h }) => ({ t, x0, x1, y, h }))]
assert.deepEqual(parsePdf(items), parseSchedule(items))
// 8. horario armado de un portal (semana con fichas): las horas las da la fila, el día la columna; columnas de ancho distinto
// (sábado y domingo angostos, a veces sin título legible o con la fecha: «Lun 1/02»), y fichas con fecha, código, dirección y docente
const portal = (heads: [string, number][], sat = true, labelAt = 25) => {
  const w: W[] = [], put = (t: string, px: number, py: number) => w.push({ t, x0: px * 0.8, x1: (px + t.length * 6.2) * 0.8, y: 1000 - py * 0.8, h: 9, q: 1 })
  put("Hora", 60, 20); heads.forEach(([t, x]) => put(t, x, 20))
  for (let h = 6; h <= 23; h++) put(`${h}:00`, 60, 50 + (h - 6) * 80 + labelAt)
  const card = (x: number, h0: number, lines: string[], lh = 15) => lines.forEach((t, i) => put(t, x, 50 + (h0 - 6) * 80 + 8 + i * lh))
  const robledo = ["ROBLEDO-CALLE 73 No. 76 A 354 - Vía al", "Volador"], frat = ["FRATERNIDAD MEDELLÍN-CALLE 54A N°", "30 01", "BLOQUE N"]
  card(117, 14, ["01/02/2027 – 06/06/2027", "XRMB03", "MATEMÁTICAS BÁSICAS", ...robledo, "BLOQUE C", "Aula: 409", "Docente por asignar"])
  card(863, 14, ["01/02/2027 – 06/06/2027", "XRMB03", "MATEMÁTICAS BÁSICAS", ...robledo, "BLOQUE C", "Aula: 409", "Docente por asignar"])
  card(369, 18, ["01/02/2027 – 06/06/2027", "Alternante", "XRGV03", "GEOMETRÍA VECTORIAL Y", "ANALÍTICA", ...robledo, "BLOQUE Virtual", "Aula: TEAMS 64", "Docente: Ana Ruiz"])
  card(1115, 18, ["01/02/2027 – 06/06/2027", "280202006", "PRINCIPIOS DE LEGISLACIÓN", "LABORAL", ...frat, "Aula: 201", "Docente por asignar"])
  card(1115, 20, ["01/02/2027 – 06/06/2027", "280304005", "ORGANIZACIONES", ...frat, "Aula: 211", "Docente por asignar"])
  if (sat) card(1374, 8, ["01/02/", "2027 –", "06/06/", "2027", "XRIN01", "INGLÉS I", "BLOQUE", "C", "Aula: 302"], 13)
  return w
}
const WEEK: [string, number][] = [["Lunes", 214], ["Martes", 462], ["Miércoles", 700], ["Jueves", 955], ["Viernes", 1210], ["Sábado", 1380], ["Domingo", 1452]]
const summary = (l: ReturnType<typeof parsePhotos>) => l.map((c: { code: string; name: string; groups: { ses: { d: number; s: number; e: number }[] }[] }) => `${c.code} ${c.name}: ${c.groups[0].ses.map((x) => `${x.d} ${x.s / 60}-${x.e / 60}`).join(", ")}`)
const want = ["XRMB03 Matemáticas Básicas: 0 14-16, 3 14-16", "XRGV03 Geometría Vectorial y Analítica: 1 18-20", "280202006 Principios de Legislación Laboral: 4 18-20", "280304005 Organizaciones: 4 20-22", "XRIN01 Inglés I: 5 8-10"]
for (const heads of [WEEK, WEEK.slice(0, 5), WEEK.map(([t, x], i): [string, number] => [`${t.slice(0, 3)} ${i + 1}/02`, x])]) {
  assert.deepEqual(summary(parsePhotos([{ id: "s", words: portal(heads) }])).sort(), [...want].sort())
  assert.deepEqual(summary(parsePdf([portal(heads).map(({ t, x0, x1, y, h }) => ({ t, x0, x1, y, h }))])).sort(), [...want].sort())
}
assert.deepEqual(summary(parsePhotos([{ id: "s", words: portal(WEEK, true, 2) }])).sort(), [...want].sort()) // la hora arriba de la fila
assert.deepEqual(summary(parsePhotos([{ id: "s", words: portal(WEEK.slice(0, 5), false) }])).sort(), want.slice(0, 4).sort()) // sin sábado no se inventa
const geo = parsePhotos([{ id: "s", words: portal(WEEK) }]).find((c: { code: string }) => c.code === "XRGV03")!.groups[0]
assert.equal(geo.teacher, "Ana Ruiz")
assert.equal(geo.ses[0].room, "BLOQUE Virtual, Aula TEAMS 64")
assert.equal(parsePhotos([{ id: "s", words: portal(WEEK) }]).find((c: { code: string }) => c.code === "XRIN01")!.groups[0].ses[0].room, "BLOQUE C, Aula 302")

// 9. semana clásica: nombre y salón por ficha, dos fichas pegadas en la misma columna
const classic = sheet([
  [["Hora", 0], ["Lunes", 60], ["Martes", 140], ["Miércoles", 220]],
  [["7:00", 0], ["Cálculo", 60]], [["", 0], ["B-201", 60]], [["8:00", 0]], [], [["9:00", 0], ["Física", 60], ["Química", 140]], [["", 0], ["Lab 1", 60], ["C-3", 140]], [["10:00", 0]], [], [["11:00", 0]],
].map((r) => r.filter(([t]) => t)) as [string, number][][])
assert.deepEqual(summary(parsePhotos([{ id: "k", words: classic }])).map((t: string) => t.replace(/^\S+ /, "")).sort(), ["Cálculo: 0 7-8", "Física: 0 9-10", "Química: 1 9-10"])
// 10. el mismo portal en un pantallazo real que no alcanzó la fila de los días: solo la columna de horas y las fichas (lo que leyó
// el OCR de la app, con sus errores: «XRGVO3», «BLOQUEC», el icono ⇄ leído «2»; sin los datos del estudiante)
const REAL = `13:00|-356|-335|172
01/02/2027-06/06/2027|-324|-251|152
01/02/2027 -06/06/2027|-200|-128|152
01/02/2027-06/06/2027|43|115|152
14:00|-356|-334|144
XRMB03|-327|-302|144
XRFA02|-202|-180|144
XRMB03|41|65|144
MATEMÁTICAS BÁSICAS|-327|-240|137
FUNDAMENTACIÓN AMBIENTAL|-203|-87|137
MATEMÁTICAS BÁSICAS|40|126|137
ROBLEDO-CALLE 73 No. 76 A 354 - Via al|-327|-213|129
ROBLEDO-CALLE 73 No.76 A 354 - Via al|-202|-90|129
ROBLEDO-CALLE 73 No. 76 A 354 - Via al|40|152|129
Volador|-327|-302|123
Volador|-202|-177|123
Voladior|40|64|123
BLOQUEC|-326|-293|115
BLOQUE D|-202|-169|115
BLOQUEC|40|73|115
15:00|-355|-334|109
Aula: 409|-327|-297|109
Aula: 509|-202|-174|109
Aula: 409|40|69|109
Docente por asignar|-327|-266|101
Docente por asignar|-202|-142|101
Docente por asignar|40|100|101
16:00|-355|-334|81
17:00|-354|-334|53
01/02/2027-06/06/2027|-199|-127|33
01/02/2027-06/06/2027|43|114|33
01/02/2027-06/06/2027|166|237|33
2 Alternante|-199|-161|25
2 Alternante|42|82|25
280202006|163|193|25
18:00|-354|-333|18
XRGVO3|-201|-178|18
XRGV03|40|64|18
PRINCIPIOS DE LEGISLACIÓN|163|268|18
GEOMETRÍAVECTORIAL Y|-201|-108|10
GEOMETRÍA VECTORIAL Y|40|134|10
LABORAL|163|199|10
ANALÍTICA|-201|-161|2
ANALÍTICA|40|81|2
FRATERNIDAD MEDELLÍN-CALLE 54A N° 30|163|284|2
ROBLEDO-CALLE 73 No.76 A 354 - Via al|-201|-90|-5
ROBLEDO-CALLE 73 No. 76 A 354 - Via al|40|152|-5
01|164|172|-5
Volador|-201|-177|-12
Volador|41|65|-12
BLOQUEN|163|196|-12
19:00|-353|-333|-19
BLOQUE Virtual|-201|-155|-19
BLOQUE Virtual|41|87|-19
Aula: 201|163|190|-19
Aula: TEAMS 64|-201|-156|-26
Aula: TEAMS 64|40|85|-26
Docente por asignar|163|222|-26
Docente por asignar|-201|-142|-34
Docente por asignar|40|99|-34
01/02/2027-06/06/2027|-75|-5|-45
01/02/2027-06/06/2027|165|236|-45
280304005|-77|-48|-52
280304005|163|193|-52
20:00|-353|-331|-56
ORGANIZACIONES|-77|-10|-61
ORGANIZACIONES|163|230|-61
FRATERNIDAD MEDELLÍN-CALLE 54A N°|-78|36|-68
FRATERNIDAD MEDELLÍN-CALLE 54A N°30|162|284|-68
3001|-77|-60|-75
01|164|171|-75
BLOQUE N|-77|-44|-81
BLOQUEN|163|196|-81
21:00|-352|-332|-88
Aula: 211|-77|-52|-88
Aula: 211|163|188|-88
Docente por asignar|-78|-19|-96
Docente por asignar|163|222|-96
22:00|-352|-331|-117
23:00|-352|-330|-144
Créditos seleccionados|-358|-287|-189
0|243|251|-189
Finalizar Matrícula Ahora|251|351|-189
13/13 cr|-359|-325|-197`.split("\n").map((l) => { const [t, x0, x1, y] = l.split("|"); return { t, x0: +x0, x1: +x1, y: +y, h: 9, q: 1 } })
assert.deepEqual(summary(parsePhotos([{ id: "r", words: REAL }])).sort(), ["280202006 Principios de Legislación Laboral: 4 18-20", "280304005 Organizaciones: 2 20-22, 4 20-22", "XRFA02 Fundamentación Ambiental: 1 14-16", "XRGV03 Geometría Vectorial y Analítica: 1 18-20, 3 18-20", "XRMB03 Matemáticas Básicas: 0 14-16, 3 14-16"])
console.log("OK")
