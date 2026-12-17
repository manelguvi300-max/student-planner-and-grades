// Qué cuenta en el promedio y qué regla de faltas sigue cada materia. Correr: npx tsx lib/promedio.check.ts
import assert from "node:assert/strict"
import { GLOBAL_CONFIG_KEY, SEMESTERS_KEY, absenceStatus, averageOf, countsInAverage, generalRule, withCounts, type Grade, type Subject } from "./horario-data"

const s = (id: string, more: Partial<Subject> = {}): Subject => ({ id, name: id, bg: "#fff", border: "#000", ...more })
const g = (score: number): Grade[] => [{ id: "n", name: "Nota", score, weight: 100 }]
const grades = { mate: g(4), fisica: g(3), futbol: g(5), vieja: g(1) }
const avg = (subjects: Subject[], byCredits = true, hidden: string[] = []) => averageOf(subjects, grades, byCredits, hidden).avg

// cuentas de antes (sin tipo): todo igual que siempre
assert.equal(avg([s("mate"), s("fisica")]), 3.5)
assert.equal(avg([s("mate", { credits: 3 }), s("fisica", { credits: 1 })]), 3.75)
assert.equal(avg([s("mate", { credits: 3 }), s("fisica", { credits: 1 })], false), 3.5)
assert.equal(avg([s("mate"), s("vieja")], true, ["vieja"]), 4) // oculta en Notas: no contaba y sigue sin contar

// las actividades no cuentan, salvo que se elija; y una materia se puede sacar
assert.equal(avg([s("mate"), s("futbol", { extra: true })]), 4)
assert.equal(avg([s("mate"), s("futbol", { extra: true, counts: true })]), 4.5)
assert.equal(avg([s("mate"), s("fisica", { counts: false })]), 4)
assert.equal(avg([s("mate"), s("vieja", { counts: true })], true, ["vieja"]), 2.5)
assert.equal(avg([s("futbol", { extra: true })]), null)
assert.equal(countsInAverage(s("x", { extra: true })), false)

// la elección solo se guarda si cambia lo normal
assert.equal(withCounts(s("x"), true).counts, undefined)
assert.equal(withCounts(s("x"), false).counts, false)
assert.equal(withCounts(s("x", { extra: true }), true).counts, true)
assert.equal(withCounts(s("x", { extra: true, counts: true }), false).counts, undefined)

// faltas: una actividad solo lleva la cuenta, a menos que tenga regla propia
const cfg = { [GLOBAL_CONFIG_KEY]: { mode: "manual" as const, maxAbsences: 1 } }
const list = ["2026-12-01", "2026-12-02"].map((date, i) => ({ id: String(i), subjectId: "x", date }))
assert.equal(absenceStatus(undefined, generalRule(s("x"), cfg), list).cancelled, true)
// faltas: sin nada configurado, máximo a mano (aún sin máximo); con horas o reglas ya puestas, también en un semestre archivado, sigue el cálculo
assert.deepEqual(generalRule(s("x"), {}), { mode: "manual" })
assert.equal(absenceStatus(undefined, generalRule(s("x"), {}), list).limit, null)
assert.equal(absenceStatus(undefined, generalRule(s("x"), {}), list).needsHours, false)
assert.equal(absenceStatus({ directHours: 64 }, generalRule(s("x"), { x: { directHours: 64 } }), list).limit, 6)
assert.equal(absenceStatus(undefined, generalRule(s("y"), { x: { directHours: 64 } }), list).needsHours, true)
assert.equal(generalRule(s("y"), { [SEMESTERS_KEY]: { semesters: { list: [], activeId: "b", archive: { a: { subjectConfigs: { x: { directHours: 64 } } } } } } } as never), undefined)
assert.equal(absenceStatus(undefined, generalRule(s("x", { extra: true }), cfg), list).cancelled, false)
assert.equal(absenceStatus({ custom: true, mode: "manual", maxAbsences: 1 }, generalRule(s("x", { extra: true }), cfg), list).cancelled, true)
console.log("promedio: ok")
