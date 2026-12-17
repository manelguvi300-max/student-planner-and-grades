// Prueba rápida de importar profesores: node --experimental-strip-types lib/profesores.check.ts
import assert from "node:assert/strict"
// @ts-expect-error -- Node ejecuta el .ts directamente (sin compilar)
import { pastTeachers, importedTeacher } from "./profesores.ts"

const t = (id: string, name: string, extra = {}) => ({ id, name, ...extra })
const sem = (teachers: object[], subjects: object[] = []) => ({ subjects, classes: [], grades: {}, exams: [], absences: [], hidden: {}, subjectConfigs: { __teachers: { teachers } } })
const meta = {
  list: [{ id: "a", name: "2025-2" }, { id: "b", name: "2026-1" }, { id: "c", name: "2026-2" }], activeId: "c",
  archive: {
    a: sem([t("1", "Ana Ruiz", { email: "vieja@u.co" }), t("2", "Luis Paz"), t("9", "Ya Está")]),
    b: sem([t("3", "ana  RUÍZ", { email: "nueva@u.co" }), t("4", "Berta Gil"), t("5", " ")], [{ id: "s", name: "Física", bg: "#fff", border: "#000", teacherIds: ["4"] }]),
  },
}
const r = pastTeachers(meta as never, [t("x", "Yá está")] as never)
assert.deepEqual(r.map((s: { name: string }) => s.name), ["2026-1", "2025-2"]) // el más nuevo primero
assert.deepEqual(r[0].teachers.map((x: { teacher: { id: string } }) => x.teacher.id), ["3", "4"]) // sin los que no tienen nombre
assert.deepEqual(r[1].teachers.map((x: { teacher: { id: string } }) => x.teacher.id), ["2"]) // Ana ya salió arriba; «Ya Está» ya la tienes
assert.equal(r[0].teachers[1].subjects[0].name, "Física")
assert.deepEqual(pastTeachers({ list: [{ id: "c", name: "x" }], activeId: "c", archive: {} } as never, []), [])
const full = t("1", "Ana", { role: "Monitor", email: "a@u.co", hours: "previa cita", slots: [{ id: "k", day: 0, start: 1, end: 2 }] }) as never
assert.equal("slots" in importedTeacher(full, false) || "role" in importedTeacher(full, true), false)
assert.equal(importedTeacher(full, true).slots?.length, 1)
console.log("profesores: ok")
