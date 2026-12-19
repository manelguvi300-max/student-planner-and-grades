// La línea del día. Correr: npx tsx lib/linea-dia.check.ts
import assert from "node:assert/strict"
import type { ClassSession, Exam } from "./horario-data"
import { claseDe, lineaDelDia, resumenDelDia } from "./linea-dia"

const c = (id: string, s: number, e: number) => ({ id, subjectId: id, day: 0, startTime: s * 60, endTime: e * 60, group: "", room: "" }) as ClassSession
const ev = (id: string, subjectId: string, time?: string) => ({ id, subjectId, time, date: "2026-12-17", kind: "tarea", group: "individual", weight: 0 }) as Exam
const ver = (now: number | null, cls = [c("b", 14, 16), c("a", 8, 10)], plans: { id: string; startTime: number; endTime: number }[] = [], evs: Exam[] = []) =>
  lineaDelDia(cls, plans, evs, now).map((i) => i.kind === "class" ? i.cls.id + i.events.map((e) => `+${e.id}`).join("") : i.kind === "event" ? i.event.id + (i.over ? "!" : "") : i.kind === "plan" ? `${i.id}${i.over ? "!" : ""}` : `${i.now ? "*" : ""}${i.first ? "^" : ""}${i.min}`)

assert.deepEqual(ver(null), ["a", "240", "b"]) // otro día: en orden y con el rato libre completo
assert.deepEqual(ver(7 * 60), ["*^60", "a", "240", "b"]) // antes de la primera
assert.deepEqual(ver(9 * 60), ["a", "240", "b"]) // en clase
assert.deepEqual(ver(12 * 60), ["a", "*120", "b"]) // en el rato libre: lo que queda
assert.deepEqual(ver(10 * 60), ["a", "*240", "b"]) // justo al salir
assert.deepEqual(ver(17 * 60), ["a", "240", "b"])
assert.deepEqual(ver(null, [c("a", 8, 10), c("b", 9, 11), c("d", 11, 12)]), ["a", "b", "d"]) // cruce y clases seguidas: sin ratos
assert.deepEqual(ver(null, undefined, [{ id: "p", startTime: 9 * 60, endTime: 11 * 60 }]), ["a", "p!", "180", "b"])
assert.deepEqual(ver(null, undefined, [], [ev("parcial", "a", "08:00"), ev("taller", "b"), ev("noche", "a", "23:00"), ev("suelto", ""), ev("medio", "", "12:00")]),
  ["a+parcial", "240", "medio", "b+taller", "noche", "suelto"])
// lo de una materia va en su clase aunque empiece antes; lo ajeno que choca con una clase lo dice
assert.deepEqual(ver(null, undefined, [], [ev("repaso", "a", "07:30"), ev("cita", "", "09:00"), ev("otra", "b", "09:30")]), ["a+repaso", "cita!", "otra!", "240", "b"])
assert.equal(claseDe(ev("x", "a", "10:00"), [c("a", 8, 10)]).home, undefined) // empieza justo al salir: ni pegado ni cruce
assert.equal(claseDe(ev("x", "a", "10:00"), [c("a", 8, 10)]).cruce, undefined)
assert.equal(claseDe(ev("x", "z"), [c("a", 8, 10)]).home, undefined) // sin hora y sin clase de su materia: todo el día
const h = (m: number) => `${m / 60}:00`, dos = [c("a", 8, 10), c("b", 14, 16)]
assert.equal(resumenDelDia([], null, h), "Sin clases")
assert.equal(resumenDelDia(dos, null, h), "2 clases, de 8:00 a 16:00")
assert.equal(resumenDelDia(dos, 12 * 60, h), "Queda 1 clase, sales a las 16:00")
assert.equal(resumenDelDia(dos, 16 * 60, h), "Ya terminaron tus 2 clases")
console.log("linea-dia: ok")
