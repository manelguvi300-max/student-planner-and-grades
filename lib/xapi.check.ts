// node --experimental-strip-types lib/xapi.check.ts
import assert from "node:assert/strict"
// @ts-expect-error Node necesita la extensión; TypeScript no la acepta sin otra opción
import { actorOf, readStatement } from "./xapi.ts"

process.env.BETTER_AUTH_SECRET = "clave-de-prueba"
const a = actorOf("usuario-1")
assert.equal(a, actorOf("usuario-1"))
assert.notEqual(a, actorOf("usuario-2"))
assert.ok(!a.includes("usuario"))

const ok = { verb: { id: "http://adlnet.gov/expapi/verbs/completed" }, object: { id: "https://misemestre.vercel.app/xapi/tarea/1" } }
const s = readStatement({ ...ok, actor: { name: "Ana", mbox: "mailto:ana@uni.edu" }, authority: { name: "Ana" } }, a)
assert.ok(typeof s === "object" && !/Ana|ana@/.test(JSON.stringify(s)) && JSON.stringify(s.actor).includes(a), "el actor escrito se reemplaza por el anónimo")
for (const bad of [null, [], {}, { ...ok, verb: { id: "completó" } }, { ...ok, object: {} }, { ...ok, object: { ...ok.object, objectType: "Agent" } }, { ...ok, id: "1" }, { ...ok, timestamp: "ayer" }, { ...ok, result: 5 }, { ...ok, nota: 4.5 }])
  assert.equal(typeof readStatement(bad, a), "string", JSON.stringify(bad))
console.log("xapi: todo bien")
