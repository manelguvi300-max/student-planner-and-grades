// Prueba rápida del lector y el optimizador: node --experimental-strip-types lib/schedule-planner.check.ts
import assert from "node:assert/strict"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { parseSchedule, parseCards, isBuilt, solve, metrics, DEFAULT_PREFS, parseRanges } from "./schedule-planner.ts"

const cell = (t: string, x: number, y: number) => ({ t, x0: x, x1: x + t.length * 4.5, y, h: 9 })
const page = (rows: [string, number][][]) => rows.flatMap((r, i) => r.map(([t, x]) => cell(t, x, 700 - i * 14)))

// Cuadrícula (una columna por día), código partido en dos renglones y grupo virtual
const grid = parseSchedule([page([
  [["CODIGO", 60], ["GPR", 130], ["M", 155], ["NOMBRE ASIGNATURA", 260], ["LUNES", 420], ["MARTES", 470], ["MIERC.", 520], ["JUEVES", 570], ["VIERNES", 620]],
  [["CM0050798", 40], ["61", 130], ["P", 155], ["DISEÑO DE SOFTWARE", 180], ["06-08", 420], ["06-08", 520]],
  [["7", 60]],
  [["62", 130], ["P", 155], ["06-08", 470], ["06-08", 570]],
  [["LN0060376", 40], ["1", 130], ["V", 155], ["LIBRE ELECCIÓN:ÉTICA", 180]],
])])
assert.deepEqual(grid.map((c) => [c.code, c.name]), [["CM00507987", "Diseño de Software"], ["LN0060376", "Libre Elección: Ética"]])
assert.deepEqual(grid[0].groups.map((g) => [g.g, g.ses.map((s) => [s.d, s.s, s.e])]), [["61", [[0, 360, 480], [2, 360, 480]]], ["62", [[1, 360, 480], [3, 360, 480]]]])
assert.equal(grid[1].groups[0].virtual, true)

// Lista con encabezado, sesiones en varias filas, salón y 12 h
const list = parseSchedule([page([
  [["Código", 50], ["Asignatura", 150], ["Grupo", 300], ["Día", 360], ["Hora", 420], ["Salón", 520]],
  [["MAT101", 50], ["Cálculo Diferencial", 150], ["01", 300], ["Lunes", 360], ["7:00 - 8:50", 420], ["A-201", 520]],
  [["Miércoles", 360], ["7:00 - 8:50", 420], ["A-201", 520]],
  [["MAT101", 50], ["Cálculo Diferencial", 150], ["02", 300], ["Martes", 360], ["9:00 - 10:50", 420], ["B-105", 520]],
  [["FIS102", 50], ["Física Mecánica", 150], ["01", 300], ["Lunes", 360], ["7:00 - 8:50", 420], ["Lab 3", 520]],
])])
assert.deepEqual(list[0].groups.map((g) => [g.g, g.ses.map((s) => [s.d, s.s, s.e, s.room])]), [["01", [[0, 420, 530, "A-201"], [2, 420, 530, "A-201"]]], ["02", [[1, 540, 650, "B-105"]]]])

// Todo en línea, sin encabezado
const inline = parseSchedule([[cell("IS-301", 40, 500), cell("Bases de Datos", 100, 500), cell("Grupo 2", 220, 500), cell("LU 08:00-10:00 MI 08:00-10:00", 300, 500)]])
assert.deepEqual([inline[0].name, inline[0].groups[0].g, inline[0].groups[0].ses.length], ["Bases de Datos", "2", 2])

assert.deepEqual(parseRanges("0700-0850"), [[420, 530]])
assert.deepEqual(parseRanges("2-4 pm"), [[840, 960]])
assert.deepEqual(parseRanges("22/06/2026"), [])
assert.deepEqual(parseRanges("[15-209 ]"), []) // un salón, no de 3 a 8
assert.deepEqual(parseRanges("08:00 - 09:59 hrs"), [[480, 600]])

// Horario ya armado en cuadrícula: código solo con números, nombre en varios renglones, salón entre corchetes y nota al pie
const built = parseSchedule([page([
  [["Código", 40], ["Asignatura", 100], ["Grupo", 330], ["Modalidad", 370], ["Lunes", 470], ["Martes", 540], ["Miércoles", 610], ["Jueves", 680], ["Viernes", 760]],
  [["07992", 40], ["ARQUITECTURA DE", 100], ["61", 330], ["Presencial", 370], ["14-16", 540], ["14-16", 680]],
  [["COMPUTADORES Y SISTEMAS", 100], ["[5-211 ]", 540], ["[5-207 ]", 680]],
  [["OPERATIVOS", 100]],
  [["07328", 40], ["LIBRE ELECCIÓN: GENOCIDIO", 100], ["2", 330], ["Presencial", 370], ["14-16", 760]],
  [["[]", 760]],
  [["* Este horario está sujeto a modificaciones por parte de la Facultad.", 40]],
])])
assert.deepEqual(built.map((c) => [c.code, c.name, c.groups[0].g, c.groups[0].ses.map((s) => [s.d, s.s, s.room])]), [
  ["07992", "Arquitectura de Computadores y Sistemas Operativos", "61", [[1, 840, "5-211"], [3, 840, "5-207"]]],
  ["07328", "Libre Elección: Genocidio", "2", [[4, 840, undefined]]],
])
assert.ok(isBuilt(built))

// Horario ya armado en fichas: «Día · hora» arriba, «código · nombre», docente y salón debajo; una ficha sigue en la otra página
const at = (t: string, x: number, y: number) => cell(t, x, y)
const cards = parseCards([
  [at("Lunes", 150, 700), at("Martes", 290, 700), at("Miércoles", 430, 700), at("Jueves", 570, 700),
    at("Lunes · 08:00 - 09:59 hrs", 94, 650), at("01/02/2027 - 06/06/2027", 94, 640), at("XRCD03 · CÁLCULO DIFERENCIAL", 92, 630), at("Docente por asignar", 92, 620), at("Bloque: C · Salón: 304", 92, 610),
    at("Martes · 10:00 - 11:59 hrs", 236, 600), at("100202001 · INTRODUCCIÓN A LA FORMACIÓN", 234, 590), at("PROFESIONAL", 234, 580), at("Docente: Ana Ruiz", 234, 570),
    at("20:00 - 21:59", 520, 40)],
  [at("01/02/2027 - 06/06/2027", 520, 690), at("100403002 · ALGORITMIA Y PROGRAMACIÓN", 518, 680), at("Bloque: H · Salón: 406", 518, 670)],
])
assert.deepEqual(cards.map((c) => [c.code, c.name, c.groups[0].teacher, c.groups[0].ses.map((s) => [s.d, s.s, s.e, s.room])]), [
  ["XRCD03", "Cálculo Diferencial", undefined, [[0, 480, 600, "Bloque C, Salón 304"]]],
  ["100202001", "Introducción a la Formación Profesional", "Ana Ruiz", [[1, 600, 720, undefined]]],
  ["100403002", "Algoritmia y Programación", undefined, [[3, 1200, 1320, "Bloque H, Salón 406"]]],
])

// Optimizador: Física solo cabe el lunes 7-9 → Cálculo debe tomar el grupo 02
const r = solve(list, DEFAULT_PREFS, {})
assert.deepEqual(r.list.map((p) => p.pick[0].groups[0]), ["02"])
assert.equal(solve(list, DEFAULT_PREFS, { MAT101: "0.420.530,2.420.530" }).list.length, 0)
// Huecos: los 10 min de paso entre clases no cuentan; desde 30 min sí
const day = (...ses: [number, number][]) => [ses.map(([a, b]) => ({ d: 0, s: a, e: b })), [], [], [], []]
assert.equal(metrics(day([420, 530], [540, 650]), DEFAULT_PREFS).gap, 0)
assert.equal(metrics(day([420, 530], [560, 650]), DEFAULT_PREFS).gap, 30)
assert.equal(metrics(day([420, 530], [660, 770], [780, 890]), DEFAULT_PREFS).gap, 130)
console.log("OK")
