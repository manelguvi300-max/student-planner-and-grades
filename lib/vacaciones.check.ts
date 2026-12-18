// npx tsx lib/vacaciones.check.ts — fuera de las fechas del semestre no hay clases
import assert from "node:assert/strict"
import { enVacaciones } from "./horario-data"

const s = { id: "x", name: "2027-1", desde: "2027-02-01", hasta: "2027-05-30" }
assert.equal(enVacaciones(s, "2027-01-31"), true, "antes de empezar")
assert.equal(enVacaciones(s, "2027-02-01"), false, "el primer día hay clases")
assert.equal(enVacaciones(s, "2027-05-30"), false, "el último día hay clases")
assert.equal(enVacaciones(s, "2027-05-31"), true, "después de terminar")
assert.equal(enVacaciones({ id: "x", name: "sin fechas" }, "2030-01-01"), false, "sin fechas, siempre hay clases")
assert.equal(enVacaciones(undefined, "2030-01-01"), false)
console.log("vacaciones: ok")
