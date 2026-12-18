// Fecha, día y minutos salen del mismo instante, también al cruzar la medianoche. Correr: npx tsx lib/use-clock.check.ts
import assert from "node:assert/strict"
import { clockParts } from "./use-clock"

assert.deepEqual(clockParts(new Date(2026, 11, 17, 23, 59)), { date: "2026-12-17", day: 3, min: 23 * 60 + 59 }) // jueves
assert.deepEqual(clockParts(new Date(2026, 11, 18, 0, 0)), { date: "2026-12-18", day: 4, min: 0 }) // viernes, recién empezado
assert.deepEqual(clockParts(new Date(2027, 0, 3, 12, 0)), { date: "2027-01-03", day: 6, min: 720 }) // domingo, otro año
console.log("reloj: ok")
