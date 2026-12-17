// Lo que reciben los widgets. Correr: npx tsx lib/widget-datos.check.ts
import assert from "node:assert/strict"
import type { PlannerState } from "@/app/actions/planner"
import { datosWidget, horaDe } from "./widget-datos"

const s = (id: string, more = {}) => ({ id, name: id, bg: "#fff", border: "#000", ...more })
const ev = (id: string, date: string, more = {}) => ({ id, subjectId: "a", date, group: "individual" as const, kind: "examen", weight: 0, title: id, ...more })
const p: PlannerState = {
  subjects: [s("a", { credits: 3 }), s("b", { credits: 1 }), s("gym", { extra: true })],
  classes: [{ id: "2", subjectId: "a", day: 1, startTime: 480, endTime: 600, group: "", room: "B1" }, { id: "1", subjectId: "b", day: 0, startTime: 480, endTime: 600, group: "", room: "" }, { id: "3", subjectId: "borrada", day: 0, startTime: 1, endTime: 2, group: "", room: "" }],
  grades: { a: [{ id: "1", name: "P1", score: 4, weight: 50 }], b: [{ id: "2", name: "P1", score: 2, weight: 100 }] },
  exams: [ev("ayer", "2026-12-16"), ev("tarea-ayer", "2026-12-16", { kind: "tarea" }), ev("manana", "2026-12-18", { time: "08:00" }), ev("hecho", "2026-12-18", { done: true }), ev("oculto", "2026-12-18", { subjectId: "b" }), ev("lejos", "2027-05-01")],
  absences: [{ id: "1", subjectId: "a", date: "2026-12-01" }, { id: "2", subjectId: "a", date: "2026-12-02" }, { id: "3", subjectId: "gym", date: "2026-12-02" }],
  subjectConfigs: { __global: { mode: "manual", maxAbsences: 1 }, __study: { study: [{ d: "2026-12-16", s: "a", m: 30 }, { d: "2026-12-17", s: "a", m: 25 }], goal: 90 } },
  hidden: { notas: [], faltas: [], examenes: ["b"] },
}
// 2 a. m. UTC del 18 es todavía el 17 en Colombia
const now = horaDe(-300, new Date("2026-12-18T02:00:00Z"))
assert.equal(now.getHours(), 21)
const d = datosWidget(p, null, "Ana María", now)
assert.equal(d.fecha, "2026-12-17")
assert.equal(d.nombre, "Ana")
assert.deepEqual(d.clases.map((c) => c.m), ["b", "a"]) // en orden y sin materias borradas
assert.deepEqual(d.agenda.map((e) => e.id), ["tarea-ayer", "manana"]) // el examen de ayer se da por hecho; la tarea, no
assert.deepEqual(d.agenda.map((e) => "auto" in e), [false, true])
assert.equal(d.promedio, 2) // (2·3 + 2·1) / 4
assert.deepEqual(d.notas.map((x) => [x.m, x.e]), [["a", "open"], ["b", "lost"]])
assert.equal(d.notas[0].x, 2) // le faltan 1 punto en el 50 %
assert.deepEqual(d.faltas.map((x) => [x.m, x.u, x.max, x.e]), [["a", 2, 1, "perdida"], ["b", 0, 1, "riesgo"], ["gym", 1, null, "sin"]])
const { mapa, ...estudio } = d.estudio
assert.deepEqual([mapa.length, ...mapa.slice(-3)], [140, 0, 30, 25]) // termina hoy
assert.deepEqual(d.agenda.map((e) => "tarea" in e), [true, false])
assert.deepEqual(estudio, { hoy: 25, meta: 90, racha: 2, dias: [0, 0, 0, 0, 0, 30, 25] })
assert.equal(d.amigos, null) // sin datos de Amigos

// Amigos: tú primero, tus clases con su nombre, y los planes de la semana con quien no dijo que no
const plan = (id: string, more = {}) => ({ id, title: id, place: "", date: "2026-12-18", start: 600, end: 660, weekly: false, by: "yo", withId: "lu", answers: {}, ...more })
const social = {
  me: "yo", friends: ["lu"], incoming: [], outgoing: [], groups: [], received: [],
  people: { yo: { id: "yo", name: "Ana", image: "https://x/a.png" }, lu: { id: "lu", name: "Lu Pérez" } },
  plans: [plan("cine", { answers: { lu: "no" } }), plan("rechazado", { by: "lu", withId: "yo", answers: { yo: "no" } }), plan("lejos", { date: "2027-01-10" })],
}
const g = datosWidget(p, social, "Ana", now, { lu: [{ day: 4, start: 540, end: 660, name: "Física" }], otro: [] }).amigos!
assert.deepEqual(g.gente.map((x) => [x.id, x.n, "img" in x]), [["yo", "Tú", true], ["lu", "Lu Pérez", false]])
assert.deepEqual(g.gente[0].c, [[0, 480, 600, "b"], [1, 480, 600, "a"]])
assert.deepEqual(g.gente[1].c, [[4, 540, 660, "Física"]])
assert.notEqual(g.gente[0].b, g.gente[1].b) // cada uno con su color
assert.deepEqual(g.planes, [{ f: "2026-12-18", i: 600, fin: 660, t: "cine", q: ["yo"] }])
console.log("widget-datos: ok")
