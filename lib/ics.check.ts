// Clases semanales entre dos fechas. Correr: npx tsx lib/ics.check.ts
import assert from "node:assert/strict"
import { buildIcs, weeklyIn, weeksBetween } from "./ics"

assert.equal(weeksBetween("2027-02-01", "2027-02-07"), 1)
assert.equal(weeksBetween("2027-02-01", "2027-02-08"), 2)
assert.deepEqual(weeklyIn(0, "2027-02-01", "2027-05-23"), { date: "2027-02-01", weeklyCount: 16 }) // lunes, 16 semanas justas
assert.deepEqual(weeklyIn(0, "2027-02-03", "2027-02-15"), { date: "2027-02-08", weeklyCount: 2 }) // empieza miércoles; el último lunes entra
assert.deepEqual(weeklyIn(0, "2027-02-03", "2027-02-14"), { date: "2027-02-08", weeklyCount: 1 })
assert.equal(weeklyIn(0, "2027-02-03", "2027-02-06"), null) // no hay lunes en el rango
assert.match(buildIcs([{ uid: "a", title: "X", startMin: 480, ...weeklyIn(0, "2027-02-01", "2027-02-14")! }]), /RRULE:FREQ=WEEKLY;COUNT=2/)
console.log("ics: ok")
