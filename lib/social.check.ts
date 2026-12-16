// Prueba rápida de los cálculos de Amigos: node --experimental-strip-types lib/social.check.ts
import assert from "node:assert/strict"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { freeSpans, sameClass, placeDay, togetherCount, occurrences, statusNow, mergeSchedule, personColors, cleanCode, CODE_RE, mondayOf, pendingCount, upcoming, news } from "./social.ts"

const h = (n: number) => n * 60
const b = (day: number, s: number, e: number, name?: string, group?: string) => ({ day, start: h(s), end: h(e), name, group })

// Ratos libres: se juntan lo ocupado de todos, aunque se cruce o llegue desordenado
assert.deepEqual(freeSpans([b(0, 10, 12), b(0, 7, 9), b(0, 8, 9.5)]), [{ start: h(12), end: h(20) }]) // 9:30–10:00 es muy corto
assert.deepEqual(freeSpans([b(0, 6, 8), b(0, 18, 21)]), [{ start: h(8), end: h(18) }])
assert.deepEqual(freeSpans([]), [{ start: h(7), end: h(20) }])
assert.deepEqual(freeSpans([b(0, 6, 22)]), [])

// Misma clase: nombre sin tildes ni mayúsculas y grupo igual (o sin anotar)
assert.ok(sameClass(b(1, 8, 10, "Cálculo II"), b(1, 8, 10, "calculo ii", "3")))
assert.ok(!sameClass(b(1, 8, 10, "Física", "1"), b(1, 8, 10, "Física", "2")))
assert.ok(!sameClass(b(1, 8, 10), b(1, 8, 10)), "lo privado nunca cuenta como clase en común")

// Lugar de cada cosa: sola ocupa todo; la compartida es un bloque; las que se cruzan se reparten y cada quien conserva su lado
type P = { col: number; cols: number; span: number; who: number[]; start: number; end: number }
const at = (list: P[]) => list.map((p) => [p.who, p.col, p.cols, p.span])
assert.deepEqual(at(placeDay([[b(0, 8, 10, "Física")], [b(0, 8, 10, "Fisica"), b(0, 14, 16, "Arte")]], 0)), [[[0, 1], 0, 1, 1], [[1], 0, 1, 1]])
assert.deepEqual(at(placeDay([[b(0, 8, 10, "A")], [b(0, 10, 12, "B")]], 0)), [[[0], 0, 1, 1], [[1], 0, 1, 1]]) // seguidas no se cruzan
assert.deepEqual(at(placeDay([[b(0, 9, 11, "A"), b(0, 12, 14, "C")], [b(0, 8, 10, "B")]], 0)), [[[1], 1, 2, 1], [[0], 0, 2, 1], [[0], 0, 1, 1]])
assert.deepEqual(at(placeDay([[b(0, 8, 10, "Física")], [b(0, 9, 11, "Arte")], [b(0, 8, 10, "Física")]], 0)), [[[0, 2], 0, 2, 1], [[1], 1, 2, 1]])
// tres que se cruzan en cadena: la última solo choca con una y ocupa lo que sobra
assert.deepEqual(at(placeDay([[b(0, 8, 12, "A")], [b(0, 8, 10, "B")], [b(0, 8, 10, "C"), b(0, 11, 13, "D")]], 0)).at(-1), [[2], 1, 3, 2])
// nada se tapa con nada, pase lo que pase
for (let seed = 1; seed < 400; seed++) {
  let r = seed
  const rnd = (n: number) => (r = (r * 48271) % 2147483647) % n
  const ppl = Array.from({ length: 2 + rnd(4) }, (_, i) => Array.from({ length: rnd(5) }, (_, j) => { const s = 7 + rnd(11); return b(0, s, s + 1 + rnd(3), `${i}${j}`) }))
  const out: P[] = placeDay(ppl, 0)
  assert.equal(out.length, ppl.flat().length)
  for (const p of out) for (const q of out) if (p !== q && p.start < q.end && q.start < p.end) assert.ok(p.cols === q.cols && (p.col + p.span <= q.col || q.col + q.span <= p.col))
}
assert.equal(togetherCount([[b(0, 8, 10, "Física"), b(2, 8, 10, "Física")], [b(0, 8, 10, "Física")], [b(0, 8, 10, "Física")]]), 1)

// Planes: el de un solo día sale una vez; el semanal, cada semana desde que empieza
const plan = (over: object) => ({ id: "p", title: "x", place: "", date: "2026-12-16", start: 600, end: 660, weekly: false, by: "a", answers: {}, ...over })
assert.deepEqual(occurrences([plan({})], "2026-12-14", "2026-12-20").map((o: { date: string }) => o.date), ["2026-12-16"])
assert.deepEqual(occurrences([plan({})], "2026-12-21", "2026-12-27"), [])
assert.deepEqual(occurrences([plan({ weekly: true })], "2026-12-18", "2027-01-07").map((o: { date: string }) => o.date), ["2026-12-23", "2026-12-30", "2027-01-06"])
assert.deepEqual(occurrences([plan({ weekly: true })], "2026-12-01", "2026-12-15"), [])
assert.equal(mondayOf("2026-12-20"), "2026-12-14")
const social = { me: "yo", people: {}, friends: [], incoming: ["z"], outgoing: ["w"], groups: [], received: [], plans: [plan({}), plan({ date: "2026-12-01" }), plan({ by: "yo" }), plan({ answers: { yo: "no" } })] }
assert.equal(pendingCount(social, "2026-12-16"), 2)

// Qué hace ahora: las clases seguidas cuentan como un solo rato
assert.deepEqual(statusNow([b(0, 8, 10), b(0, 10, 12)], 0, h(9)), { busy: true, until: h(12) })
assert.deepEqual(statusNow([b(0, 8, 10), b(0, 14, 16)], 0, h(11)), { busy: false, until: h(14) })
assert.deepEqual(statusNow([b(1, 8, 10)], 0, h(11)), { busy: false, none: true })

// Un espacio libre nunca agenda en el pasado (miércoles 16, 11:10)
assert.deepEqual(upcoming("2026-12-15", h(11), h(16), "2026-12-16", 670), { date: "2026-12-22", start: h(11), end: h(16) })
assert.deepEqual(upcoming("2026-12-16", h(9), h(14), "2026-12-16", 670), { date: "2026-12-16", start: 690, end: h(14) })
assert.deepEqual(upcoming("2026-12-16", h(9), h(11), "2026-12-16", 670).date, "2026-12-23")
assert.deepEqual(upcoming("2026-12-17", h(9), h(11), "2026-12-16", 670), { date: "2026-12-17", start: h(9), end: h(11) })

// Copiar: reutiliza la materia con el mismo nombre, no repite clases y no deja referencias sueltas
const sub = (id: string, name: string, bg: string, teacherIds: string[] = []) => ({ id, name, bg, border: bg, teacherIds })
const cls = (id: string, subjectId: string, day: number, teacherId?: string) => ({ id, subjectId, day, startTime: 480, endTime: 600, group: "", room: "", teacherId })
const mine = { subjects: [sub("s1", "Física", "#a")], classes: [cls("c1", "s1", 0), cls("c2", "s1", 3)], teachers: [] }
const got = { subjects: [sub("g1", "FISICA", "#b", ["t1"]), sub("g2", "Arte", "#a")], classes: [cls("x1", "g1", 0, "t1"), cls("x2", "g2", 1)], teachers: [{ id: "t1", name: "Ana" }] }
const palette = [{ bg: "#a", border: "#a" }, { bg: "#c", border: "#c" }]
const add = mergeSchedule(mine, got, "add", palette)
assert.deepEqual(add.subjects.map((s: { name: string; bg: string }) => [s.name, s.bg]), [["Física", "#a"], ["Arte", "#c"]])
assert.deepEqual(add.classes.map((c: { id: string; day: number }) => [c.id === "c1", c.day]), [[true, 0], [false, 1]]) // Física toma las horas recibidas; la igual no se repite
assert.deepEqual(add.subjects[0].teacherIds, [add.teachers[0].id])
const rep = mergeSchedule(mine, got, "replace", palette)
assert.deepEqual(rep.classes.map((c: { day: number }) => c.day), [0, 1])
assert.equal(rep.classes[0].subjectId, "s1")
assert.equal(rep.classes[0].teacherId, rep.teachers[0].id)
// Equivalencias: otra materia con distinto nombre, una que no se trae (ni su profesor) y lo que no se toca
const two = { ...mine, subjects: [...mine.subjects, sub("s2", "Dibujo", "#c")], classes: [...mine.classes, cls("c3", "s2", 4)] }
const eq = mergeSchedule(two, got, "add", palette, { g1: "skip", g2: "s2" })
assert.deepEqual(eq.subjects.map((s: { name: string }) => s.name), ["Física", "Dibujo"])
assert.deepEqual(eq.classes.map((c: { subjectId: string; day: number }) => [c.subjectId, c.day]), [["s1", 0], ["s1", 3], ["s2", 1]])
assert.equal(eq.teachers.length, 0)
assert.equal(mergeSchedule(two, got, "add", palette, { g1: "new", g2: "new" }).subjects.length, 4) // «nueva» aunque se llame igual

// Colores distintos dentro del grupo y códigos escritos de cualquier forma
const colors = personColors(["a", "b", "c", "d", "e", "f"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
assert.equal(new Set(Object.values(colors)).size, 6)
assert.equal(cleanCode(" k7mq-4xp2 "), "K7MQ4XP2")
assert.equal(cleanCode("https://misemestre.vercel.app/?tab=amigos&codigo=K7MQ4XP2"), "K7MQ4XP2")
assert.ok(CODE_RE.test("K7MQ4XP2") && !CODE_RE.test("K7MQ4XP0"))

// Novedades: avisa de lo que te llega, no de lo que haces tú
const soc = (over: object) => ({ me: "a", people: { a: { id: "a", name: "Ana" }, b: { id: "b", name: "Beto Ruiz" } }, friends: [], incoming: [], outgoing: [], groups: [], plans: [], received: [], ...over })
assert.equal(news(soc({}), soc({}), "2026-12-16"), null)
assert.equal(news(soc({}), soc({ incoming: ["b"] }), "2026-12-16"), "Beto te envió una solicitud de amistad.")
assert.equal(news(soc({ outgoing: ["b"] }), soc({ friends: ["b"] }), "2026-12-16"), "Beto aceptó tu solicitud.")
assert.equal(news(soc({ incoming: ["b"] }), soc({ friends: ["b"] }), "2026-12-16"), null)
assert.equal(news(soc({ friends: ["b"] }), soc({ friends: ["b"], plans: [plan({ by: "b", withId: "a" })] }), "2026-12-16"), "Beto agendó «x».")

console.log("social: todo bien")
