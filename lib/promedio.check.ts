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

// ── Notas: promedio de lo evaluado, acumulado, lo que falta y riesgo (una sola regla para Notas, Hoy y avisos) ──
import { accumulatedPoints, goalPlan, gradeStatus, gradedAverage, needsAttention, shortName } from "./horario-data"
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`)
const arq: Grade[] = [{ id: "p1", name: "Parcial", score: 2, weight: 30 }] // el caso real: 2,0 en el 30 %
close(gradedAverage(arq)!, 2) // promedio de lo evaluado
close(accumulatedPoints(arq), 0.6) // aporte al semestre
close(goalPlan(arq, 3).needed, 2.4 / 0.7) // 3,43 en el 70 % que falta
close(goalPlan(arq, 3).maxPossible, 0.6 + 3.5) // máximo posible 4,10
assert.equal(gradeStatus(arq).state, "risk") // bajo 3,0: en riesgo, aunque no haga falta un 4
assert.ok(needsAttention(gradeStatus(arq).state))
assert.equal(gradeStatus([{ id: "a", name: "a", score: 3, weight: 30 }]).state, "ok") // justo en 3,0: bien
assert.equal(gradeStatus([{ id: "a", name: "a", score: 5, weight: 60 }]).state, "secured")
assert.equal(gradeStatus([{ id: "a", name: "a", score: 0, weight: 60 }]).state, "out") // necesitaría 7,5
assert.equal(gradeStatus([{ id: "a", name: "a", score: 2.9, weight: 100 }]).state, "lost")
assert.equal(gradeStatus([{ id: "a", name: "a", score: 3.2, weight: 100 }]).state, "done")
assert.equal(gradeStatus([]).state, "none")
assert.ok(!needsAttention("ok") && !needsAttention("secured") && !needsAttention("none"))
// promedio del semestre por créditos: evaluado y acumulado
const two = { a: arq, b: [{ id: "b", name: "b", score: 4, weight: 50 }] }
const r = averageOf([s("a", { credits: 3 }), s("b", { credits: 1 })], two)
close(r.graded!, (2 * 3 + 4 * 1) / 4)
close(r.avg!, (0.6 * 3 + 2 * 1) / 4)

// nombres cortos para la semana del celular: sin cortar dentro de una palabra
assert.equal(shortName("Arquitectura de Computadores y Sistemas Operativos"), "Arq. Comp. Sist. Oper.")
assert.equal(shortName("Formulación de Proyectos"), "Form. Proy.")
assert.equal(shortName("Cálculo III"), "Cálculo III")
assert.equal(shortName("Desarrollo Web"), "Des. Web")
console.log("notas y nombres cortos: ok")
