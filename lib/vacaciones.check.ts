// npx tsx lib/vacaciones.check.ts — fuera de las fechas del semestre no hay clases
import assert from "node:assert/strict"
import { enVacaciones, planesQueSiguen, resolveDone, type Exam } from "./horario-data"

const s = { id: "x", name: "2027-1", desde: "2027-02-01", hasta: "2027-05-30" }
assert.equal(enVacaciones(s, "2027-01-31"), true, "antes de empezar")
assert.equal(enVacaciones(s, "2027-02-01"), false, "el primer día hay clases")
assert.equal(enVacaciones(s, "2027-05-30"), false, "el último día hay clases")
assert.equal(enVacaciones(s, "2027-05-31"), true, "después de terminar")
assert.equal(enVacaciones({ id: "x", name: "sin fechas" }, "2030-01-01"), false, "sin fechas, siempre hay clases")
assert.equal(enVacaciones(undefined, "2030-01-01"), false)

// al empezar otro semestre pasan los planes personales que vienen; lo de materias y lo pasado se queda
const ev = (id: string, subjectId: string, date: string): Exam => ({ id, subjectId, date, group: "individual", kind: "personal", weight: 0 })
const pasan = planesQueSiguen([ev("viaje", "", "2027-01-10"), ev("parcial", "calc", "2027-01-10"), ev("cena", "", "2026-12-24"), ev("hoy", "", "2027-01-05")], "2027-01-05")
assert.deepEqual(pasan.map((e) => e.id), ["viaje", "hoy"])
// con hora de fin, un evento se da por hecho cuando termina, no cuando empieza
const once = new Date(2027, 0, 5, 11, 0)
const [cita, sinFin] = resolveDone([{ ...ev("cita", "", "2027-01-05"), time: "10:00", end: "12:00" }, { ...ev("sinfin", "", "2027-01-05"), time: "10:00" }], "auto", once)
assert.equal(cita.done, undefined, "sigue en curso")
assert.equal(sinFin.done, true, "sin fin, ya empezó")
console.log("vacaciones: ok")
