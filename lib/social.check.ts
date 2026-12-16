// Prueba rápida de los cálculos de Amigos: node --experimental-strip-types lib/social.check.ts
import assert from "node:assert/strict"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { freeSpans, sameClass, placeDay, togetherCount, occurrences, statusNow, mergeSchedule, personColors, cleanCode, CODE_RE, mondayOf, pendingCount, upcoming } from "./social.ts"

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

// Carriles: la clase compartida es un solo bloque; si alguien de en medio tiene otra cosa a esa hora, se marca en cada uno
const two = placeDay([[b(0, 8, 10, "Física")], [b(0, 8, 10, "Fisica"), b(0, 14, 16, "Arte")]], 0)
assert.deepEqual(two.map((p: { lane: number; span: number; together: boolean }) => [p.lane, p.span, p.together]), [[0, 2, true], [1, 1, false]])
const over = placeDay([[b(0, 8, 10, "Física")], [b(0, 12, 14, "Arte")], [b(0, 8, 10, "Física")]], 0)
assert.deepEqual(over.map((p: { lane: number; span: number; who: number[] }) => [p.lane, p.span, p.who]), [[0, 3, [0, 2]], [1, 1, [1]]])
const three = placeDay([[b(0, 8, 10, "Física")], [b(0, 9, 11, "Arte")], [b(0, 8, 10, "Física")]], 0)
assert.deepEqual(three.map((p: { lane: number; span: number; together: boolean }) => [p.lane, p.span, p.together]), [[0, 1, true], [1, 1, false], [2, 1, true]])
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
assert.equal(add.classes.length, 3)
assert.deepEqual(add.subjects[0].teacherIds, [add.teachers[0].id])
const rep = mergeSchedule(mine, got, "replace", palette)
assert.deepEqual(rep.classes.map((c: { day: number }) => c.day), [0, 1])
assert.equal(rep.classes[0].subjectId, "s1")
assert.equal(rep.classes[0].teacherId, rep.teachers[0].id)

// Colores distintos dentro del grupo y códigos escritos de cualquier forma
const colors = personColors(["a", "b", "c", "d", "e", "f"], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
assert.equal(new Set(Object.values(colors)).size, 6)
assert.equal(cleanCode(" k7mq-4xp2 "), "K7MQ4XP2")
assert.equal(cleanCode("https://misemestre.vercel.app/?tab=amigos&codigo=K7MQ4XP2"), "K7MQ4XP2")
assert.ok(CODE_RE.test("K7MQ4XP2") && !CODE_RE.test("K7MQ4XP0"))

console.log("social: todo bien")
